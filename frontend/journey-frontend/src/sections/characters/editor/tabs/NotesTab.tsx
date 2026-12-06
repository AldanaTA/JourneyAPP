import { useState } from "react";
import { Pin, PinOff, Search, Trash2 } from "lucide-react";
import { Markdown } from "@/components/markdown/Markdown";
import { plainText } from "@/components/markdown/markdownText";
import { RichTextEditor } from "@/components/markdown/RichTextEditor";
import { cn } from "@/lib/utils";
import type { DraftNote } from "../draft";
import { draftNote } from "../draft";
import { useDraft, useReadOnly, useUpdate } from "../hooks";
import { ConfirmDialog, EmptyNote, Fab, inputClass, Modal, Panel, PrimaryButton } from "../ui";

function formatDate(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * The player's notes on the character: as many as they like, each a title and a markdown body. Pinned notes come
 * first; the search looks in titles and bodies. Like the rest of the sheet, a campaign character's notes can be read
 * by its storytellers.
 */
export default function NotesTab() {
  const d = useDraft();
  const readOnly = useReadOnly();
  const update = useUpdate();
  const [open, setOpen] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();
  const shown = d.notebook
    .filter((n) => !query || n.title.toLowerCase().includes(query) || n.body.toLowerCase().includes(query))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));

  const create = () => {
    const note = draftNote();
    update((x) => void x.notebook.unshift(note));
    setOpen(note.key);
  };

  return (
    <div className="space-y-4">
      <Panel title="Notes" action={<span className="text-xs text-slate-500">{d.notebook.length} note{d.notebook.length === 1 ? "" : "s"}</span>}>
        {d.notebook.length > 3 && (
          <label className="relative mb-3 block">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search notes" aria-label="Search notes" className={cn(inputClass, "pl-9")} />
          </label>
        )}
        {shown.length ? (
          <div className="space-y-2">
            {shown.map((n) => (
              <button
                key={n.key}
                type="button"
                onClick={() => setOpen(n.key)}
                className="block w-full rounded-xl border border-slate-200 bg-raised px-3 py-2.5 text-left hover:border-violet-300"
              >
                <span className="flex items-center gap-1.5">
                  {n.pinned && <Pin size={13} className="shrink-0 fill-violet-500 text-violet-500" aria-label="Pinned" />}
                  <span className={cn("truncate font-semibold", n.title.trim() ? "text-slate-900" : "text-slate-400")}>{n.title.trim() || "Untitled"}</span>
                  {formatDate(n.updatedAt) && <span className="ml-auto shrink-0 text-xs text-slate-400">{formatDate(n.updatedAt)}</span>}
                </span>
                {plainText(n.body) && <span className="mt-0.5 line-clamp-2 block whitespace-pre-line text-sm text-slate-500">{plainText(n.body)}</span>}
              </button>
            ))}
          </div>
        ) : (
          <EmptyNote>
            {query ? "No notes match." : readOnly ? "No notes." : "No notes yet. Keep track of people, places, clues, and plans with the + button."}
          </EmptyNote>
        )}
      </Panel>

      {!readOnly && <Fab label="New note" onClick={create} className="bottom-24" />}
      {open && <NoteModal noteKey={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Reading or writing one note. A new note left empty is dropped when it closes. */
function NoteModal({ noteKey, onClose }: { noteKey: string; onClose: () => void }) {
  const d = useDraft();
  const readOnly = useReadOnly();
  const update = useUpdate();
  const note = d.notebook.find((n) => n.key === noteKey);
  const [confirm, setConfirm] = useState(false);
  if (!note) return null;

  const change = (fn: (n: DraftNote) => void) =>
    update((x) => {
      const target = x.notebook.find((n) => n.key === noteKey);
      if (target) fn(target);
    });
  const remove = () => update((x) => void (x.notebook = x.notebook.filter((n) => n.key !== noteKey)));
  const close = () => {
    if (!readOnly && !note.title.trim() && !note.body.trim()) remove();
    onClose();
  };

  if (confirm) {
    return (
      <ConfirmDialog
        title="Delete this note?"
        message={<>“{note.title.trim() || "Untitled"}” is deleted when the character is next saved.</>}
        confirmLabel="Delete"
        onConfirm={() => {
          remove();
          onClose();
        }}
        onClose={() => setConfirm(false)}
      />
    );
  }

  return (
    <Modal
      title={readOnly ? note.title.trim() || "Untitled" : "Note"}
      onClose={close}
      wide
      tall
      footer={
        readOnly ? undefined : (
          <>
            <button type="button" onClick={() => setConfirm(true)} className="mr-auto flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">
              <Trash2 size={15} /> Delete
            </button>
            <PrimaryButton onClick={close}>Done</PrimaryButton>
          </>
        )
      }
    >
      {readOnly ? (
        note.body.trim() ? <Markdown body={note.body} /> : <p className="text-sm text-slate-500">This note is empty.</p>
      ) : (
        <div className="flex h-full flex-col gap-3">
          <div className="flex items-center gap-2">
            <input
              value={note.title}
              onChange={(e) => change((n) => void (n.title = e.target.value))}
              placeholder="Title"
              aria-label="Title"
              maxLength={200}
              autoFocus={!note.title}
              className={cn(inputClass, "font-semibold")}
            />
            <button
              type="button"
              onClick={() => change((n) => void (n.pinned = !n.pinned))}
              aria-pressed={note.pinned}
              title={note.pinned ? "Unpin" : "Pin to the top"}
              className={cn("shrink-0 rounded-lg p-2", note.pinned ? "bg-violet-100 text-violet-700" : "text-slate-400 hover:bg-slate-100 hover:text-slate-700")}
            >
              {note.pinned ? <PinOff size={16} /> : <Pin size={16} />}
            </button>
          </div>
          <RichTextEditor
            value={note.body}
            onChange={(body) => change((n) => void (n.body = body))}
            label="Note"
            placeholder="Write anything: people, places, clues, plans."
            fill
          />
        </div>
      )}
    </Modal>
  );
}
