import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { getCreatureTypes } from "@/apis/creatureApi";
import { getItemReferenceData } from "@/apis/itemApi";
import type { AbilityTiming, AugmentKind, Creature, CreatureTypeInfo } from "@/models/Creature";
import type { ItemReferenceData } from "@/models/Item";
import type { Power } from "@/models/Power";
import type { RaceSize } from "@/models/Race";
import type { Trait } from "@/models/Trait";
import { SIZES, SIZE_NAMES } from "../prep/contentKinds";
import type { FormProps } from "./FormKit";
import { Area, ContentFormModal, Num, Row, Select, Text } from "./FormKit";
import { AddButton, EntityPicker, EntryDialog, EntryList, SectionTabs } from "./FormSections";
import type { EntryRow } from "./FormSections";
import { orNull } from "./orNull";
import { useLinkableSourceIds } from "./useLinkableSourceIds";

/** What an ability links: a game power or trait, shown with its full rules text. */
interface AbilityLink {
  kind: "power" | "trait";
  id: string;
  name: string;
}

interface Ability {
  timing: AbilityTiming;
  name: string;
  effect: string;
  link: AbilityLink | null;
  lvl: number | null;
  uses: number | null;
  mp: number | null;
  ep: number | null;
  tp: number | null;
}

interface Attack {
  name: string;
  skill: string;
  rangeFt: number | null;
  dice: string;
  bonus: string;
  damageType: string;
  mag: number | null;
}

type Section = "basics" | "stats" | "skills" | "defenses" | "abilities" | "attacks";

const TIMINGS: { value: AbilityTiming; label: string }[] = [
  { value: "PASSIVE", label: "Passive" },
  { value: "TRIGGERED", label: "Triggered" },
  { value: "DECLARED", label: "Declared" },
];
const TIMING_LABEL = Object.fromEntries(TIMINGS.map((t) => [t.value, t.label])) as Record<AbilityTiming, string>;

/** Why an ability cannot be saved yet, or null. A linked one may leave its name and effect blank. */
function abilityProblem(a: Ability): string | null {
  if (a.link) return null;
  if (!a.name.trim()) return "Needs a name";
  if (!a.effect.trim()) return "Needs an effect (or link a power or trait)";
  return null;
}

function attackProblem(a: Attack): string | null {
  if (!a.name.trim()) return "Needs a name";
  if (!a.skill.trim()) return "Needs a skill";
  if (!/^\d+d\d+$/i.test(a.dice.trim())) return "Damage dice must look like 2d6";
  if (!a.damageType) return "Needs a damage type";
  return null;
}

function abilityRow(a: Ability): EntryRow {
  const costs = [a.mp ? `${a.mp} MP` : null, a.ep ? `${a.ep} EP` : null, a.tp ? `${a.tp} TP` : null, a.uses ? `${a.uses} uses` : null];
  const link = a.link ? `${a.link.kind === "power" ? "Power" : "Trait"}: ${a.link.name}${a.lvl ? ` LVL ${a.lvl}` : ""}` : null;
  return {
    title: a.name.trim() || a.link?.name || "",
    meta: [TIMING_LABEL[a.timing], link, ...costs].filter(Boolean).join(" · "),
    linked: a.link !== null,
    problem: abilityProblem(a) ?? undefined,
  };
}

function attackRow(a: Attack): EntryRow {
  const damage = `${a.dice}${a.bonus.trim() ? ` + ${a.bonus.trim()}` : ""}${a.damageType ? ` ${a.damageType}` : ""}`;
  return {
    title: a.name,
    meta: [a.skill, damage, a.rangeFt ? `${a.rangeFt} ft` : null].filter(Boolean).join(" · "),
    problem: attackProblem(a) ?? undefined,
  };
}

/**
 * Create or edit a creature of the source (a campaign's are only shown to its storytellers). The form is split into
 * tabs; abilities and attacks are listed as short rows and edited one at a time. An ability can link a power or trait
 * (official or the source's own), whose full text then shows with the creature and stays up to date.
 */
