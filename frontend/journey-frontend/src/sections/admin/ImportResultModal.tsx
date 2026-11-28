import { useEffect, useState } from "react";
import { ChevronDown, Loader2, Upload } from "lucide-react";
import type { ImportJob, ImportJobWithResult } from "@/apis/adminApi";
import { getImportJob } from "@/apis/adminApi";
import { cn } from "@/lib/utils";
import { Modal, PrimaryButton, SecondaryButton } from "../characters/editor/ui";
import { ID_LISTS, isProblemList, kindLabel, listLabel } from "./importKinds";

const POLL_MS = 3000;

type Entry = Record<string, unknown>;

const isEntry = (value: unknown): value is Entry => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : null);

/** The best name for one result entry: a trait's name, a chapter's title, a file's path, ... */
function titleOf(entry: Entry, index: number): string {
  for (const key of ["name", "title", "file", "file_name", "source_name"]) {
    const value = text(entry[key]);
    if (value) return value;
  }
  const source = text(entry.source_text);
  if (source) return source.length > 80 ? `${source.slice(0, 80)}…` : source;
  return `Entry ${index + 1}`;
}

/** One job's outcome: what the importer found (or why it failed), and Import for a finished preview. */
export default function ImportResultModal({
  jobId,
  sourceName,
  canImport,
  onImport,
  onClose,
}: {
  jobId: string;
  sourceName: (id: string | undefined) => string | undefined;
  /** Whether the job's file is still at hand (it was started on this page since it was opened). */
  canImport: (job: ImportJob) => boolean;
  onImport: (job: ImportJob, allowPartial: boolean) => void;
  onClose: () => void;
}) {
  const [job, setJob] = useState<ImportJobWithResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const next = await getImportJob(jobId);
        if (stopped) return;
        setJob(next);
        setError(null);
        if (next.status === "running") timer = window.setTimeout(() => void load(), POLL_MS);
      } catch (reason) {
        if (!stopped) setError(reason instanceof Error ? reason.message : "Could not load the import");
      }
    };
    void load();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [jobId]);

  const result = job?.result ?? null;
  const lists = result
    ? Object.entries(result).filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]) && !ID_LISTS.has(entry[0]))
    : [];
  const invalidCount = lists.filter(([key]) => isProblemList(key)).reduce((n, [, items]) => n + items.length, 0);
  const wasPreview = job?.status === "done" && !job.committed && job.params.commit !== "true";
  const fileAtHand = job ? canImport(job) : false;

  const footer =
    job && wasPreview ? (
      fileAtHand ? (
        <>
          <SecondaryButton onClick={onClose}>Close</SecondaryButton>
          {invalidCount > 0 ? (
            <PrimaryButton onClick={() => onImport(job, true)}>
              <Upload size={15} /> Import the valid ones
            </PrimaryButton>
          ) : (
            <PrimaryButton onClick={() => onImport(job, false)}>
              <Upload size={15} /> Import
            </PrimaryButton>
          )}
        </>
      ) : (
        <p className="w-full text-sm text-slate-500">To import this, choose the file again above and press Import.</p>
      )
    ) : undefined;

  return (
    <Modal
      title={job?.file_name ?? "Import"}
      subtitle={
        job && (
          <>
            {kindLabel(job.kind)}
            {job.action === "archive" ? " (zip)" : ""}
            {sourceName(job.params.source_id) ? ` into ${sourceName(job.params.source_id)}` : ""} ·{" "}
            {job.committed ? "imported" : job.params.commit === "true" ? "import" : "preview"}
          </>
        )
      }
      onClose={onClose}
      wide
      tall
      footer={footer}
    >
      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!job && !error && <p className="text-sm text-slate-500">Loading…</p>}

      {job?.status === "running" && (
        <div className="flex items-center gap-2 rounded-xl bg-violet-50 px-3 py-3 text-sm text-violet-800">
          <Loader2 size={16} className="animate-spin" /> Still running. This page checks again every few seconds; you can
          close it and come back.
        </div>
      )}

      {job?.status === "failed" && (
        <div className="space-y-1 rounded-xl bg-red-50 px-3 py-3 text-sm text-red-800">
          <p className="font-semibold">The import failed{job.status_code ? ` (HTTP ${job.status_code})` : ""}.</p>
          <p>{job.error}</p>
        </div>
      )}

      {job?.status === "done" && (
        <div className="space-y-3">
          <p
            className={cn(
              "rounded-xl px-3 py-2 text-sm",
              job.committed ? "bg-emerald-50 text-emerald-800" : "bg-slate-50 text-slate-700",
            )}
          >
            {job.committed
              ? "Imported. The entries below were saved."
              : invalidCount > 0
                ? `Preview only, nothing saved. ${invalidCount} entr${invalidCount === 1 ? "y has" : "ies have"} problems; fix the document, or import only the valid ones.`
                : "Preview only, nothing saved."}
          </p>
          {lists.length === 0 && <p className="text-sm text-slate-500">The importer returned no entries.</p>}
          {lists.map(([key, items]) => (
            <ResultList key={key} name={key} items={items} />
          ))}
        </div>
      )}
    </Modal>
  );
}

function ResultList({ name, items }: { name: string; items: unknown[] }) {
  const problem = isProblemList(name);
  const [open, setOpen] = useState(problem);
  if (items.length === 0) return null;
  return (
    <section className={cn("rounded-xl border", problem ? "border-red-200" : "border-slate-200")}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
      >
        <span className={cn("text-sm font-semibold capitalize", problem ? "text-red-700" : "text-slate-800")}>
          {listLabel(name)} ({items.length})
        </span>
        <ChevronDown size={16} className={cn("text-slate-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="divide-y divide-slate-100 border-t border-slate-100">
          {items.map((item, index) => (
            <li key={index} className="px-3 py-2 text-sm">
              {isEntry(item) ? <EntryView entry={item} index={index} /> : <span>{String(item)}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** One entry: its name, then any errors, warnings, or missing references, and the text it came from. */
function EntryView({ entry, index }: { entry: Entry; index: number }) {
  const errors = Array.isArray(entry.errors) ? entry.errors.map(String) : text(entry.error) ? [text(entry.error)!] : [];
  const warnings = Array.isArray(entry.warnings) ? entry.warnings.map(String) : [];
  const missing = Array.isArray(entry.missing_entities) ? entry.missing_entities.filter(isEntry) : [];
  const source = text(entry.source_text);
  const facts = ["section_count", "card_count", "image_count", "number", "reason"]
    .map((key) => [key, text(entry[key])] as const)
    .filter(([, value]) => value !== null);
  const [showSource, setShowSource] = useState(false);
  return (
    <div className="space-y-1">
      <div className="font-medium text-slate-900">{titleOf(entry, index)}</div>
      {facts.length > 0 && (
        <div className="text-xs text-slate-500">{facts.map(([key, value]) => `${listLabel(key)}: ${value}`).join(" · ")}</div>
      )}
      {errors.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-red-700">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-amber-700">
          {warnings.map((w, i) => (
            <li key={i}>{w}</li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <p className="text-xs text-amber-700">
          Not in the database yet (import them first): {missing.map((m, i) => titleOf(m, i)).join(", ")}
        </p>
      )}
      {source && titleOf(entry, index) !== source && (
        <>
          <button type="button" onClick={() => setShowSource((s) => !s)} className="text-xs font-semibold text-violet-700">
            {showSource ? "Hide" : "Show"} the text it came from
          </button>
          {showSource && (
            <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-xs text-slate-700">{source}</pre>
          )}
        </>
      )}
    </div>
  );
}
