import { lazy, Suspense, useEffect, useState } from "react";
import { BookOpen, Minus, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { getCreature } from "@/apis/creatureApi";
import { cn } from "@/lib/utils";
import type { CompanionKind } from "@/models/Character";
import type { Creature } from "@/models/Creature";
import type { DraftCompanion } from "../draft";
import { draftCompanion } from "../draft";
import { useDraft, useReadOnly, useUpdate } from "../hooks";
import { usePlay } from "../playContext";
import { ConfirmDialog, EmptyNote, Fab, inputClass, Modal, Panel, PrimaryButton, SecondaryButton, Stepper, TextField } from "../ui";

const CreaturePicker = lazy(() => import("../pickers/CreaturePicker"));
const CreatureDetailsModal = lazy(() =>
  import("@/sections/compendium/components/creatures/CreatureDetailsModal").then((m) => ({ default: m.CreatureDetailsModal })),
);

const KINDS: { id: CompanionKind; label: string }[] = [
  { id: "SUMMON", label: "Summon" },
  { id: "PET", label: "Pet" },
  { id: "MOUNT", label: "Mount" },
  { id: "FAMILIAR", label: "Familiar" },
  { id: "COMPANION", label: "Companion" },
];
const kindLabel = (kind: CompanionKind) => KINDS.find((k) => k.id === kind)?.label ?? "Companion";

type Capacity = "Hp" | "Wp" | "Ep" | "Mp";
const CAPACITIES: { key: Capacity; label: string; bar: string }[] = [
  { key: "Hp", label: "HP", bar: "bg-emerald-500" },
  { key: "Wp", label: "WP", bar: "bg-indigo-500" },
  { key: "Ep", label: "EP", bar: "bg-amber-500" },
  { key: "Mp", label: "MP", bar: "bg-sky-500" },
];
const maxOf = (c: DraftCompanion, key: Capacity) => (key === "Hp" ? c.hp : key === "Wp" ? c.wp : key === "Ep" ? c.ep : c.mp);
const currentOf = (c: DraftCompanion, key: Capacity) =>
  key === "Hp" ? c.currentHp : key === "Wp" ? c.currentWp : key === "Ep" ? c.currentEp : c.currentMp;
function setCurrent(c: DraftCompanion, key: Capacity, value: number) {
  if (key === "Hp") c.currentHp = value;
  else if (key === "Wp") c.currentWp = value;
  else if (key === "Ep") c.currentEp = value;
  else c.currentMp = value;
}

type Dialog = { kind: "add" } | { kind: "custom" } | { kind: "creature" } | { kind: "edit"; key: string } | { kind: "stats"; creatureId: string } | null;

/**
 * Summons, pets, mounts, and familiars: each with its own stats (copied from a creature, or entered by hand) and its
 * current HP/WP/EP/MP, tracked during play. Dismissed ones stay on the sheet, set aside, until they are back.
 */
export default function CompanionsTab() {
  const d = useDraft();
  const readOnly = useReadOnly();
  const update = useUpdate();
  const [dialog, setDialog] = useState<Dialog>(null);
  const active = d.companions.filter((c) => c.active);
  const dismissed = d.companions.filter((c) => !c.active);

  const add = (companion: DraftCompanion) => update((x) => void x.companions.push(companion));
  const card = (c: DraftCompanion) => (
    <CompanionCard
      key={c.key}
      companion={c}
      onEdit={() => setDialog({ kind: "edit", key: c.key })}
      onStats={c.creatureId ? () => setDialog({ kind: "stats", creatureId: c.creatureId! }) : undefined}
    />
  );

  return (
    <div className="space-y-4">
      <Panel title="Companions" action={<span className="text-xs text-slate-500">Summons, pets, mounts, familiars</span>}>
        {active.length ? (
          <div className="space-y-3">{active.map(card)}</div>
        ) : (
          <EmptyNote>{readOnly ? "No companions." : "No companions yet. Add a summon, pet, mount, or familiar with the + button."}</EmptyNote>
        )}
      </Panel>
      {dismissed.length > 0 && (
        <Panel title={`Dismissed (${dismissed.length})`} collapsible defaultOpen={false}>
          <div className="space-y-3">{dismissed.map(card)}</div>
        </Panel>
      )}

      {!readOnly && <Fab label="Add a companion" onClick={() => setDialog({ kind: "add" })} className="bottom-24" />}

      {dialog?.kind === "add" && (
        <Modal title="Add a companion" onClose={() => setDialog(null)}>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setDialog({ kind: "creature" })}
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-left hover:border-violet-300 hover:bg-violet-50"
            >
              <span className="block font-semibold text-slate-900">From a creature</span>
              <span className="block text-sm text-slate-500">A summoned wolf, a horse… its stats come from the creature.</span>
            </button>
            <button
              type="button"
              onClick={() => setDialog({ kind: "custom" })}
              className="w-full rounded-xl border border-slate-200 px-4 py-3 text-left hover:border-violet-300 hover:bg-violet-50"
            >
              <span className="block font-semibold text-slate-900">Custom</span>
              <span className="block text-sm text-slate-500">Name it and enter its stats yourself.</span>
            </button>
          </div>
        </Modal>
      )}
      {dialog?.kind === "custom" && (
        <CustomCompanionModal
          onAdd={(name) => {
            const companion = draftCompanion(name);
            add(companion);
            setDialog({ kind: "edit", key: companion.key });
          }}
          onClose={() => setDialog(null)}
        />
      )}
      <Suspense fallback={null}>
        {dialog?.kind === "creature" && (
          <CreaturePicker onPick={(creature: Creature) => add(draftCompanion(creature.name, creature))} onClose={() => setDialog(null)} />
        )}
        {dialog?.kind === "stats" && <CreatureStats creatureId={dialog.creatureId} onClose={() => setDialog(null)} />}
      </Suspense>
      {dialog?.kind === "edit" && <CompanionModal companionKey={dialog.key} onClose={() => setDialog(null)} />}
    </div>
  );
}

