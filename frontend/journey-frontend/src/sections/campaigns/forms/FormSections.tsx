import type { ReactNode } from "react";
import { ChevronRight, Link2, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ContentSearch } from "../../compendium/search/ContentSearch";
import type { SearchEntities, SearchKind } from "../../compendium/search/searchKinds";
import { SEARCH_KINDS } from "../../compendium/search/searchKinds";
import { Modal, PrimaryButton, SecondaryButton } from "../../characters/editor/ui";

/** One tab of a long content form. */
export interface FormSection<T extends string> {
  id: T;
  label: string;
  /** Shown beside the label (e.g. how many abilities). */
  count?: number;
}

/**
 * Tabs that split a long form (a creature's basics, stats, abilities, ...) so only one part shows at a time; they
 * stay at the top of the dialog while it scrolls. The parts keep their values while hidden: the form owns the state.
 */
export function SectionTabs<T extends string>({ sections, value, onChange }: { sections: FormSection<T>[]; value: T; onChange: (id: T) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Form sections"
      className="sticky -top-4 z-10 -mx-5 mb-1 flex gap-1 overflow-x-auto border-b border-slate-200 bg-raised px-5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {sections.map((section) => {
        const active = section.id === value;
        return (
          <button
            key={section.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(section.id)}
            className={cn(
              "flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors",
              active ? "bg-violet-600 text-white" : "text-slate-600 hover:bg-slate-100",
            )}
          >
            {section.label}
            {section.count !== undefined && (
              <span className={cn("rounded-full px-1.5 text-[0.6875rem] tabular-nums", active ? "bg-white/20" : "bg-slate-200 text-slate-600")}>
                {section.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** One row of an {@link EntryList}. */
export interface EntryRow {
  title: string;
  /** A short line under the title (timing, costs, damage, ...). */
  meta?: string;
  /** Shown with a link mark: the entry links other content (a power, a trait). */
  linked?: boolean;
  /** Marks a row that cannot be saved yet (e.g. no name). */
  problem?: string;
}

/**
 * A list of entries (abilities, attacks) as short rows; tapping a row opens it on its own (an {@link EntryDialog}),
 * so a long list stays easy to scan. {@code actions} are the buttons that add entries.
 */
export function EntryList({ rows, onOpen, actions, empty }: { rows: EntryRow[]; onOpen: (index: number) => void; actions: ReactNode; empty: string }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">{actions}</div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-surface">
          {rows.map((row, index) => (
            <li key={index}>
              <button type="button" onClick={() => onOpen(index)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
                {row.linked && <Link2 size={15} className="shrink-0 text-violet-600" aria-label="Linked" />}
                <span className="min-w-0 flex-1">
                  <span className={cn("block truncate text-sm font-semibold", row.title ? "text-slate-900" : "italic text-slate-400")}>
                    {row.title || "Untitled"}
                  </span>
                  {(row.problem || row.meta) && (
                    <span className={cn("block truncate text-xs", row.problem ? "font-medium text-red-600" : "text-slate-500")}>
                      {row.problem ?? row.meta}
                    </span>
                  )}
                </span>
                <ChevronRight size={16} className="shrink-0 text-slate-400" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A button for {@link EntryList}'s actions. */
export function AddButton({ icon = "plus", onClick, children }: { icon?: "plus" | "link"; onClick: () => void; children: ReactNode }) {
  const Icon = icon === "link" ? Link2 : Plus;
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-lg border border-violet-200 bg-violet-50 px-3 py-1.5 text-sm font-semibold text-violet-700 hover:bg-violet-100"
    >
      <Icon size={15} /> {children}
    </button>
  );
}

/** One entry of a list (an ability, an attack) on its own, above the form; edits apply as they are typed. */
export function EntryDialog({ title, onClose, onRemove, children }: { title: string; onClose: () => void; onRemove: () => void; children: ReactNode }) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      wide
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <button type="button" onClick={onRemove} className="flex items-center gap-1.5 rounded-lg px-2 py-2 text-sm font-semibold text-red-700 hover:bg-red-50">
            <Trash2 size={15} /> Remove
          </button>
          <PrimaryButton onClick={onClose}>Done</PrimaryButton>
        </div>
      }
    >
      <div className="space-y-3">{children}</div>
    </Modal>
  );
}

/**
 * Picks one entry of a kind (a power to link, an item to base on, an entry to copy) with the compendium search,
 * limited to {@code sourceIds}.
 */
export function EntityPicker<K extends SearchKind>({
  kind,
  title,
  hint,
  sourceIds,
  onPick,
  onClose,
}: {
  kind: K;
  title: string;
  hint?: string;
  sourceIds: string[];
  onPick: (entity: SearchEntities[K]) => void;
  onClose: () => void;
}) {
  return (
    <Modal title={title} subtitle={hint} onClose={onClose} wide tall footer={<SecondaryButton onClick={onClose}>Cancel</SecondaryButton>}>
      <ContentSearch
        kind={kind}
        sourceIds={sourceIds}
        onOpen={(entity) => onPick(entity)}
        emptyText={`Search for the ${SEARCH_KINDS[kind].singular.toLowerCase()} to use.`}
        listClassName="max-h-none"
      />
    </Modal>
  );
}
