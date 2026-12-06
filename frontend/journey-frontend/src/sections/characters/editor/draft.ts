/**
 * The character as the editor holds it. Every change is made here, in the browser; the server only sees it on
 * Save or autosave (one PUT with the whole character, see toSaveBody).
 */
import type { SaveCharacterBody } from "@/apis/characterApi";
import type {
  AttributeName,
  CharacterCapacitiesDto,
  CharacterCompanionDto,
  CharacterDto,
  CharacterInventoryDto,
  CharacterItemDto,
  CharacterNoteDto,
  CharacterPowerDto,
  CharacterStatus,
  CharacterTraitDto,
  CompanionKind,
  InventoryLocation,
  TraitSource,
} from "@/models/Character";
import { ATTRIBUTES } from "@/models/Character";
import type { Item } from "@/models/Item";
import type { Power } from "@/models/Power";
import type { RaceSize } from "@/models/Race";
import type { Trait } from "@/models/Trait";

// ----------------------------
// Traits and powers
// ----------------------------

/** The parts of a trait a player can change for their character. */
export interface TraitFields {
  traitName: string;
  purchaseCost: number | null;
  lvlUpCost: number | null;
  traitDesc: string | null;
  traitUses: number | null;
  mpCost: number | null;
  epCost: number | null;
  tpCost: number | null;
  traitEffect: string | null;
  lvlUpEffect: string | null;
}

/** Editor field -> API field name. */
export const TRAIT_FIELD_KEYS: Record<keyof TraitFields, string> = {
  traitName: "trait_name",
  purchaseCost: "purchase_cost",
  lvlUpCost: "lvl_up_cost",
  traitDesc: "trait_desc",
  traitUses: "trait_uses",
  mpCost: "mp_cost",
  epCost: "ep_cost",
  tpCost: "tp_cost",
  traitEffect: "trait_effect",
  lvlUpEffect: "lvl_up_effect",
};

export interface DraftTrait {
  traitId: string;
  source: TraitSource;
  raceId: string | null;
  lvl: number;
  expSpent: number;
  notes: string;
  /** Uses spent since the last rest. */
  usesSpent: number;
  /** The compendium trait. */
  base: TraitFields;
  /** Only the fields changed for this character. */
  edits: Partial<TraitFields>;
  /**
   * False when the trait came from the server with edits: the compendium value of an edited field is then not
   * known until the compendium trait is fetched (the edit dialog does that).
   */
  baseKnown: boolean;
}

export interface PowerFields {
  name: string;
  type: string | null;
  tpCost: number | null;
  hpCost: number | null;
  mpCost: number | null;
  epCost: number | null;
  materialComponents: string | null;
  verbal: boolean | null;
  sight: boolean | null;
  somatic: boolean | null;
  isDistinct: boolean | null;
  concentration: boolean | null;
  range: string | null;
  area: string | null;
  duration: string | null;
  effect: string | null;
  empowerEffect: string | null;
  lvlUpEffect: string | null;
}

export const POWER_FIELD_KEYS: Record<keyof PowerFields, string> = {
  name: "name",
  type: "type",
  tpCost: "tp_cost",
  hpCost: "hp_cost",
  mpCost: "mp_cost",
  epCost: "ep_cost",
  materialComponents: "material_components",
  verbal: "verbal",
  sight: "sight",
  somatic: "somatic",
  isDistinct: "is_distinct",
  concentration: "concentration",
  range: "range",
  area: "area",
  duration: "duration",
  effect: "effect",
  empowerEffect: "empower_effect",
  lvlUpEffect: "lvl_up_effect",
};

export interface DraftPower {
  powerId: string;
  lvl: number;
  expSpent: number;
  notes: string;
  base: PowerFields;
  edits: Partial<PowerFields>;
  baseKnown: boolean;
}

// ----------------------------
// Races and job
// ----------------------------

export interface DraftRace {
  id: string;
  name: string;
  minSize: RaceSize;
  maxSize: RaceSize | null;
  movement: number | null;
  languages: string;
  /** The race's racial traits; null until fetched. */
  traits: Trait[] | null;
}

