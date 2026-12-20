import { lazy, Suspense, useEffect, useState } from "react";
import type { RuleFilterRequest } from "@/apis/rulesApi";
import { Spinner } from "@/components/ui/spinner";
import { CategorySelector } from "../components/CategorySelector";
import type { CompendiumCategory } from "../components/CategorySelector";
import { ContentSearch } from "./ContentSearch";
import type { SearchLayout } from "./ContentSearch";
import type { SearchKind, SearchRequests } from "./searchKinds";

const RuleFilter = lazy(() => import("../components/filters/RuleFilter"));
const RuleLoader = lazy(() => import("../components/loaders/RuleLoader"));

const KIND_OF: Record<Exclude<CompendiumCategory, "Rules">, SearchKind> = {
  Races: "races",
  Powers: "powers",
  Traits: "traits",
  Jobs: "jobs",
  Items: "items",
  Creatures: "creatures",
};

type Filters = { [K in SearchKind]?: SearchRequests[K] | null } & { rules?: RuleFilterRequest | null };

interface Remembered {
  category: CompendiumCategory;
  filters: Filters;
}

/** The tab and searches saved under {@code key} in this browser tab (sessionStorage), if any. */
function loadRemembered(key: string | undefined): Remembered | null {
  if (!key) return null;
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(key) ?? "null") as Partial<Remembered> | null;
    if (!saved || typeof saved.category !== "string" || typeof saved.filters !== "object" || saved.filters === null) return null;
    return { category: saved.category, filters: saved.filters };
  } catch {
    return null;
  }
}

/**
 * The compendium: a tab per content type and that type's search and filters. The compendium page shows it with
 * the filters beside the results; play, the player's pull-out, and look-up show it in a panel. {@code sourceIds}
 * limits the content to a campaign's or a character's sources.
 */
export function CompendiumBrowser({
  layout = "panel",
  sourceIds,
  initial = "Rules",
  rememberAs,
}: {
  layout?: SearchLayout;
  sourceIds?: string[];
  initial?: CompendiumCategory;
  /**
   * Keeps the open tab and the searches under this key for the browser tab's session, so leaving (e.g. "Open in book"
   * to the rules reader) and coming back shows the same results.
   */
  rememberAs?: string;
}) {
  const [remembered] = useState(() => loadRemembered(rememberAs));
  const [category, setCategory] = useState<CompendiumCategory>(remembered?.category ?? initial);
  // Each tab keeps its search and filters while you look at another.
  const [filters, setFilters] = useState<Filters>(remembered?.filters ?? {});

  useEffect(() => {
    if (!rememberAs) return;
    try {
      window.sessionStorage.setItem(rememberAs, JSON.stringify({ category, filters } satisfies Remembered));
    } catch {
      // Storage full or blocked: the compendium still works, it just starts fresh next time.
    }
  }, [rememberAs, category, filters]);

  let body;
  if (category === "Rules") {
    const filter = (
      <Suspense fallback={<div className="h-10 animate-pulse rounded-lg border border-slate-200 bg-surface" />}>
        <RuleFilter onApply={(r) => setFilters((f) => ({ ...f, rules: r }))} initialFilters={filters.rules ?? null} />
      </Suspense>
    );
    const results = (
      <Suspense fallback={<div className="flex min-h-[180px] items-center justify-center"><Spinner className="h-5 w-5" /></div>}>
        <RuleLoader filters={filters.rules ?? null} />
      </Suspense>
    );
    body =
      layout === "page" ? (
        <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-slate-200 bg-slate-50 p-4 shadow-sm">
            <p className="mb-3 text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-slate-500">Filters</p>
            {filter}
          </aside>
          <main className="rounded-2xl border border-slate-200 bg-surface p-4 shadow-sm">
            <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-slate-500">Content</p>
            <h3 className="mb-4 mt-1 text-lg font-semibold text-slate-900">Rules</h3>
            {results}
          </main>
        </div>
      ) : (
        <div className="space-y-3">
          {filter}
          {results}
        </div>
      );
  } else {
    const kind = KIND_OF[category];
    body = (
      <ContentSearch
        key={kind}
        kind={kind}
        layout={layout}
        sourceIds={sourceIds}
        filters={filters[kind] ?? null}
        onFiltersChange={(next) => setFilters((f) => ({ ...f, [kind]: next }))}
      />
    );
  }

  return (
    <div className={layout === "page" ? "space-y-4" : "space-y-3"}>
      <CategorySelector value={category} onChange={setCategory} />
      {body}
    </div>
  );
}
