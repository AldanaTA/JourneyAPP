import { useEffect, useState } from "react";
import { Bug, CheckCircle2, ChevronLeft, ChevronRight, Lightbulb, MessageSquare } from "lucide-react";
import type { Feedback, FeedbackPage, FeedbackStatus } from "@/apis/feedbackApi";
import { listFeedback, updateFeedback } from "@/apis/feedbackApi";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { EmptyNote, inputClass } from "../characters/editor/ui";

const PAGE_SIZE = 25;
const FILTERS: { value: FeedbackStatus | "all"; label: string }[] = [
  { value: "new", label: "New" },
  { value: "read", label: "Read" },
  { value: "resolved", label: "Resolved" },
  { value: "all", label: "All" },
];
const KIND_ICON = { bug: Bug, idea: Lightbulb, other: MessageSquare } as const;
const KIND_LABEL = { bug: "Bug", idea: "Idea", other: "Other" } as const;

/** Bug reports and feedback from users: read them, mark them read or resolved, and leave a note for other admins. */
export default function AdminFeedback() {
  const [status, setStatus] = useState<FeedbackStatus | "all">("new");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<FeedbackPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    listFeedback(status, page, PAGE_SIZE)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((reason: unknown) => !cancelled && setError(reason instanceof Error ? reason.message : "Could not load the feedback"));
    return () => {
      cancelled = true;
    };
  }, [status, page, reloadKey]);

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Show">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={status === f.value}
            onClick={() => {
              setStatus(f.value);
              setPage(0);
            }}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-semibold",
              status === f.value ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-surface text-slate-600",
            )}
          >
            {f.label}
            {f.value === "new" && data && data.newCount > 0 ? ` (${data.newCount})` : ""}
          </button>
        ))}
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!data ? (
        <div className="flex items-center justify-center gap-2 py-10 text-slate-500">
          <Spinner className="h-4 w-4" /> Loading…
        </div>
      ) : data.items.length === 0 ? (
        <EmptyNote>{status === "new" ? "Nothing new. Everything has been read." : "Nothing here."}</EmptyNote>
      ) : (
        <ul className="space-y-2">
          {data.items.map((item) => (
            <FeedbackItem key={item.id} item={item} onChanged={() => setReloadKey((k) => k + 1)} />
          ))}
        </ul>
      )}

      {data && data.total > PAGE_SIZE && (
        <div className="flex items-center justify-between text-sm text-slate-600">
          <button
            type="button"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold hover:bg-slate-100 disabled:opacity-40"
          >
            <ChevronLeft size={16} /> Previous
          </button>
          <span>
            Page {page + 1} of {pages}
          </span>
          <button
            type="button"
            disabled={page + 1 >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="flex items-center gap-1 rounded-lg px-2 py-1.5 font-semibold hover:bg-slate-100 disabled:opacity-40"
          >
            Next <ChevronRight size={16} />
          </button>
        </div>
      )}
    </div>
  );
}

function FeedbackItem({ item, onChanged }: { item: Feedback; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(item.adminNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const Icon = KIND_ICON[item.kind];

  const save = async (status?: FeedbackStatus) => {
    setBusy(true);
    setError(null);
    try {
      await updateFeedback(item.id, { status, admin_note: note });
      onChanged();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save");
    } finally {
      setBusy(false);
    }
  };

  const toggle = () => {
    const opening = !open;
    setOpen(opening);
    // Opening a new report marks it read.
    if (opening && item.status === "new") {
      void updateFeedback(item.id, { status: "read" }).catch(() => undefined);
    }
  };

  return (
    <li className={cn("rounded-2xl border bg-surface shadow-sm", item.status === "new" ? "border-violet-300" : "border-slate-200")}>
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-start gap-3 p-3 text-left">
        <Icon size={18} className={cn("mt-0.5 shrink-0", item.kind === "bug" ? "text-red-600" : "text-violet-600")} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{KIND_LABEL[item.kind]}</span>
            {item.status === "new" && <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[0.6875rem] font-bold text-violet-700">New</span>}
            {item.status === "resolved" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[0.6875rem] font-bold text-emerald-700">
                <CheckCircle2 size={12} aria-hidden="true" /> Resolved
              </span>
            )}
            <span className="text-xs text-slate-500">
              {item.userName ?? "Deleted account"} · {new Date(item.createdAt).toLocaleString()}
            </span>
          </span>
          <span className={cn("mt-1 block text-sm text-slate-700", !open && "line-clamp-2")}>{item.message}</span>
        </span>
      </button>

      {open && (
        <div className="space-y-3 border-t border-slate-100 px-3 pb-3 pt-2 text-sm">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            {item.page && (
              <>
                <dt className="text-slate-500">Page</dt>
                <dd className="break-all text-slate-800">{item.page}</dd>
              </>
            )}
            {item.errorReference && (
              <>
                <dt className="text-slate-500">Error reference</dt>
                <dd className="font-mono text-slate-800">{item.errorReference} (search the API log for req={item.errorReference})</dd>
              </>
            )}
            {item.userEmail && (
              <>
                <dt className="text-slate-500">Email</dt>
                <dd className="text-slate-800">
                  <a className="text-violet-700 underline" href={`mailto:${item.userEmail}`}>
                    {item.userEmail}
                  </a>
                </dd>
              </>
            )}
            {item.userAgent && (
              <>
                <dt className="text-slate-500">Browser</dt>
                <dd className="break-all text-slate-800">{item.userAgent}</dd>
              </>
            )}
            {item.handledByName && (
              <>
                <dt className="text-slate-500">Handled by</dt>
                <dd className="text-slate-800">{item.handledByName}</dd>
              </>
            )}
          </dl>
          <label className="block space-y-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Note for other admins</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={2000} className={cn(inputClass, "resize-y")} />
          </label>
          {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void save()}
              className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              Save note
            </button>
            {item.status !== "resolved" ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void save("resolved")}
                className="rounded-lg bg-violet-600 px-3 py-1.5 font-semibold text-white hover:brightness-90 disabled:opacity-50"
              >
                Mark resolved
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => void save("read")}
                className="rounded-lg border border-slate-200 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Reopen
              </button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