export interface DraftJob {
  id: string;
  name: string;
  /** The traits the job offers for job points; null until fetched. */
  traits: Trait[] | null;
}

// ----------------------------
// Inventory
// ----------------------------

export interface DraftSlot {
  /** The slot's id on the server, or a new key made by the editor. */
  key: string;
  label: string;
  groupName: string | null;
  notes: string;
  sortOrder: number;
}

export interface DraftItem {
  key: string;
  itemId: string | null;
  customName: string | null;
  compendiumName: string | null;
  itemType: string | null;
  location: InventoryLocation;
  slotKey: string | null;
  quantity: number;
  /** The compendium item's stack limit (before the character's multiplier). */
  baseStackLimit: number | null;
  /** This stack's own limit, when set. */
  stackLimitOverride: number | null;
  attuned: boolean;
  requiresAttunement: boolean;
  chargesRemaining: number | null;
  maxCharges: number | null;
  notes: string;
  sortOrder: number;
}

export interface DraftInventory {
  platinum: number;
  gold: number;
  silver: number;
  bronze: number;
  attunementLimit: number;
  stackLimitMultiplier: number;
  notes: string;
  slots: DraftSlot[];
  attunementSlots: DraftSlot[];
  items: DraftItem[];
}

// ----------------------------
// Companions and notes
// ----------------------------

/** A summon, pet, mount, or familiar. Its stats are its own (copied from {@link creatureId}'s creature when picked). */
export interface DraftCompanion {
  /** The editor's key for it; stays the same across saves. */
  key: string;
  /** Its id on the server; null until it is first saved. */
  id: string | null;
  creatureId: string | null;
  creatureName: string | null;
  name: string;
  kind: CompanionKind;
  active: boolean;
  hp: number;
  wp: number | null;
  mp: number;
  ep: number;
  prio: number;
  movement: number;
  pd: number;
  md: number;
  currentHp: number;
  currentWp: number | null;
  currentMp: number;
  currentEp: number;
  notes: string;
  sortOrder: number;
}

/** One of the player's notes: a title and a markdown body. */
export interface DraftNote {
  /** The editor's key for it; stays the same across saves. */
  key: string;
  /** Its id on the server; null until it is first saved. */
  id: string | null;
  title: string;
  body: string;
  pinned: boolean;
  sortOrder: number;
  /** When it was last saved with a change (null until its first save). */
  updatedAt: string | null;
}

/** A custom companion, or one with a creature's stats (current values start full). */
export function draftCompanion(
  name: string,
  creature?: { id: string; name: string; hp: number; wp: number | null; mp: number; ep: number; prio: number; movement: number; pd: number; md: number },
): DraftCompanion {
  return {
    key: newKey(),
    id: null,
    creatureId: creature?.id ?? null,
    creatureName: creature?.name ?? null,
    name,
    kind: creature ? "SUMMON" : "PET",
    active: true,
    hp: creature?.hp ?? 10,
    wp: creature?.wp ?? null,
    mp: creature?.mp ?? 0,
    ep: creature?.ep ?? 0,
    prio: creature?.prio ?? 0,
    movement: creature?.movement ?? 30,
    pd: creature?.pd ?? 0,
    md: creature?.md ?? 0,
    currentHp: creature?.hp ?? 10,
    currentWp: creature?.wp ?? null,
    currentMp: creature?.mp ?? 0,
    currentEp: creature?.ep ?? 0,
    notes: "",
    sortOrder: 0,
  };
}

export function draftNote(title = ""): DraftNote {
  return { key: newKey(), id: null, title, body: "", pinned: false, sortOrder: 0, updatedAt: null };
}

