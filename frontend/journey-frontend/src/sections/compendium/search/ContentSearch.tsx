import { useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { ContentResults } from "./ContentResults";
import { SEARCH_KINDS } from "./searchKinds";
import type { SearchEntities, SearchKind, SearchKindConfig, SearchRequests } from "./searchKinds";
import { useContentPages } from "./useContentPages";

export type SearchLayout = "page" | "panel";

export interface ContentSearchProps<K extends SearchKind> {
  /** Only content from these sources; leave out (or empty) for everything the user can read. */
  sourceIds?: string[];
  /** The filters, when the caller keeps them (e.g. per compendium tab); otherwise this search keeps its own. */
  filters?: SearchRequests[K] | null;
  onFiltersChange?: (filters: SearchRequests[K] | null) => void;
  /** "page": filters beside the results (the compendium page); "panel": filters above them (windows, dialogs). */
  layout?: SearchLayout;
  /** What tapping a card does; by default it shows the full details. */
  onOpen?: (entity: SearchEntities[K]) => void;
  /** Turns the results into a list to pick from: a tick beside each card. */
  selection?: { isSelected: (entity: SearchEntities[K]) => boolean; toggle: (entity: SearchEntities[K]) => void };
  /** Change it to search again (e.g. after the content was edited). */
  reloadKey?: number;
  /** Shown when there is nothing at all yet (no search or filter set). */
  emptyText?: string;
  /** Height limit of the results' scroll area. */
  listClassName?: string;
}

type AnyEntity = { id: string };
type AnyConfig = SearchKindConfig<AnyEntity, Record<string, unknown>>;

/**
 * The compendium search for one content type: its search box and filters, and its cards, which open the full
 * details. Every search in the app is one of these (the compendium, play, look-up, linking content, and the
 * prep and admin content lists).
 */
export function ContentSearch<K extends SearchKind>({
  kind,
  sourceIds,
  filters: controlled,
  onFiltersChange,
  layout = "panel",
  onOpen,
  selection,
  reloadKey = 0,
  emptyText,
  listClassName,
}: ContentSearchProps<K> & { kind: K }) {
  const config = SEARCH_KINDS[kind] as unknown as AnyConfig;
  const [own, setOwn] = useState<Record<string, unknown> | null>(null);
  const filters = (controlled === undefined ? own : controlled) as Record<string, unknown> | null;
  const setFilters = (next: Record<string, unknown> | null) => {
    if (controlled === undefined) setOwn(next);
    onFiltersChange?.(next as SearchRequests[K] | null);
  };
  const [details, setDetails] = useState<AnyEntity | null>(null);

  const sources = sourceIds ?? [];
  const pages = useContentPages<AnyEntity>(`${kind}|${JSON.stringify(filters)}|${sources.join(",")}|${reloadKey}`, (page, size) =>
    config.fetch({ ...(filters ?? config.empty), ...(sources.length ? { sourceIds: sources } : {}), page, size }, page, size),
  );
  const open = (entity: AnyEntity) => (onOpen ? onOpen(entity as SearchEntities[K]) : setDetails(entity));
  const label = config.label.toLowerCase();

  const filter = <config.Filter key={kind} onApply={setFilters} initialFilters={filters} />;
  const results = (
    <ContentResults
      pages={pages}
      label={label}
      getKey={(e) => e.id}
      className={listClassName}
      emptyMessage={filters ? "No content to load" : (emptyText ?? "No content to load")}
      emptyHint={filters ? `No ${label} match your search or filters. Try clearing them.` : undefined}
      renderItem={(entity) => {
        const card = config.card(entity, open);
        if (!selection) return card;
        const on = selection.isSelected(entity as SearchEntities[K]);
        return (
          <div className="flex items-stretch gap-2">
            <button
              type="button"
              onClick={() => selection.toggle(entity as SearchEntities[K])}
              aria-pressed={on}
              aria-label={`${on ? "Unselect" : "Select"} ${config.nameOf(entity)}`}
              className={cn(
                "flex w-10 shrink-0 items-center justify-center rounded-xl border transition",
                on ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-surface text-transparent hover:border-violet-300",
              )}
            >
              <span className={cn("flex h-5 w-5 items-center justify-center rounded-md border", on ? "border-white" : "border-slate-300")}>
                <Check size={14} strokeWidth={3} className={on ? "text-white" : "text-transparent"} />
              </span>
            </button>
            <div className="min-w-0 flex-1">{card}</div>
          </div>
        );
      }}
    />
  );

  return (
    <>
      {layout === "page" ? (
        <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
            <div className="mb-3 flex items-center justify-between gap-2">
              <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-slate-500">Filters</p>
              <span className="rounded-full bg-violet-100 px-2 py-1 text-[0.625rem] font-semibold uppercase tracking-wide text-violet-700">{config.label}</span>
            </div>
            {filter}
          </aside>
          <main className="rounded-2xl border border-slate-200 bg-surface p-4 shadow-sm">
            <div className="mb-4">
              <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-slate-500">Content</p>
              <h3 className="mt-1 text-lg font-semibold text-slate-900">{config.label}</h3>
            </div>
            {results}
          </main>
        </div>
      ) : (
        <div className="space-y-3">
          {filter}
          {results}
        </div>
      )}
      {details && config.details(details, () => setDetails(null))}
    </>
  );
}

/* One search per content type: the same component, named for what it searches. */
export const TraitSearch = (props: ContentSearchProps<"traits">) => <ContentSearch kind="traits" {...props} />;
export const PowerSearch = (props: ContentSearchProps<"powers">) => <ContentSearch kind="powers" {...props} />;
export const ItemSearch = (props: ContentSearchProps<"items">) => <ContentSearch kind="items" {...props} />;
export const CreatureSearch = (props: ContentSearchProps<"creatures">) => <ContentSearch kind="creatures" {...props} />;
export const RaceSearch = (props: ContentSearchProps<"races">) => <ContentSearch kind="races" {...props} />;
export const JobSearch = (props: ContentSearchProps<"jobs">) => <ContentSearch kind="jobs" {...props} />;
