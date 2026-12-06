import { lazy, Suspense } from "react";
import { filterCreatures } from "@/apis/creatureApi";
import type { Creature } from "@/models/Creature";
import { useSearchSourceIds } from "../referenceStore";
import { PickerModal } from "./PickerModal";

const CreatureDetailsModal = lazy(() =>
  import("@/sections/compendium/components/creatures/CreatureDetailsModal").then((m) => ({ default: m.CreatureDetailsModal })),
);

/** Pick a creature from the core rules and the character's sources (e.g. what a summon or a pet is). */
export default function CreaturePicker({ onPick, onClose }: { onPick: (creature: Creature) => void; onClose: () => void }) {
  const sourceIds = useSearchSourceIds();
  return (
    <PickerModal<Creature>
      title="Pick a creature"
      subtitle="Its stats are copied to the companion; you can change them afterwards."
      searchPlaceholder="Search creatures"
      filterKey={sourceIds.join(",")}
      load={(page, size, search) =>
        filterCreatures(
          {
            creatureTypes: [],
            minThreatLvl: null,
            maxThreatLvl: null,
            sizes: [],
            weakTo: [],
            resistantTo: [],
            immuneTo: [],
            page,
            size,
            name: search || null,
            sourceIds,
          },
          page,
          size,
        )
      }
      getId={(c) => c.id}
      renderFullDetails={(c, close) => (
        <Suspense fallback={null}>
          <CreatureDetailsModal creature={c} isOpen onClose={close} />
        </Suspense>
      )}
      renderRow={(c) => (
        <>
          <span className="flex items-baseline justify-between gap-2">
            <span className="font-semibold text-slate-900">{c.name}</span>
            <span className="shrink-0 text-xs text-slate-500">Threat {c.threatLvl}</span>
          </span>
          <span className="block text-xs text-slate-500">
            {c.creatureType} · HP {c.hp}
            {c.wp !== null ? ` · WP ${c.wp}` : ""} · MP {c.mp} · EP {c.ep}
          </span>
        </>
      )}
      confirmLabel={() => "Add companion"}
      onConfirm={([creature]) => {
        if (creature) onPick(creature);
        onClose();
      }}
      onClose={onClose}
    />
  );
}