export default function CreatureForm({ sourceId, initial, onDone, onClose, onCopyFrom }: FormProps<Creature>) {
  const linkSourceIds = useLinkableSourceIds(sourceId);
  const [section, setSection] = useState<Section>("basics");
  const [types, setTypes] = useState<CreatureTypeInfo[]>([]);
  const [reference, setReference] = useState<ItemReferenceData | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState(initial?.creatureType ?? "");
  const [threat, setThreat] = useState<number | null>(initial?.threatLvl ?? 1);
  const [minSize, setMinSize] = useState<RaceSize | "">(initial?.minSize ?? "M");
  const [maxSize, setMaxSize] = useState<RaceSize | "">(initial?.maxSize ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [languages, setLanguages] = useState(initial?.languages ?? "");
  const [lore, setLore] = useState(initial?.lore ?? "");
  const [hp, setHp] = useState<number | null>(initial?.hp ?? 10);
  const [wp, setWp] = useState<number | null>(initial?.wp ?? null);
  const [mp, setMp] = useState<number | null>(initial?.mp ?? 0);
  const [ep, setEp] = useState<number | null>(initial?.ep ?? 0);
  const [prio, setPrio] = useState<number | null>(initial?.prio ?? 0);
  const [movement, setMovement] = useState<number | null>(initial?.movement ?? 30);
  const [pd, setPd] = useState<number | null>(initial?.pd ?? 0);
  const [md, setMd] = useState<number | null>(initial?.md ?? 0);
  const [skills, setSkills] = useState(initial?.skills.map((s) => ({ skill: s.skill, rating: s.rating as number | null })) ?? []);
  const [augments, setAugments] = useState<{ kind: AugmentKind; target: string }[]>(
    initial?.augments.map((a) => ({ kind: a.kind, target: a.target })) ?? [],
  );
  const [abilities, setAbilities] = useState<Ability[]>(
    initial?.abilities.map((a) => ({
      timing: a.timing,
      name: a.name,
      effect: a.effect,
      // Keep the links when the creature is saved again.
      link: a.power ? { kind: "power", id: a.power.id, name: a.power.name } : a.trait ? { kind: "trait", id: a.trait.id, name: a.trait.traitName } : null,
      lvl: a.lvl,
      uses: a.uses,
      mp: a.mpCost,
      ep: a.epCost,
      tp: a.tpCost,
    })) ?? [],
  );
  const [attacks, setAttacks] = useState<Attack[]>(
    initial?.attacks.map((a) => ({
      name: a.name, skill: a.skill, rangeFt: a.rangeFt, dice: a.damageDice, bonus: a.damageBonus ?? "", damageType: a.damageType.name, mag: a.mag,
    })) ?? [],
  );
  const [openAbility, setOpenAbility] = useState<number | null>(null);
  const [openAttack, setOpenAttack] = useState<number | null>(null);
  // Choosing a power or trait: for a new ability, or to change the link of an open one.
  const [picking, setPicking] = useState<{ kind: "power" | "trait"; index: number | null } | null>(null);

  useEffect(() => {
    getCreatureTypes(sourceId)
      .then((list) => {
        setTypes(list);
        // A copy from another source may name a type this source does not have.
        setType((current) => (list.some((t) => t.name === current) ? current : list[0]?.name || ""));
      })
      .catch(() => undefined);
    getItemReferenceData().then(setReference).catch(() => undefined);
  }, [sourceId]);

  const edit = <T,>(list: T[], set: (v: T[]) => void, index: number, patch: Partial<T>) =>
    set(list.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const damageTypes = (reference?.damageTypes ?? []).map((d) => ({ value: d.name, label: d.name }));

  const linkPicked = (entity: Power | Trait) => {
    if (!picking) return;
    const link: AbilityLink =
      picking.kind === "power" ? { kind: "power", id: entity.id, name: (entity as Power).name } : { kind: "trait", id: entity.id, name: (entity as Trait).traitName };
    if (picking.index === null) {
      setAbilities([
        ...abilities,
        { timing: picking.kind === "power" ? "DECLARED" : "PASSIVE", name: "", effect: "", link, lvl: null, uses: null, mp: null, ep: null, tp: null },
      ]);
      setOpenAbility(abilities.length);
    } else {
      edit(abilities, setAbilities, picking.index, { link });
    }
    setPicking(null);
  };

  const ability = openAbility !== null ? abilities[openAbility] : null;
  const attack = openAttack !== null ? attacks[openAttack] : null;

  return (
    <ContentFormModal
      kind="creatures"
      singular="creature"
      sourceId={sourceId}
      editingId={initial?.id ?? null}
      name={name}
      onDone={onDone}
      onClose={onClose}
      onCopyFrom={onCopyFrom as never}
      tall
      build={() => {
        if (!name.trim() || !type || !minSize || hp === null) {
          setSection(!name.trim() || !type || !minSize ? "basics" : "stats");
          return "A creature needs a name, a type, a size, and HP";
        }
        const badAbility = abilities.findIndex((a) => abilityProblem(a));
        if (badAbility >= 0) {
          setSection("abilities");
          return `Ability ${badAbility + 1}: ${abilityProblem(abilities[badAbility])}`;
        }
        const badAttack = attacks.findIndex((a) => attackProblem(a));
        if (badAttack >= 0) {
          setSection("attacks");
          return `Attack ${badAttack + 1}: ${attackProblem(attacks[badAttack])}`;
        }
        return {
          name: name.trim(), creature_type: type, threat_lvl: threat ?? 1, min_size: minSize, max_size: maxSize || null,
          description: orNull(description), languages: orNull(languages), lore: orNull(lore),
          hp, wp, mp, ep, prio, movement, pd, md,
          skills: skills.filter((s) => s.skill.trim()).map((s) => ({ skill: s.skill.trim(), rating: s.rating ?? 0 })),
          augments: augments.filter((a) => a.target.trim()).map((a) => ({ kind: a.kind, target: a.target.trim() })),
          abilities: abilities.map((a) => ({
            timing: a.timing, name: a.name.trim(), effect: a.effect.trim(),
            power_id: a.link?.kind === "power" ? a.link.id : null, trait_id: a.link?.kind === "trait" ? a.link.id : null,
            lvl: a.link ? a.lvl : null, uses: a.uses, mp_cost: a.mp, ep_cost: a.ep, tp_cost: a.tp,
          })),
          attacks: attacks.map((a) => ({
            name: a.name.trim(), skill: a.skill.trim(), range_ft: a.rangeFt, damage_dice: a.dice.trim(), damage_bonus: orNull(a.bonus),
            damage_type: a.damageType, mag: a.mag, properties: [],
          })),
        };
      }}
    >
      <SectionTabs<Section>
        value={section}
        onChange={setSection}
        sections={[
          { id: "basics", label: "Basics" },
          { id: "stats", label: "Stats" },
          { id: "skills", label: "Skills", count: skills.length },
          { id: "defenses", label: "Defenses", count: augments.length },
          { id: "abilities", label: "Abilities", count: abilities.length },
          { id: "attacks", label: "Attacks", count: attacks.length },
        ]}
      />

      {section === "basics" && (
        <>
          <Text label="Name" value={name} onChange={setName} />
          <Row>
            <Select label="Type" value={type} options={types.map((t) => ({ value: t.name, label: t.name }))} onChange={setType} />
            <Num label="Threat LVL" value={threat} onChange={setThreat} min={1} />
            <Select label="Size" value={minSize} options={SIZES.map((s) => ({ value: s, label: SIZE_NAMES[s] }))} onChange={setMinSize} />
            <Select label="Up to size" value={maxSize} allowEmpty="—" options={SIZES.map((s) => ({ value: s, label: SIZE_NAMES[s] }))} onChange={setMaxSize} />
          </Row>
          <Area label="Description" value={description} onChange={setDescription} rows={3} />
          <Text label="Languages" value={languages} onChange={setLanguages} />
          <Area label="Lore" value={lore} onChange={setLore} rows={3} />
        </>
      )}

      {section === "stats" && (
        <>
          <Row>
            <Num label="HP" value={hp} onChange={setHp} />
            <Num label="WP" value={wp} onChange={setWp} />
            <Num label="MP" value={mp} onChange={setMp} />
            <Num label="EP" value={ep} onChange={setEp} />
          </Row>
          <Row>
            <Num label="Priority" value={prio} onChange={setPrio} min={-100} />
            <Num label="Movement (ft)" value={movement} onChange={setMovement} />
            <Num label="PD" value={pd} onChange={setPd} min={-100} />
            <Num label="MD" value={md} onChange={setMd} min={-100} />
          </Row>
        </>
      )}

      {section === "skills" && (
        <div className="space-y-2">
          <AddButton onClick={() => setSkills([...skills, { skill: "", rating: 50 }])}>Add skill</AddButton>
          {skills.length === 0 && <p className="text-sm text-slate-500">No skills listed.</p>}
          {skills.map((s, i) => (
            <div key={i} className="flex gap-2">
              <div className="flex-1">
                <Text label="Skill" value={s.skill} onChange={(v) => edit(skills, setSkills, i, { skill: v })} />
              </div>
              <div className="w-24">
                <Num label="Rating" value={s.rating} onChange={(v) => edit(skills, setSkills, i, { rating: v })} />
              </div>
              <RemoveButton onClick={() => setSkills(skills.filter((_, j) => j !== i))} />
            </div>
          ))}
        </div>
      )}

      {section === "defenses" && (
        <div className="space-y-2">
          <p className="text-sm text-slate-500">Damage types and conditions the creature is weak, resistant, or immune to.</p>
          <AddButton onClick={() => setAugments([...augments, { kind: "RESISTANT", target: "" }])}>Add</AddButton>
          {augments.map((a, i) => (
            <div key={i} className="flex gap-2">
              <div className="w-32">
                <Select
                  label="Kind"
                  value={a.kind}
                  options={[{ value: "WEAK", label: "Weak" }, { value: "RESISTANT", label: "Resistant" }, { value: "IMMUNE", label: "Immune" }]}
                  onChange={(v) => v && edit(augments, setAugments, i, { kind: v as AugmentKind })}
                />
              </div>
              <div className="flex-1">
                <Text label="To (damage type or condition)" value={a.target} onChange={(v) => edit(augments, setAugments, i, { target: v })} />
              </div>
              <RemoveButton onClick={() => setAugments(augments.filter((_, j) => j !== i))} />
            </div>
          ))}
        </div>
      )}

      {section === "abilities" && (
        <EntryList
          rows={abilities.map(abilityRow)}
          onOpen={setOpenAbility}
          empty="No abilities yet. Write one, or link a power or trait to use its full rules text."
          actions={
            <>
              <AddButton
                onClick={() => {
                  setAbilities([...abilities, { timing: "DECLARED", name: "", effect: "", link: null, lvl: null, uses: null, mp: null, ep: null, tp: null }]);
                  setOpenAbility(abilities.length);
                }}
              >
                New ability
              </AddButton>
              <AddButton icon="link" onClick={() => setPicking({ kind: "power", index: null })}>Link a power</AddButton>
              <AddButton icon="link" onClick={() => setPicking({ kind: "trait", index: null })}>Link a trait</AddButton>
            </>
          }
        />
      )}

      {section === "attacks" && (
        <EntryList
          rows={attacks.map(attackRow)}
          onOpen={setOpenAttack}
          empty="No attacks yet."
          actions={
            <AddButton
              onClick={() => {
                setAttacks([...attacks, { name: "", skill: "", rangeFt: null, dice: "1d6", bonus: "", damageType: damageTypes[0]?.value ?? "", mag: null }]);
                setOpenAttack(attacks.length);
              }}
            >
              New attack
            </AddButton>
          }
        />
      )}

      {ability && openAbility !== null && (
        <EntryDialog
          title={ability.name.trim() || ability.link?.name || "New ability"}
          onClose={() => setOpenAbility(null)}
          onRemove={() => {
            setAbilities(abilities.filter((_, j) => j !== openAbility));
            setOpenAbility(null);
          }}
        >
          {ability.link ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2">
              <span className="min-w-0 text-sm text-slate-700">
                Linked {ability.link.kind}: <span className="font-semibold text-slate-900">{ability.link.name}</span>
                <span className="block text-xs text-slate-500">Its full rules text shows with the creature and follows any change to it.</span>
              </span>
              <span className="flex gap-1">
                <button type="button" onClick={() => setPicking({ kind: ability.link!.kind, index: openAbility })} className="rounded-lg px-2 py-1 text-sm font-semibold text-violet-700 hover:bg-violet-100">
                  Change
                </button>
                <button type="button" onClick={() => edit(abilities, setAbilities, openAbility, { link: null, lvl: null })} className="rounded-lg px-2 py-1 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                  Unlink
                </button>
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <AddButton icon="link" onClick={() => setPicking({ kind: "power", index: openAbility })}>Link a power</AddButton>
              <AddButton icon="link" onClick={() => setPicking({ kind: "trait", index: openAbility })}>Link a trait</AddButton>
            </div>
          )}
          <Row>
            <Select label="Timing" value={ability.timing} options={TIMINGS} onChange={(v) => v && edit(abilities, setAbilities, openAbility, { timing: v })} />
            {ability.link && <Num label="LVL" value={ability.lvl} onChange={(v) => edit(abilities, setAbilities, openAbility, { lvl: v })} min={1} />}
          </Row>
          <Text
            label={ability.link ? "Name (optional)" : "Name"}
            value={ability.name}
            placeholder={ability.link?.name}
            onChange={(v) => edit(abilities, setAbilities, openAbility, { name: v })}
          />
          <Area
            label={ability.link ? `Note (optional; the ${ability.link.kind}'s text is shown)` : "Effect"}
            value={ability.effect}
            onChange={(v) => edit(abilities, setAbilities, openAbility, { effect: v })}
            rows={ability.link ? 2 : 4}
          />
          <Row>
            <Num label="Uses" value={ability.uses} onChange={(v) => edit(abilities, setAbilities, openAbility, { uses: v })} />
            <Num label="MP" value={ability.mp} onChange={(v) => edit(abilities, setAbilities, openAbility, { mp: v })} />
            <Num label="EP" value={ability.ep} onChange={(v) => edit(abilities, setAbilities, openAbility, { ep: v })} />
            <Num label="TP" value={ability.tp} onChange={(v) => edit(abilities, setAbilities, openAbility, { tp: v })} />
          </Row>
        </EntryDialog>
      )}

      {attack && openAttack !== null && (
        <EntryDialog
          title={attack.name.trim() || "New attack"}
          onClose={() => setOpenAttack(null)}
          onRemove={() => {
            setAttacks(attacks.filter((_, j) => j !== openAttack));
            setOpenAttack(null);
          }}
        >
          <Row>
            <Text label="Name" value={attack.name} onChange={(v) => edit(attacks, setAttacks, openAttack, { name: v })} />
            <Text label="Skill" value={attack.skill} onChange={(v) => edit(attacks, setAttacks, openAttack, { skill: v })} />
          </Row>
          <Row>
            <Text label="Dice" value={attack.dice} onChange={(v) => edit(attacks, setAttacks, openAttack, { dice: v })} placeholder="2d6" />
            <Text label="Bonus" value={attack.bonus} onChange={(v) => edit(attacks, setAttacks, openAttack, { bonus: v })} placeholder="PD" />
            <Select label="Damage type" value={attack.damageType} allowEmpty="Choose…" options={damageTypes} onChange={(v) => edit(attacks, setAttacks, openAttack, { damageType: v })} />
            <Num label="Range (ft)" value={attack.rangeFt} onChange={(v) => edit(attacks, setAttacks, openAttack, { rangeFt: v })} />
          </Row>
        </EntryDialog>
      )}

      {picking && linkSourceIds && (
        <EntityPicker
          kind={picking.kind === "power" ? "powers" : "traits"}
          title={picking.kind === "power" ? "Link a power" : "Link a trait"}
          hint="Official ones or this source's own."
          sourceIds={linkSourceIds}
          onPick={(entity) => linkPicked(entity as Power | Trait)}
          onClose={() => setPicking(null)}
        />
      )}
    </ContentFormModal>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label="Remove" className="self-end rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-red-600">
      <X size={16} />
    </button>
  );
}
