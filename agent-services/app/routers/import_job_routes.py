# routers/import_job_routes.py

"""Runs imports in the background, so long AI extractions survive proxies with request time limits.

Cloudflare ends any request that has not been answered within 100 seconds, and an AI import of a long document
takes longer. Instead, the admin page uploads the file here, gets a job id back at once, and checks the job until
it is done. The job calls the normal import route in-process (same query parameters, same admin token), so the
importers themselves are unchanged and can still be called directly.

Jobs are kept in memory: a restart of the service forgets them (and stops any that were running). Run the
service with a single worker process (the default), or the status checks may land on a process that does not
have the job.
"""

from __future__ import annotations

import asyncio
import logging
import os
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile

from helpers.auth_helpers import AuthenticatedUser, require_admin
from helpers.upload_helpers import MAX_UPLOAD_BYTES, MAX_UPLOAD_MB


log = logging.getLogger("journey.agents.import_jobs")

router = APIRouter(
    prefix="/api/import-jobs",
    tags=["Import jobs"],
)

# The importer routes a job may run: /api/<kind>/import/<action>.
IMPORTERS: dict[str, set[str]] = {
    "traits": {"preview"},
    "powers": {"preview"},
    "jobs": {"preview"},
    "races": {"preview"},
    "items": {"preview"},
    "creatures": {"preview", "archive"},
    "rules": {"preview", "archive"},
}

# Imports running at once (each holds its file in memory and makes AI calls).
MAX_RUNNING = max(1, int(os.getenv("MAX_IMPORT_JOBS", "2")))
# Finished jobs are forgotten after this long, or when there are more than MAX_KEPT of them.
KEEP_FOR = timedelta(hours=int(os.getenv("IMPORT_JOB_HOURS", "12")))
MAX_KEPT = 100


@dataclass
class ImportJob:
    id: str
    kind: str
    action: str
    file_name: str
    params: dict[str, str]
    started_by: str | None
    created_at: datetime
    status: str = "running"  # running | done | failed
    finished_at: datetime | None = None
    status_code: int | None = None
    error: str | None = None
    result: Any = None
    task: asyncio.Task[None] | None = field(default=None, repr=False)

    def summary(self) -> dict[str, Any]:
        """The job without its (possibly large) result, plus how many entries each result list has."""
        counts = {}
        if isinstance(self.result, dict):
            counts = {key: len(value) for key, value in self.result.items() if isinstance(value, list)}
        return {
            "id": self.id,
            "kind": self.kind,
            "action": self.action,
            "file_name": self.file_name,
            "params": self.params,
            "started_by": self.started_by,
            "created_at": self.created_at.isoformat(),
            "finished_at": self.finished_at.isoformat() if self.finished_at else None,
            "status": self.status,
            "status_code": self.status_code,
            "error": self.error,
            "committed": bool(self.result.get("committed")) if isinstance(self.result, dict) else False,
            "counts": counts,
        }


_jobs: dict[str, ImportJob] = {}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _prune() -> None:
    finished = sorted(
        (job for job in _jobs.values() if job.status != "running"),
        key=lambda job: job.finished_at or job.created_at,
    )
    cutoff = _now() - KEEP_FOR
    for index, job in enumerate(finished):
        if (job.finished_at or job.created_at) < cutoff or len(finished) - index > MAX_KEPT:
            _jobs.pop(job.id, None)


def _error_detail(body: Any, status_code: int) -> str:
    if isinstance(body, dict):
        detail = body.get("detail")
        if isinstance(detail, str):
            return detail
        if isinstance(detail, list) and detail:
            # FastAPI validation errors: [{"loc": [...], "msg": "..."}]
            first = detail[0]
            if isinstance(first, dict):
                where = ".".join(str(part) for part in first.get("loc", [])[1:])
                return f"{where}: {first.get('msg')}" if where else str(first.get("msg"))
    return f"The import failed (HTTP {status_code})."