function companionFrom(dto: CharacterCompanionDto): DraftCompanion {
  return {
    key: dto.id,
    id: dto.id,
    creatureId: dto.creature?.id ?? null,
    creatureName: dto.creature?.name ?? null,
    name: dto.name,
    kind: dto.kind,
    active: dto.active,
    hp: dto.hp,
    wp: dto.wp,
    mp: dto.mp,
    ep: dto.ep,
    prio: dto.prio,
    movement: dto.movement,
    pd: dto.pd,
    md: dto.md,
    currentHp: dto.currentHp,
    currentWp: dto.currentWp,
    currentMp: dto.currentMp,
    currentEp: dto.currentEp,
    notes: dto.notes,
    sortOrder: dto.sortOrder,
  };
}

function noteFrom(dto: CharacterNoteDto): DraftNote {
  return { key: dto.id, id: dto.id, title: dto.title, body: dto.body, pinned: dto.pinned, sortOrder: dto.sortOrder, updatedAt: dto.updatedAt };
}

// ----------------------------
// The character
// ----------------------------

export interface DraftAttribute {
  expSpent: number;
  jobPointsSpent: number;
  bonus: number;
  modifier: number;
}

export interface DraftSkill {
  creationAdjustment: number;
  expSpent: number;
  jobPointsSpent: number;
  failures: number;
  permanentModifier: number;
  temporaryModifier: number;
}

export interface Draft {
  /** Null until the first save creates the character. */
  id: string | null;
  status: CharacterStatus;
  name: string;
  description: string;
  motive: string;
  ideals: string;
  strengths: string;
  flaws: string;
  history: string;
  importantCharacters: string;
  notes: string;
  learnedLanguages: string;
  sourceIds: string[];
  /** The campaign this character belongs to (its sheets are offered too); null outside campaigns. */
  campaignId: string | null;
  /** The player the character belongs to; null until the first save. */
  userId: string | null;
  sheetId: string | null;
  size: RaceSize | null;
  races: DraftRace[];
  languageRaceId: string | null;
  job: DraftJob | null;
  startingExp: number;
  /** EXP from awards (read-only here). */
  awardedExp: number;
  jobPoints: number;
  attributes: Record<AttributeName, DraftAttribute>;
  skills: Record<string, DraftSkill>;
  capacities: CharacterCapacitiesDto;
  traits: DraftTrait[];
  powers: DraftPower[];
  inventory: DraftInventory;
  companions: DraftCompanion[];
  /** The player's notes (the old single notes box, {@link notes}, is no longer shown). */
  notebook: DraftNote[];
}

export const STARTING_EXP = 150;
export const JOB_POINTS = 50;

