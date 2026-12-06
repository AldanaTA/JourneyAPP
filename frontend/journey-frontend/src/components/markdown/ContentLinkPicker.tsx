import { lazy, Suspense, useEffect, useState } from "react";
import { filterContent } from "@/apis/campaignApi";
import { getCreatureTypes } from "@/apis/creatureApi";
import { cn } from "@/lib/utils";
import type { RuleEntityType } from "@/models/Rules";
import { FilterSelect, PickerModal } from "@/sections/characters/editor/pickers/PickerModal";
import { KINDS } from "@/sections/campaigns/prep/contentKinds";
import type { ContentTabKind } from "@/sections/campaigns/prep/contentKinds";
import type { RuleEntitySelection } from "@/sections/game-library/rules/ruleLinks";

/** A content link to put in the text: [name](type:id). */
export interface ContentLink {
  type: RuleEntityType;
  id: string;
  name: string;
}

const RuleEntityDetails = lazy(() => import("@/sections/game-library/rules/RuleEntityCard").then((m) => ({ default: m.RuleEntityDetails })));

const LINK_TYPE: Record<ContentTabKind, RuleEntityType> = {
  creatures: "creature",
  traits: "trait",
  powers: "power",
  items: "item",
  races: "race",
  jobs: "job",
};
const ORDER: ContentTabKind[] = ["creatures", "traits", "powers", "items", "races", "jobs"];

interface Entry {
  kind: ContentTabKind;
  entity: { id: string };
}

/**
 * Search the compendium and pick content to link in a note or a rules chapter: any number of creatures,
 * traits, powers, items, races, and jobs, switching type as you go. {@code sourceIds} limits the search (a
 * campaign's books); empty searches everything the writer can read.
 */
export default function ContentLinkPicker({
  sourceIds,
  defaultAsCards,
  onPick,
  onClose,
}: {
  sourceIds: string[];
  /** Whether links go in as cards (on their own line) or inline, to start with. */
  defaultAsCards: boolean;
  onPick: (links: ContentLink[], asCards: boolean) => void;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<ContentTabKind>("creatures");
  const [filter, setFilter] = useState("");
  const [creatureType, setCreatureType] = useState("");
  const [creatureTypes, setCreatureTypes] = useState<string[]>([]);
  const [asCards, setAsCards] = useState(defaultAsCards);
  const config = KINDS[kind];

  useEffect(() => {
    getCreatureTypes()
      .then((types) => setCreatureTypes([...new Set(types.map((t) => t.name))].sort((a, b) => a.localeCompare(b))))
      .catch(() => setCreatureTypes([]));
  }, []);

  return (
    <PickerModal<Entry>
      title="Link content"
      subtitle="Pick as many as you need; switch the type to mix creatures, traits, items, and more."
      searchPlaceholder={`Search ${config.label.toLowerCase()}`}
      multiple
      filters={
        <div className="w-full space-y-2">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Content type">
            {ORDER.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => {
                  setKind(k);
                  setFilter("");
                }}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition",
                  kind === k ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-surface text-slate-600 hover:border-slate-300",
                )}
              >
                {KINDS[k].label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {kind === "creatures" && creatureTypes.length > 0 && (
              <FilterSelect label="Any creature type" options={creatureTypes.map((t) => ({ value: t, label: t }))} value={creatureType} onChange={setCreatureType} />
            )}
            <FilterSelect label={config.filterLabel} options={config.filterOptions} value={filter} onChange={setFilter} />
          </div>
        </div>
      }
      filterKey={`${kind}|${filter}|${creatureType}|${sourceIds.join(",")}`}
      load={async (page, size, search) => {
        const body = {
          ...config.body(search, filter, ""),
          ...(kind === "creatures" && creatureType ? { creatureTypes: [creatureType] } : {}),
          sourceIds,
          page,
          size,
        };
        const result = await filterContent<{ id: string }>(kind, body);
        return { content: result.content.map((entity) => ({ kind, entity })), totalPages: result.totalPages };
      }}
      getId={(e) => `${e.kind}:${e.entity.id}`}
      renderRow={(e) => (
        <>
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-semibold text-slate-900">{KINDS[e.kind].nameOf(e.entity as never)}</span>
            <span className="shrink-0 text-xs text-slate-500">{KINDS[e.kind].singular}</span>
          </span>
          <span className="block text-xs text-slate-500">{KINDS[e.kind].summary(e.entity as never)}</span>
        </>
      )}
      renderFullDetails={(e, close) => (
        <Suspense fallback={null}>
          <RuleEntityDetails
            selection={{ type: LINK_TYPE[e.kind], id: e.entity.id, entity: e.entity } as RuleEntitySelection}
            onClose={close}
          />
        </Suspense>
      )}
      footerNote={(selected) => (
        <span className="flex flex-wrap items-center gap-2">
          <span>{selected.length ? `${selected.length} selected ·` : ""} Insert as</span>
          <span className="flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label="Insert as">
            {[
              { value: true, label: "Cards" },
              { value: false, label: "Inline links" },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                aria-pressed={asCards === o.value}
                onClick={() => setAsCards(o.value)}
                className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", asCards === o.value ? "bg-violet-100 text-violet-800" : "text-slate-500")}
              >
                {o.label}
              </button>
            ))}
          </span>
        </span>
      )}
      confirmLabel={(selected) => (selected.length > 1 ? `Link ${selected.length}` : "Link")}
      onConfirm={(selected) => {
        if (selected.length) {
          onPick(
            selected.map((e) => ({ type: LINK_TYPE[e.kind], id: e.entity.id, name: KINDS[e.kind].nameOf(e.entity as never) })),
            asCards,
          );
        }
        onClose();
      }}
      onClose={onClose}
    />
  );
}
