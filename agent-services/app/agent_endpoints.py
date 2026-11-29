# agent_endpoints.py

from __future__ import annotations

import contextvars
import logging
import os
import time
import uuid

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import RedirectResponse

from helpers.auth_helpers import require_admin
from routers.power_routes import router as power_router
from routers.trait_routes import router as trait_router
from routers.job_routes import router as job_router
from routers.race_routes import router as race_router
from routers.item_routes import router as item_router
from routers.creature_routes import router as creature_router
from routers.rules_routes import router as rules_router
from routers.import_job_routes import router as import_job_router

load_dotenv()

# Logs go to stdout (docker logs). Every line written while a request runs carries its id ([req=...]), which is
# also sent back in the X-Request-Id header, so a failed import can be found in the log. LOG_LEVEL=DEBUG for more.
_request_id = contextvars.ContextVar("request_id", default="-")


class _RequestIdFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        record.request_id = _request_id.get()
        return True


_handler = logging.StreamHandler()
_handler.addFilter(_RequestIdFilter())
_handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)5s [req=%(request_id)s] %(name)s: %(message)s"))
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper(), handlers=[_handler], force=True)
log = logging.getLogger("journey.agents")

app = FastAPI(
    title="Journey Agent Import API",
    version="1.0.0",
    description="Upload TXT, DOCX, or PDF files and extract Journey content into the database.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_origin_regex=r"^http://192\.168\.40\.\d{1,3}:8800$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def log_requests(request: Request, call_next):
    incoming = request.headers.get("x-request-id", "")
    request_id = incoming if 8 <= len(incoming) <= 64 and incoming.replace("-", "").isalnum() else uuid.uuid4().hex[:13]
    token = _request_id.set(request_id)
    start = time.perf_counter()
    try:
        response = await call_next(request)
        ms = int((time.perf_counter() - start) * 1000)
        # Query strings are not logged (options and ids; never needed to find a failure).
        level = (logging.DEBUG if request.url.path == "/health"
                 else logging.ERROR if response.status_code >= 500 else logging.INFO)
        log.log(level, "%s %s -> %s in %sms", request.method, request.url.path, response.status_code, ms)
        response.headers["X-Request-Id"] = request_id
        return response
    except Exception:
        log.exception("%s %s failed", request.method, request.url.path)
        raise
    finally:
        _request_id.reset(token)


@app.get("/")
def root():
    return {"status": "ok"}

@app.get("/favicon.ico", include_in_schema=False)
def favicon():
    from fastapi.responses import RedirectResponse
    return RedirectResponse(url="/docs")

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


# Importers write official content, so every import route needs an admin access token from the Journey API
# (Authorization: Bearer <token>). "/", "/health", and "/docs" stay open.
# import_job_router runs the same importers in the background (see routers/import_job_routes.py).
for router in (power_router, trait_router, job_router, race_router, item_router, creature_router, rules_router,
               import_job_router):
    app.include_router(router, dependencies=[Depends(require_admin)])