function CompanionCard({ companion: c, onEdit, onStats }: { companion: DraftCompanion; onEdit: () => void; onStats?: () => void }) {
  const readOnly = useReadOnly();
  const update = useUpdate();
  const play = usePlay();
  const [amount, setAmount] = useState("");
  const n = Math.max(1, Number.parseInt(amount, 10) || 1);
  const change = (fn: (x: DraftCompanion) => void) =>
    update((draft) => {
      const target = draft.companions.find((row) => row.key === c.key);
      if (target) fn(target);
    });
  const adjust = (key: Capacity, sign: 1 | -1) => {
    const max = maxOf(c, key) ?? 0;
    const value = Math.min(max, Math.max(0, (currentOf(c, key) ?? 0) + sign * n));
    change((x) => setCurrent(x, key, value));
    play?.notify(`${c.name}: ${CAPACITIES.find((k) => k.key === key)?.label} ${value} / ${max}`);
    setAmount("");
  };
  const restore = () => {
    change((x) => {
      x.currentHp = x.hp;
      x.currentWp = x.wp;
      x.currentEp = x.ep;
      x.currentMp = x.mp;
    });
    play?.notify(`${c.name} is back to full`);
  };

  return (
    <article className={cn("rounded-xl border border-slate-200 bg-raised p-3", !c.active && "opacity-75")}>
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h4 className="truncate font-semibold text-slate-900">{c.name}</h4>
            <span className="rounded-md bg-violet-100 px-1.5 py-0.5 text-[0.6875rem] font-semibold text-violet-800">{kindLabel(c.kind)}</span>
          </div>
          {c.creatureName && (
            <button type="button" onClick={onStats} className="mt-0.5 flex items-center gap-1 text-xs text-violet-700 hover:underline">
              <BookOpen size={12} /> {c.creatureName}
            </button>
          )}
        </div>
        {!readOnly && (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => change((x) => void (x.active = !x.active))}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              {c.active ? "Dismiss" : "Bring back"}
            </button>
            <button type="button" onClick={onEdit} aria-label={`Edit ${c.name}`} title="Edit" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <Pencil size={15} />
            </button>
          </div>
        )}
      </header>

      <div className="mt-2 space-y-1.5">
        {CAPACITIES.filter(({ key }) => maxOf(c, key) !== null && (key === "Hp" || (maxOf(c, key) ?? 0) > 0)).map(({ key, label, bar }) => {
          const max = maxOf(c, key) ?? 0;
          const current = currentOf(c, key) ?? 0;
          const percent = max > 0 ? Math.max(0, Math.min(100, (current / max) * 100)) : 0;
          return (
            <div key={key} className="flex items-center gap-2">
              <span className="w-7 text-xs font-bold text-slate-700">{label}</span>
              {!readOnly && (
                <button type="button" onClick={() => adjust(key, -1)} disabled={current <= 0} aria-label={`Lower ${label} by ${n}`} className="rounded-md bg-red-50 p-1 text-red-700 hover:bg-red-100 disabled:opacity-40">
                  <Minus size={14} />
                </button>
              )}
              <div className="min-w-0 flex-1">
                <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                  <div className={cn("h-full rounded-full transition-all", key === "Hp" && percent <= 25 ? "bg-red-500" : bar)} style={{ width: `${percent}%` }} />
                </div>
              </div>
              {!readOnly && (
                <button type="button" onClick={() => adjust(key, 1)} disabled={current >= max} aria-label={`Raise ${label} by ${n}`} className="rounded-md bg-emerald-50 p-1 text-emerald-700 hover:bg-emerald-100 disabled:opacity-40">
                  <Plus size={14} />
                </button>
              )}
              <span className="w-14 text-right text-sm font-semibold tabular-nums text-slate-900">
                {current}
                <span className="text-xs font-medium text-slate-400">/{max}</span>
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
        {[
          ["Prio", c.prio],
          ["MVM", `${c.movement} ft`],
          ["PD", c.pd],
          ["MD", c.md],
        ].map(([label, value]) => (
          <span key={label} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">
            <span className="font-semibold text-slate-800">{label}</span> {value}
          </span>
        ))}
        {!readOnly && (
          <span className="ml-auto flex items-center gap-1.5">
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
              inputMode="numeric"
              placeholder="1"
              aria-label={`Amount for ${c.name}'s − and + buttons`}
              title="How much the − and + buttons change"
              className="w-12 rounded-md border border-slate-200 bg-surface px-1.5 py-0.5 text-center text-sm tabular-nums outline-none focus:border-violet-400"
            />
            <button type="button" onClick={restore} title="Back to full HP, WP, EP, and MP" className="flex items-center gap-1 rounded-md px-1.5 py-1 font-semibold text-slate-600 hover:bg-slate-100">
              <RotateCcw size={12} /> Full
            </button>
          </span>
        )}
      </div>
      {c.notes.trim() && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{c.notes}</p>}
    </article>
  );
}

function CustomCompanionModal({ onAdd, onClose }: { onAdd: (name: string) => void; onClose: () => void }) {
  const [name, setName] = useState("");
  const submit = () => name.trim() && onAdd(name.trim());
  return (
    <Modal
      title="A custom companion"
      onClose={onClose}
      footer={
        <>
          <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
          <PrimaryButton disabled={!name.trim()} onClick={submit}>Add</PrimaryButton>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <TextField label="Name" value={name} onChange={setName} placeholder="Biscuit the dog" />
        <p className="mt-2 text-xs text-slate-500">You set its stats next.</p>
      </form>
    </Modal>
  );
}

/** Everything about one companion: name, kind, stats, current values, notes; and removing it. */
function CompanionModal({ companionKey, onClose }: { companionKey: string; onClose: () => void }) {
  const d = useDraft();
  const update = useUpdate();
  const [confirm, setConfirm] = useState(false);
  const c = d.companions.find((row) => row.key === companionKey);
  if (!c) return null;
  const change = (fn: (x: DraftCompanion) => void) =>
    update((draft) => {
      const target = draft.companions.find((row) => row.key === companionKey);
      if (target) fn(target);
    });
  // A lower maximum also lowers the current value.
  const setMax = (key: Capacity, value: number) =>
    change((x) => {
      if (key === "Hp") x.hp = value;
      else if (key === "Ep") x.ep = value;
      else if (key === "Mp") x.mp = value;
      else x.wp = value;
      setCurrent(x, key, Math.min(currentOf(x, key) ?? value, value));
    });

  if (confirm) {
    return (
      <ConfirmDialog
        title={`Remove ${c.name}?`}
        message="The companion and its notes are removed from the sheet."
        confirmLabel="Remove"
        onConfirm={() => {
          update((draft) => void (draft.companions = draft.companions.filter((row) => row.key !== companionKey)));
          onClose();
        }}
        onClose={() => setConfirm(false)}
      />
    );
  }

  return (
    <Modal
      title={c.name || "Companion"}
      subtitle={c.creatureName ? `Stats copied from ${c.creatureName}` : "Custom companion"}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={() => setConfirm(true)} className="mr-auto flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50">
            <Trash2 size={15} /> Remove
          </button>
          <PrimaryButton onClick={onClose}>Done</PrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <TextField label="Name" value={c.name} onChange={(value) => change((x) => void (x.name = value))} />
        <div className="space-y-1">
          <label htmlFor="companion-kind" className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Kind</label>
          <select id="companion-kind" value={c.kind} onChange={(e) => change((x) => void (x.kind = e.target.value as CompanionKind))} className={inputClass}>
            {KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
          </select>
        </div>

        <section>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Maximums</h4>
          <div className="divide-y divide-slate-100">
            <Stepper label="HP" value={c.hp} min={0} onChange={(v) => setMax("Hp", v)} />
            <div className="flex items-center justify-between gap-3 py-2">
              <span className="text-sm font-medium text-slate-800">Has WP</span>
              <input
                type="checkbox"
                checked={c.wp !== null}
                onChange={(e) =>
                  change((x) => {
                    x.wp = e.target.checked ? (x.wp ?? 0) : null;
                    x.currentWp = e.target.checked ? (x.currentWp ?? x.wp) : null;
                  })
                }
                className="h-4 w-4 accent-violet-600"
              />
            </div>
            {c.wp !== null && <Stepper label="WP" value={c.wp} min={0} onChange={(v) => setMax("Wp", v)} />}
            <Stepper label="EP" value={c.ep} min={0} onChange={(v) => setMax("Ep", v)} />
            <Stepper label="MP" value={c.mp} min={0} onChange={(v) => setMax("Mp", v)} />
          </div>
        </section>

        <section>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current</h4>
          <div className="divide-y divide-slate-100">
            {CAPACITIES.filter(({ key }) => maxOf(c, key) !== null).map(({ key, label }) => (
              <Stepper key={key} label={label} value={currentOf(c, key) ?? 0} min={0} max={maxOf(c, key) ?? 0} onChange={(v) => change((x) => setCurrent(x, key, v))} />
            ))}
          </div>
        </section>

        <section>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Stats</h4>
          <div className="divide-y divide-slate-100">
            <Stepper label="Priority" value={c.prio} onChange={(v) => change((x) => void (x.prio = v))} />
            <Stepper label="Movement" hint="feet" value={c.movement} min={0} step={5} onChange={(v) => change((x) => void (x.movement = v))} />
            <Stepper label="PD" hint="Physical defense" value={c.pd} onChange={(v) => change((x) => void (x.pd = v))} />
            <Stepper label="MD" hint="Magic defense" value={c.md} onChange={(v) => change((x) => void (x.md = v))} />
          </div>
        </section>

        <TextField label="Notes" multiline rows={4} value={c.notes} onChange={(value) => change((x) => void (x.notes = value))} placeholder="Tricks it knows, what it eats, how long the summon lasts…" />
      </div>
    </Modal>
  );
}

/** The full stat block of the creature a companion came from (attacks, abilities, skills). */
function CreatureStats({ creatureId, onClose }: { creatureId: string; onClose: () => void }) {
  const [creature, setCreature] = useState<Creature | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    getCreature(creatureId).then(
      (loaded) => !cancelled && setCreature(loaded),
      (reason: unknown) => !cancelled && setError(reason instanceof Error ? reason.message : "Could not load the creature"),
    );
    return () => {
      cancelled = true;
    };
  }, [creatureId]);
  if (error) {
    return (
      <Modal title="Creature" onClose={onClose}>
        <p className="text-sm text-slate-600">{error}</p>
      </Modal>
    );
  }
  return creature ? <CreatureDetailsModal creature={creature} isOpen onClose={onClose} /> : null;
}
