import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { CheckCircle2, CircleAlert, FileUp, Loader2, RefreshCw, Upload } from "lucide-react";
import type { ImportAction, ImportJob, ImportKind } from "@/apis/adminApi";
import { listImportJobs, startImportJob } from "@/apis/adminApi";
import { getContentSources } from "@/apis/contentSourceApi";
import { cn } from "@/lib/utils";
import type { ContentSource } from "@/models/ContentSource";
import { EmptyNote, PrimaryButton, SecondaryButton, inputClass } from "../characters/editor/ui";
import ImportResultModal from "./ImportResultModal";
import { ID_LISTS, KINDS, USES_AI, isProblemList, kindLabel, listLabel } from "./importKinds";

/** How often running jobs are checked. */
const POLL_MS = 3000;

/** Upload documents to the agent importers, preview what they find, and import it. */
export default function AdminImports() {
  const [sources, setSources] = useState<ContentSource[] | null>(null);
  const [kind, setKind] = useState<ImportKind>("traits");
  const [action, setAction] = useState<ImportAction>("preview");
  const [sourceId, setSourceId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [allowPartial, setAllowPartial] = useState(false);
  const [createMissingTraits, setCreateMissingTraits] = useState(true);
  const [updateExistingTraits, setUpdateExistingTraits] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobs, setJobs] = useState<ImportJob[] | null>(null);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [openJob, setOpenJob] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  // The file behind each job started on this page, so a preview can be imported without choosing it again.
  const jobFiles = useRef(new Map<string, File>());

  const info = KINDS.find((k) => k.value === kind)!;
  const archive = info.archive === true && action === "archive";
  // Rules archives pick each chapter's source from its folder.
  const needsSource = !(kind === "rules" && archive);
  const accept = archive ? ".zip" : info.docxOnly ? ".docx" : ".txt,.docx,.pdf";

  useEffect(() => {
    getContentSources()
      .then((all) => {
        const official = all.filter((s) => s.kind !== "campaign");
        setSources(official);
        setSourceId((current) => current || (official.find((s) => s.kind === "core") ?? official[0])?.id || "");
      })
      .catch(() => setSources([]));
  }, []);

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      setJobs(await listImportJobs(signal));
      setJobsError(null);
    } catch (reason) {
      if (signal?.aborted) return;
      setJobsError(reason instanceof Error ? reason.message : "Could not reach the import service");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listImportJobs(controller.signal)
      .then(setJobs)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setJobsError(reason instanceof Error ? reason.message : "Could not reach the import service");
        }
      });
    return () => controller.abort();
  }, []);

  // Check again every few seconds while anything is running.
  const running = jobs?.some((j) => j.status === "running") ?? false;
  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [running, refresh]);

  const start = async (commit: boolean, upload: File, params: Record<string, string>, which = { kind, action }) => {
    setStarting(true);
    setError(null);
    try {
      const job = await startImportJob(which.kind, which.action, upload, { ...params, commit: String(commit) });
      jobFiles.current.set(job.id, upload);
      setJobs((current) => [job, ...(current ?? []).filter((j) => j.id !== job.id)]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start the import");
    } finally {
      setStarting(false);
    }
  };

  const formParams = (): Record<string, string> => {
    const params: Record<string, string> = { allow_partial_commit: String(allowPartial) };
    if (needsSource) params.source_id = sourceId;
    if (kind === "jobs") params.create_missing_traits = String(createMissingTraits);
    if (kind === "races") params.update_existing_traits = String(updateExistingTraits);
    // The chapter text can be large; the summary (sections, cards, images per chapter) is enough here.
    if (kind === "rules") params.include_sections = "false";
    return params;
  };

  const submit = (commit: boolean) => {
    if (!file) return setError("Choose a file first.");
    if (needsSource && !sourceId) return setError("Choose the content source to import into.");
    void start(commit, file, formParams());
  };

  /** Runs a finished preview again as a real import, with the same file and settings. */
  const importPreviewed = (job: ImportJob, partial: boolean) => {
    const upload = jobFiles.current.get(job.id);
    if (!upload) return;
    setOpenJob(null);
    void start(true, upload, { ...job.params, allow_partial_commit: String(partial) }, job);
  };

  const sourceName = (id: string | undefined) => sources?.find((s) => s.id === id)?.name;

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-surface p-4 shadow-sm sm:p-5">
        <div>
          <h3 className="text-lg font-semibold text-slate-900">Upload a document</h3>
          <p className="text-sm text-slate-500">
            Preview first to see what the importer finds; nothing is saved until you import.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="What the document contains">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              aria-pressed={kind === k.value}
              onClick={() => {
                setKind(k.value);
                if (!k.archive) setAction("preview");
                setFile(null);
                if (fileInput.current) fileInput.current.value = "";
              }}
              className={cn(
                "rounded-full border px-3 py-1 text-sm font-semibold",
                kind === k.value ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-surface text-slate-600",
              )}
            >
              {k.label}
            </button>
          ))}
        </div>

        {info.archive && (
          <div className="flex gap-4 text-sm" role="radiogroup" aria-label="Upload">
            {(["preview", "archive"] as const).map((a) => (
              <label key={a} className="flex items-center gap-2 font-medium text-slate-700">
                <input
                  type="radio"
                  name="import-action"
                  checked={action === a}
                  onChange={() => {
                    setAction(a);
                    setFile(null);
                    if (fileInput.current) fileInput.current.value = "";
                  }}
                  className="accent-violet-600"
                />
                {a === "preview" ? (kind === "rules" ? "One chapter (.docx)" : "One document") : "A .zip of documents"}
              </label>
            ))}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">File</span>
            <input
              ref={fileInput}
              type="file"
              accept={accept}
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-100 file:px-3 file:py-2 file:text-sm file:font-semibold file:text-violet-700 hover:file:bg-violet-200"
            />
            <span className="block text-xs text-slate-500">
              {archive
                ? kind === "rules"
                  ? "The rules folder zipped. Chapters under Settings/<Name> Setting/ go to that source; the rest to Core."
                  : "Every .docx in the zip is imported."
                : kind === "rules"
                  ? "The name must start with the chapter number, e.g. 04_Combat.docx."
                  : ".txt, .docx, or .pdf"}
            </span>
          </label>

          {needsSource && (
            <label className="space-y-1">
              <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Import into</span>
              <select value={sourceId} onChange={(event) => setSourceId(event.target.value)} className={inputClass}>
                {sources === null && <option value="">Loading…</option>}
                {sources?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="space-y-2 text-sm">
          {kind === "jobs" && (
            <Toggle checked={createMissingTraits} onChange={setCreateMissingTraits}>
              Create traits the jobs use that do not exist yet
            </Toggle>
          )}
          {kind === "races" && (
            <Toggle checked={updateExistingTraits} onChange={setUpdateExistingTraits}>
              Overwrite existing racial traits with this document's version
            </Toggle>
          )}
          {kind !== "rules" || archive ? (
            <Toggle checked={allowPartial} onChange={setAllowPartial}>
              Import even if some entries are invalid (only the valid ones are saved)
            </Toggle>
          ) : null}
        </div>

        {USES_AI.includes(kind) && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            This importer reads the document with AI. Every run (preview or import) reads it again, and long documents
            can take several minutes.
          </p>
        )}

        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

        <div className="flex flex-wrap justify-end gap-2">
          <SecondaryButton type="button" disabled={starting || !file} onClick={() => submit(false)}>
            <FileUp size={15} /> Preview
          </SecondaryButton>
          <PrimaryButton type="button" disabled={starting || !file} onClick={() => submit(true)}>
            <Upload size={15} /> Import
          </PrimaryButton>
        </div>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-slate-900">Recent imports</h3>
          <button
            type="button"
            onClick={() => void refresh()}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
        {jobsError && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{jobsError}</p>}
        {jobs === null && !jobsError ? (
          <p className="text-sm text-slate-500">Loading…</p>
        ) : !jobs || jobs.length === 0 ? (
          <EmptyNote>No imports yet. Imports are kept for 12 hours (and until the import service restarts).</EmptyNote>
        ) : (
          <ul className="space-y-2">
            {jobs.map((job) => (
              <li key={job.id}>
                <button
                  type="button"
                  onClick={() => setOpenJob(job.id)}
                  className="flex w-full items-start gap-3 rounded-2xl border border-slate-200 bg-surface p-3 text-left shadow-sm hover:border-violet-300"
                >
                  <StatusIcon job={job} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-900">{job.file_name}</span>
                    <span className="block text-xs text-slate-500">
                      {kindLabel(job.kind)}
                      {job.action === "archive" ? " (zip)" : ""} · {job.committed ? "Imported" : job.params.commit === "true" ? "Import" : "Preview"}
                      {sourceName(job.params.source_id) ? ` into ${sourceName(job.params.source_id)}` : ""} ·{" "}
                      {new Date(job.created_at).toLocaleString()}
                      {job.started_by ? ` · ${job.started_by}` : ""}
                    </span>
                    {job.status === "failed" && job.error && (
                      <span className="mt-1 block text-sm text-red-700">{job.error}</span>
                    )}
                    {job.status === "done" && <CountsLine counts={job.counts} />}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {openJob && (
        <ImportResultModal
          jobId={openJob}
          sourceName={sourceName}
          canImport={(job) => jobFiles.current.has(job.id)}
          onImport={importPreviewed}
          onClose={() => setOpenJob(null)}
        />
      )}
    </div>
  );
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-start gap-2 font-medium text-slate-700">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 accent-violet-600"
      />
      {children}
    </label>
  );
}

function StatusIcon({ job }: { job: ImportJob }) {
  if (job.status === "running") return <Loader2 size={20} className="mt-0.5 shrink-0 animate-spin text-violet-600" aria-label="Running" />;
  if (job.status === "failed") return <CircleAlert size={20} className="mt-0.5 shrink-0 text-red-600" aria-label="Failed" />;
  return <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-emerald-600" aria-label="Done" />;
}

/** "12 valid traits · 1 invalid traits": the result lists, with the problems in red. */
function CountsLine({ counts }: { counts: Record<string, number> }) {
  const parts = Object.entries(counts).filter(([key, n]) => n > 0 && !ID_LISTS.has(key));
  if (parts.length === 0) return <span className="mt-1 block text-sm text-slate-500">Nothing found</span>;
  return (
    <span className="mt-1 flex flex-wrap gap-x-3 text-sm">
      {parts.map(([key, n]) => (
        <span key={key} className={isProblemList(key) ? "text-red-700" : "text-slate-700"}>
          {n} {listLabel(key)}
        </span>
      ))}
    </span>
  );
}