/** A new key for something the editor creates (slots, items). */
export function newKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `k-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function emptyAttribute(): DraftAttribute {
  return { expSpent: 0, jobPointsSpent: 0, bonus: 0, modifier: 0 };
}

export function emptySkill(): DraftSkill {
  return { creationAdjustment: 0, expSpent: 0, jobPointsSpent: 0, failures: 0, permanentModifier: 0, temporaryModifier: 0 };
}

/** A brand-new character, before it is saved. */
export function newDraft(sourceIds: string[], campaignId: string | null = null): Draft {
  return {
    id: null,
    status: "DRAFT",
    name: "",
    description: "",
    motive: "",
    ideals: "",
    strengths: "",
    flaws: "",
    history: "",
    importantCharacters: "",
    notes: "",
    learnedLanguages: "",
    sourceIds,
    campaignId,
    userId: null,
    sheetId: null,
    size: null,
    races: [],
    languageRaceId: null,
    job: null,
    startingExp: STARTING_EXP,
    awardedExp: 0,
    jobPoints: JOB_POINTS,
    attributes: { BODY: emptyAttribute(), STRENGTH: emptyAttribute(), SPEED: emptyAttribute(), MAGIC: emptyAttribute() },
    skills: {},
    capacities: {
      currentHp: null,
      currentWp: null,
      currentEp: null,
      currentMp: null,
      tempHp: 0,
      hpBonus: 0,
      wpBonus: 0,
      epBonus: 0,
      mpBonus: 0,
      physicalDamageBonus: 0,
      magicDamageBonus: 0,
      priorityBonus: 0,
      movementBonus: 0,
    },
    traits: [],
    powers: [],
    inventory: {
      platinum: 0,
      gold: 0,
      silver: 0,
      bronze: 0,
      attunementLimit: 3,
      stackLimitMultiplier: 1,
      notes: "",
      slots: [],
      attunementSlots: [],
      items: [],
    },
    companions: [],
    notebook: [],
  };
}

// ----------------------------
// From compendium entries
// ----------------------------

export function traitFields(t: Trait | CharacterTraitDto): TraitFields {
  return {
    traitName: t.traitName,
    purchaseCost: t.purchaseCost,
    lvlUpCost: t.lvlUpCost,
    traitDesc: t.traitDesc,
    traitUses: t.traitUses,
    mpCost: t.mpCost,
    epCost: t.epCost,
    tpCost: t.tpCost,
    traitEffect: t.traitEffect,
    lvlUpEffect: t.lvlUpEffect,
  };
}

export function powerFields(p: Power | CharacterPowerDto): PowerFields {
  return {
    name: p.name,
    type: p.type,
    tpCost: p.tpCost,
    hpCost: p.hpCost,
    mpCost: p.mpCost,
    epCost: p.epCost,
    materialComponents: p.materialComponents,
    verbal: p.verbal,
    sight: p.sight,
    somatic: p.somatic,
    isDistinct: p.isDistinct,
    concentration: p.concentration,
    range: p.range,
    area: p.area,
    duration: p.duration,
    effect: p.effect,
    empowerEffect: p.empowerEffect,
    lvlUpEffect: p.lvlUpEffect,
  };
}

/** A compendium trait added to the character. */
export function draftTrait(trait: Trait, source: TraitSource, raceId: string | null, expSpent: number): DraftTrait {
  return { traitId: trait.id, source, raceId, lvl: 1, expSpent, notes: "", usesSpent: 0, base: traitFields(trait), edits: {}, baseKnown: true };
}

export function draftPower(power: Power, expSpent: number): DraftPower {
  return { powerId: power.id, lvl: 1, expSpent, notes: "", base: powerFields(power), edits: {}, baseKnown: true };
}

/** A compendium item (or a custom one, with no item) placed somewhere in the inventory. */
export function draftItem(item: Item | null, location: InventoryLocation, slotKey: string | null, customName?: string): DraftItem {
  return {
    key: newKey(),
    itemId: item?.id ?? null,
    customName: item ? null : customName?.trim() || "Item",
    compendiumName: item?.name ?? null,
    itemType: item?.itemType ?? null,
    location,
    slotKey: location === "SLOT" ? slotKey : null,
    quantity: 1,
    baseStackLimit: item?.stackLimit ?? null,
    stackLimitOverride: null,
    attuned: false,
    requiresAttunement: item?.requiresAttunement ?? false,
    chargesRemaining: item?.charges ?? null,
    maxCharges: item?.charges ?? null,
    notes: "",
    sortOrder: 0,
  };
}

// ----------------------------
// From the server
// ----------------------------

function editsFrom<F extends object>(dto: object, customized: string[], keys: Record<keyof F, string>): Partial<F> {
  const edits: Partial<F> = {};
  for (const field of Object.keys(keys) as (keyof F)[]) {
    if (customized.includes(keys[field])) {
      edits[field] = (dto as Record<keyof F, F[keyof F]>)[field];
    }
  }
  return edits;
}

function itemFrom(dto: CharacterItemDto): DraftItem {
  return {
    key: dto.id,
    itemId: dto.itemId,
    customName: dto.customName,
    compendiumName: dto.compendiumName,
    itemType: dto.itemType,
    location: dto.location,
    slotKey: dto.slotId,
    quantity: dto.quantity,
    baseStackLimit: dto.baseStackLimit,
    stackLimitOverride: dto.stackLimitOverride,
    attuned: dto.attuned,
    requiresAttunement: dto.requiresAttunement,
    chargesRemaining: dto.chargesRemaining,
    maxCharges: dto.maxCharges,
    notes: dto.notes,
    sortOrder: dto.sortOrder,
  };
}

/**
 * The editor's version of a saved character. {@code previous} (the draft that was just saved) lends what the
 * server does not send back: the races' and job's trait lists and the compendium versions of edited fields.
 */
export function draftFromServer(c: CharacterDto, inv: CharacterInventoryDto, previous?: Draft | null): Draft {
  const oldRaces = new Map(previous?.races.map((r) => [r.id, r]) ?? []);
  const oldTraits = new Map(previous?.traits.map((t) => [t.traitId, t]) ?? []);
  const oldPowers = new Map(previous?.powers.map((p) => [p.powerId, p]) ?? []);

  const attributes = Object.fromEntries(ATTRIBUTES.map((name) => [name, emptyAttribute()])) as Record<AttributeName, DraftAttribute>;
  for (const a of c.attributes) {
    attributes[a.attribute] = { expSpent: a.expSpent, jobPointsSpent: a.jobPointsSpent, bonus: a.bonus, modifier: a.modifier };
  }
  const skills: Record<string, DraftSkill> = {};
  for (const s of c.skills) {
    skills[s.skillId] = {
      creationAdjustment: s.creationAdjustment,
      expSpent: s.expSpent,
      jobPointsSpent: s.jobPointsSpent,
      failures: s.failures,
      permanentModifier: s.permanentModifier,
      temporaryModifier: s.temporaryModifier,
    };
  }

  const items = [inv.armor, inv.leftHand, inv.rightHand, inv.bothHands, inv.bag, ...inv.components, ...inv.quest,
    ...inv.slots.map((s) => s.item)]
    .filter((item): item is CharacterItemDto => item !== null)
    .map(itemFrom);
  const slots = inv.slots.map((s) => ({ key: s.id, label: s.label, groupName: s.groupName, notes: s.notes, sortOrder: s.sortOrder }));
  const attunementSlots = inv.attunementSlots.map((s) => ({
    key: s.id,
    label: s.label,
    groupName: s.groupName,
    notes: s.notes,
    sortOrder: s.sortOrder,
  }));
  const companions = (c.companions ?? []).map(companionFrom);
  const notebook = (c.characterNotes ?? []).map(noteFrom);
  if (previous) {
    keepKeys(previous.inventory, slots, attunementSlots, items);
    rekey(companions, previous.companions);
    rekey(notebook, previous.notebook);
  }

  return {
    id: c.id,
    status: c.status,
    name: c.name,
    description: c.description,
    motive: c.motive,
    ideals: c.ideals,
    strengths: c.strengths,
    flaws: c.flaws,
    history: c.history,
    importantCharacters: c.importantCharacters,
    notes: c.notes,
    learnedLanguages: c.learnedLanguages,
    sourceIds: c.sourceIds,
    campaignId: c.campaign?.id ?? null,
    userId: c.userId,
    sheetId: c.characterSheet?.id ?? null,
    size: c.size,
    races: c.races.map((r) => ({
      id: r.id,
      name: r.name,
      minSize: r.minSize,
      maxSize: r.maxSize,
      movement: r.movement,
      languages: r.languages,
      traits: oldRaces.get(r.id)?.traits ?? null,
    })),
    languageRaceId: c.languageRace?.id ?? null,
    job: c.job
      ? { id: c.job.id, name: c.job.name, traits: previous?.job?.id === c.job.id ? previous.job.traits : null }
      : null,
    startingExp: c.startingExp,
    awardedExp: c.budget.totalExp - c.startingExp,
    jobPoints: c.jobPoints,
    attributes,
    skills,
    capacities: { ...c.capacities },
    traits: c.traits.map((t) => {
      const old = oldTraits.get(t.traitId);
      const edits = editsFrom<TraitFields>(t, t.customizedFields, TRAIT_FIELD_KEYS);
      const baseKnown = t.customizedFields.length === 0 || (old?.baseKnown ?? false);
      return {
        traitId: t.traitId,
        source: t.source,
        raceId: t.raceId,
        lvl: t.lvl,
        expSpent: t.expSpent,
        notes: t.notes,
        usesSpent: t.usesSpent ?? 0,
        base: old?.baseKnown ? old.base : traitFields(t),
        edits,
        baseKnown,
      };
    }),
    powers: c.powers.map((p) => {
      const old = oldPowers.get(p.powerId);
      return {
        powerId: p.powerId,
        lvl: p.lvl,
        expSpent: p.expSpent,
        notes: p.notes,
        base: old?.baseKnown ? old.base : powerFields(p),
        edits: editsFrom<PowerFields>(p, p.customizedFields, POWER_FIELD_KEYS),
        baseKnown: p.customizedFields.length === 0 || (old?.baseKnown ?? false),
      };
    }),
    inventory: {
      platinum: inv.platinum,
      gold: inv.gold,
      silver: inv.silver,
      bronze: inv.bronze,
      attunementLimit: inv.baseAttunementLimit,
      stackLimitMultiplier: inv.stackLimitMultiplier,
      notes: inv.notes,
      slots,
      attunementSlots,
      items,
    },
    companions,
    notebook,
  };
}

/**
 * Gives the slots and items of a just-saved character the keys they had in the draft that was saved.
 *
 * Every save replaces the inventory's rows, so the server answers with new ids. If the draft took them, anything
 * still holding an old key would point at nothing: an item picked for a slot while an autosave finished went into
 * a slot that no longer existed, and every later save was refused. The server keeps the order it was sent (each
 * row's sort order is its position in the save), so position matches each row to its old key. If the counts
 * differ, the server's ids are kept.
 */
function keepKeys(previous: DraftInventory, slots: DraftSlot[], attunementSlots: DraftSlot[], items: DraftItem[]) {
  const slotKeys = new Map<string, string>();
  rekey(slots, previous.slots, slotKeys);
  rekey(attunementSlots, previous.attunementSlots);
  rekey(items, previous.items);
  for (const item of items) {
    if (item.slotKey) item.slotKey = slotKeys.get(item.slotKey) ?? item.slotKey;
  }
}

/**
 * Gives each saved row the key it had in the saved draft, matched by position (its sort order is its position in
 * the save), so anything holding a key stays valid. Only the key changes: a companion's or note's server id (which
 * the next save sends, to update it in place) stays the server's. {@code map} collects server id -> kept key.
 * Nothing changes when the counts differ.
 */
function rekey(rows: { key: string; sortOrder: number }[], old: { key: string }[], map?: Map<string, string>) {
  if (rows.length !== old.length || rows.some((row) => !old[row.sortOrder])) return;
  for (const row of rows) {
    const key = old[row.sortOrder].key;
    map?.set(row.key, key);
    row.key = key;
  }
}

// ----------------------------
// To the server
// ----------------------------

function apiEdits<F extends object>(edits: Partial<F>, keys: Record<keyof F, string>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of Object.keys(edits) as (keyof F)[]) {
    if (edits[field] !== undefined) out[keys[field]] = edits[field];
  }
  return out;
}

/** The body of the one save request. */
export function toSaveBody(d: Draft): SaveCharacterBody {
  const cap = d.capacities;
  const body: SaveCharacterBody = {
    name: d.name.trim() || "Unnamed character",
    description: d.description,
    motive: d.motive,
    ideals: d.ideals,
    strengths: d.strengths,
    flaws: d.flaws,
    learned_languages: d.learnedLanguages,
    starting_exp: d.startingExp,
    history: d.history,
    important_characters: d.importantCharacters,
    notes: d.notes,
    source_ids: d.sourceIds,
    race_ids: d.races.map((r) => r.id),
    language_race_id: d.languageRaceId,
    job_id: d.job?.id ?? "",
    temp_hp: cap.tempHp,
    hp_bonus: cap.hpBonus,
    wp_bonus: cap.wpBonus,
    ep_bonus: cap.epBonus,
    mp_bonus: cap.mpBonus,
    physical_damage_bonus: cap.physicalDamageBonus,
    magic_damage_bonus: cap.magicDamageBonus,
    priority_bonus: cap.priorityBonus,
    movement_bonus: cap.movementBonus,
    attributes: ATTRIBUTES.map((name) => ({
      attribute: name,
      exp_spent: d.attributes[name].expSpent,
      job_points_spent: d.attributes[name].jobPointsSpent,
      bonus: d.attributes[name].bonus,
      modifier: d.attributes[name].modifier,
    })),
    skills: Object.entries(d.skills).map(([skillId, s]) => ({
      skill_id: skillId,
      creation_adjustment: s.creationAdjustment,
      exp_spent: s.expSpent,
      job_points_spent: s.jobPointsSpent,
      failures: s.failures,
      permanent_modifier: s.permanentModifier,
      temporary_modifier: s.temporaryModifier,
    })),
    traits: d.traits.map((t) => ({
      trait_id: t.traitId,
      source: t.source,
      race_id: t.raceId,
      lvl: t.lvl,
      exp_spent: t.expSpent,
      notes: t.notes,
      edits: apiEdits(t.edits, TRAIT_FIELD_KEYS),
      uses_spent: t.usesSpent,
    })),
    powers: d.powers.map((p) => ({
      power_id: p.powerId,
      lvl: p.lvl,
      exp_spent: p.expSpent,
      notes: p.notes,
      edits: apiEdits(p.edits, POWER_FIELD_KEYS),
    })),
    inventory: {
      platinum: d.inventory.platinum,
      gold: d.inventory.gold,
      silver: d.inventory.silver,
      bronze: d.inventory.bronze,
      attunement_limit: d.inventory.attunementLimit,
      stack_limit_multiplier: d.inventory.stackLimitMultiplier,
      notes: d.inventory.notes,
      slots: d.inventory.slots.map((s, i) => ({ key: s.key, label: s.label, group_name: s.groupName, notes: s.notes, sort_order: i })),
      attunement_slots: d.inventory.attunementSlots.map((s, i) => ({
        key: s.key,
        label: s.label,
        group_name: s.groupName,
        notes: s.notes,
        sort_order: i,
      })),
      items: d.inventory.items.map((item, i) => ({
        item_id: item.itemId,
        custom_name: item.customName?.trim() ? item.customName.trim() : item.itemId ? null : "Item",
        location: item.location,
        slot_key: item.slotKey,
        quantity: item.quantity,
        stack_limit: item.stackLimitOverride,
        attuned: item.attuned,
        charges_remaining: item.chargesRemaining,
        notes: item.notes,
        sort_order: i,
      })),
    },
    // A saved companion or note is sent with its id (updated in place); a new one with the editor's key.
    companions: d.companions.map((c, i) => ({
      key: c.id ?? c.key,
      creature_id: c.creatureId,
      name: c.name.trim() || "Companion",
      kind: c.kind,
      active: c.active,
      hp: c.hp,
      wp: c.wp,
      mp: c.mp,
      ep: c.ep,
      prio: c.prio,
      movement: c.movement,
      pd: c.pd,
      md: c.md,
      current_hp: c.currentHp,
      current_wp: c.wp === null ? null : c.currentWp,
      current_mp: c.currentMp,
      current_ep: c.currentEp,
      notes: c.notes,
      sort_order: i,
    })),
    character_notes: d.notebook.map((n, i) => ({ key: n.id ?? n.key, title: n.title, body: n.body, pinned: n.pinned, sort_order: i })),
  };
  if (d.sheetId) body.character_sheet_id = d.sheetId;
  if (d.size) body.size = d.size;
  if (cap.currentHp !== null) body.current_hp = cap.currentHp;
  if (cap.currentWp !== null) body.current_wp = cap.currentWp;
  if (cap.currentEp !== null) body.current_ep = cap.currentEp;
  if (cap.currentMp !== null) body.current_mp = cap.currentMp;
  return body;
}
