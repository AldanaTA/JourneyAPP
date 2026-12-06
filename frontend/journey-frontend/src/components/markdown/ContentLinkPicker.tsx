import { useState } from "react";
import { cn } from "@/lib/utils";
import type { RuleEntityType } from "@/models/Rules";
import { Modal, PrimaryButton, SecondaryButton } from "@/sections/characters/editor/ui";
import { CategorySelector } from "@/sections/compendium/components/CategorySelector";
import type { CompendiumCategory } from "@/sections/compendium/components/CategorySelector";
import { ContentSearch } from "@/sections/compendium/search/ContentSearch";
import { SEARCH_KINDS } from "@/sections/compendium/search/searchKinds";
import type { SearchKind } from "@/sections/compendium/search/searchKinds";

/** A content link to put in the text: [name](type:id). */
export interface ContentLink {
  type: RuleEntityType;
  id: string;
  name: string;
}

const KIND_OF: Partial<Record<CompendiumCategory, SearchKind>> = {
  Races: "races",
  Powers: "powers",
  Traits: "traits",
  Jobs: "jobs",
  Items: "items",
  Creatures: "creatures",
};
const CATEGORIES: CompendiumCategory[] = ["Races", "Powers", "Traits", "Jobs", "Items", "Creatures"];

/**
 * Pick content to link in a note or a rules chapter, with the compendium's own tabs, search, filters, and cards:
 * tick as many as you need, across types, and tap a card for its full details. {@code sourceIds} limits the
 * search (a campaign's books); empty searches everything the writer can read.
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
  const [category, setCategory] = useState<CompendiumCategory>("Creatures");
  const [selected, setSelected] = useState<ContentLink[]>([]);
  const [asCards, setAsCards] = useState(defaultAsCards);
  const kind = KIND_OF[category] ?? "creatures";
  const config = SEARCH_KINDS[kind] as unknown as { linkType: RuleEntityType; nameOf: (e: { id: string }) => string };
  const key = (type: string, id: string) => `${type}:${id}`;
  const chosen = new Set(selected.map((l) => key(l.type, l.id)));

  return (
    <Modal
      title="Link content"
      subtitle="Tick everything you want to link; switch tabs to mix creatures, traits, items, and more."
      onClose={onClose}
      wide
      tall
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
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
          <span className="flex gap-2">
            <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
            <PrimaryButton
              disabled={selected.length === 0}
              onClick={() => {
                onPick(selected, asCards);
                onClose();
              }}
            >
              {selected.length > 1 ? `Link ${selected.length}` : "Link"}
            </PrimaryButton>
          </span>
        </div>
      }
    >
      <div className="space-y-3">
        <CategorySelector value={category} onChange={setCategory} only={CATEGORIES} />
        <ContentSearch
          key={kind}
          kind={kind}
          sourceIds={sourceIds}
          listClassName="max-h-[55vh]"
          selection={{
            isSelected: (e) => chosen.has(key(config.linkType, e.id)),
            toggle: (e) => {
              const k = key(config.linkType, e.id);
              setSelected((list) =>
                list.some((l) => key(l.type, l.id) === k)
                  ? list.filter((l) => key(l.type, l.id) !== k)
                  : [...list, { type: config.linkType, id: e.id, name: config.nameOf(e) }],
              );
            },
          }}
        />
      </div>
    </Modal>
  );
}