async def _run(job: ImportJob, app: Any, authorization: str, data: bytes, content_type: str) -> None:
    try:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://agents", timeout=None) as client:
            response = await client.post(
                f"/api/{job.kind}/import/{job.action}",
                params=job.params,
                # The job id doubles as the request id, so the importer's log lines can be found by job.
                headers={"Authorization": authorization, "X-Request-Id": job.id},
                files={"file": (job.file_name, data, content_type)},
            )
        job.status_code = response.status_code
        try:
            body = response.json()
        except ValueError:
            body = None
        if response.is_success:
            job.result = body
            job.status = "done"
        else:
            job.status = "failed"
            job.error = _error_detail(body, response.status_code)
    except Exception as exc:  # noqa: BLE001 - any failure is reported on the job
        job.status = "failed"
        job.error = f"The import stopped unexpectedly: {exc}"
        log.exception("Import job %s (%s/%s) crashed", job.id, job.kind, job.action)
    finally:
        job.finished_at = _now()
        seconds = int((job.finished_at - job.created_at).total_seconds())
        if job.status == "done":
            log.info("Import job %s (%s/%s, commit=%s) done in %ss: %s", job.id, job.kind, job.action,
                     job.params.get("commit"), seconds, job.summary()["counts"])
        else:
            log.warning("Import job %s (%s/%s) failed after %ss (HTTP %s): %s", job.id, job.kind, job.action,
                        seconds, job.status_code, job.error)


async def _read_limited(file: UploadFile) -> bytes:
    chunks: list[bytes] = []
    total = 0
    while chunk := await file.read(1024 * 1024):
        total += len(chunk)
        if total > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail=f"File too large. Max upload size is {MAX_UPLOAD_MB} MB.")
        chunks.append(chunk)
    return b"".join(chunks)


@router.post("/{kind}/{action}", status_code=202)
async def start_import_job(
    kind: str,
    action: str,
    request: Request,
    file: UploadFile = File(...),
    user: AuthenticatedUser = Depends(require_admin),
) -> dict[str, Any]:
    """
    Starts /api/<kind>/import/<action> in the background with this file and these query parameters (the same
    ones the importer takes: source_id, commit, allow_partial_commit, ...). Returns the job; check it with
    GET /api/import-jobs/<id>.
    """
    if action not in IMPORTERS.get(kind, set()):
        raise HTTPException(status_code=404, detail=f"There is no {kind}/{action} importer.")
    _prune()
    if sum(1 for job in _jobs.values() if job.status == "running") >= MAX_RUNNING:
        raise HTTPException(
            status_code=429,
            detail=f"{MAX_RUNNING} imports are already running. Wait for one to finish.",
        )

    data = await _read_limited(file)
    job = ImportJob(
        id=uuid.uuid4().hex,
        kind=kind,
        action=action,
        file_name=file.filename or "upload",
        params=dict(request.query_params),
        started_by=user.name,
        created_at=_now(),
    )
    _jobs[job.id] = job
    log.info("Import job %s started: %s/%s, commit=%s, by %s", job.id, kind, action, job.params.get("commit"), user.id)
    job.task = asyncio.create_task(
        _run(job, request.app, request.headers.get("authorization", ""), data,
             file.content_type or "application/octet-stream")
    )
    return job.summary()


@router.get("")
def list_import_jobs() -> list[dict[str, Any]]:
    """Recent import jobs (every admin's), newest first, without their results."""
    _prune()
    return [job.summary() for job in sorted(_jobs.values(), key=lambda job: job.created_at, reverse=True)]


@router.get("/{job_id}")
def get_import_job(job_id: str) -> dict[str, Any]:
    """One job with its result (the importer's response) once it is done."""
    job = _jobs.get(job_id)
    if job is None:
        raise HTTPException(status_code=404, detail="Import job not found (the service may have restarted).")
    return {**job.summary(), "result": job.result}
