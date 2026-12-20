import { useEffect, useState } from "react";
import { Link2, X } from "lucide-react";
import { getItem, getItemReferenceData } from "@/apis/itemApi";
import type { Item, ItemRarity, ItemReferenceData, ItemType, ItemWeapon } from "@/models/Item";
import { ITEM_RARITIES, ITEM_TYPES, formatItemRarity, formatItemType } from "../../compendium/components/items/itemFormatters";
import type { FormProps } from "./FormKit";
import { Area, Check, Chips, ContentFormModal, Num, Row, Select, Text } from "./FormKit";
import { AddButton, EntityPicker, SectionTabs } from "./FormSections";
import { orNull } from "./orNull";
import { useLinkableSourceIds } from "./useLinkableSourceIds";

type Section = "basics" | "details" | "weapon";

/** One line for a weapon's stats, e.g. "Long Sword · 1d8 + PD Slashing · 5 ft". */
function weaponSummary(weapon: ItemWeapon): string {
  return [
    weapon.weaponType.name,
    `${weapon.damageDice}${weapon.damageBonus ? ` + ${weapon.damageBonus}` : ""} ${weapon.damageType.name}`,
    weapon.rangeFt ? `${weapon.rangeFt} ft` : null,
    weapon.mag ? `MAG ${weapon.mag}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Create or edit an item of the source, in tabs (basics, details, and weapon stats for weapons). An item can be based
 * on another (official or the source's own), e.g. a magic sword on Long Sword: it keeps the base's type, and its weapon
 * stats and properties come from the base, and follow changes to it, unless the item sets its own.
 */
export default function ItemForm({ sourceId, initial, onDone, onClose, onCopyFrom }: FormProps<Item>) {
  const linkSourceIds = useLinkableSourceIds(sourceId);
  const creating = !initial?.id;
  const [section, setSection] = useState<Section>("basics");
  const [reference, setReference] = useState<ItemReferenceData | null>(null);
  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState<ItemType | "">(initial?.itemType ?? "MISCELLANEOUS");
  const [rarity, setRarity] = useState<ItemRarity | "">(initial?.rarity ?? "COMMON");
  const [magic, setMagic] = useState(initial?.isMagic ?? false);
  const [attunement, setAttunement] = useState(initial?.requiresAttunement ?? false);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [effect, setEffect] = useState(initial?.effect ?? "");
  const [cost, setCost] = useState<number | null>(initial?.costBronze ?? null);
  const [stack, setStack] = useState<number | null>(initial?.stackLimit ?? 1);
  const [bundle, setBundle] = useState<number | null>(initial?.bundleQuantity ?? 1);
  const [charges, setCharges] = useState<number | null>(initial?.charges ?? null);
  const w = initial?.weapon;
  const [weaponType, setWeaponType] = useState(w?.weaponType.name ?? "");
  const [dice, setDice] = useState(w?.damageDice ?? "1d6");
  const [bonus, setBonus] = useState(w?.damageBonus ?? "");
  const [damageType, setDamageType] = useState(w?.damageType.name ?? "");
  const [rangeFt, setRangeFt] = useState<number | null>(w?.rangeFt ?? null);
  const [mag, setMag] = useState<number | null>(w?.mag ?? null);
  const [properties, setProperties] = useState<string[]>(w?.properties.map((p) => p.name) ?? []);

  // The base item: its id and name, and once loaded the whole item (for the weapon stats it passes on).
  const [baseRef, setBaseRef] = useState<{ id: string; name: string } | null>(initial?.baseItem ?? null);
  const [base, setBase] = useState<Item | null>(null);
  // Whether the item sets its own weapon stats / properties instead of using the base's (always, without a base).
  const [ownWeapon, setOwnWeapon] = useState(!initial?.baseItem || !initial.inheritance?.weapon);
  const [ownProperties, setOwnProperties] = useState(!initial?.baseItem || !initial.inheritance?.weaponProperties);
  const [pickingBase, setPickingBase] = useState(false);

  useEffect(() => {
    getItemReferenceData().then(setReference).catch(() => undefined);
  }, []);

  const initialBaseId = initial?.baseItem?.id;
  useEffect(() => {
    if (!initialBaseId) return;
    getItem(initialBaseId).then(setBase).catch(() => undefined);
  }, [initialBaseId]);

  const weapon = type === "WEAPON";
  const inheritsWeapon = baseRef !== null && !ownWeapon;
  const inheritsProperties = baseRef !== null && !ownProperties;

  const fillWeapon = (from: ItemWeapon | null) => {
    if (!from) return;
    setWeaponType(from.weaponType.name);
    setDice(from.damageDice);
    setBonus(from.damageBonus ?? "");
    setDamageType(from.damageType.name);
    setRangeFt(from.rangeFt);
    setMag(from.mag);
    setProperties(from.properties.map((p) => p.name));
  };

  /** Bases the item on {@code picked}; a new item also starts with the base's name, text, price, and flags. */
  const chooseBase = (picked: Item) => {
    setPickingBase(false);
    setBaseRef({ id: picked.id, name: picked.name });
    setBase(picked);
    setType(picked.itemType);
    setOwnWeapon(false);
    setOwnProperties(false);
    // Starting values if the item overrides the base's weapon later.
    fillWeapon(picked.weapon);
    if (creating) {
      setName((current) => current || picked.name);
      setRarity(picked.rarity);
      setMagic(picked.isMagic);
      setAttunement(picked.requiresAttunement);
      setDescription(picked.description ?? "");
      setEffect(picked.effect ?? "");
      setCost(picked.costBronze);
      setStack(picked.stackLimit);
      setBundle(picked.bundleQuantity);
      setCharges(picked.charges);
    }
  };

  const removeBase = () => {
    // The weapon fields hold the base's stats (or the item's own), which become the item's own.
    if (inheritsWeapon) fillWeapon(base?.weapon ?? null);
    setBaseRef(null);
    setBase(null);
    setOwnWeapon(true);
    setOwnProperties(true);
  };

  return (
    <ContentFormModal
      kind="items"
      singular="item"
      sourceId={sourceId}
      editingId={initial?.id ?? null}
      name={name}
      onDone={onDone}
      onClose={onClose}
      onCopyFrom={onCopyFrom as never}
      tall
      build={() => {
        if (!name.trim() || !type || !rarity) {
          setSection("basics");
          return "An item needs a name, a type, and a rarity";
        }
        if (weapon && !inheritsWeapon && (!weaponType || !damageType || !/^\d+d\d+$/i.test(dice.trim()))) {
          setSection("weapon");
          return "A weapon needs a weapon type, damage dice like 1d8, and a damage type (or the base's stats)";
        }
        return {
          name: name.trim(), item_type: type, rarity, is_magic: magic, description: orNull(description), effect: orNull(effect),
          cost_bronze: cost, stack_limit: stack ?? 1, bundle_quantity: bundle ?? 1, requires_attunement: attunement, charges,
          // Keep what this form does not edit (type-specific details, material), and only the item's own: what comes
          // from the base keeps coming from it.
          details: initial ? (initial.inheritance ? initial.inheritance.ownDetails : initial.details) : undefined,
          material_id: initial?.inheritance?.material ? null : (initial?.material?.id ?? null),
          base_item_id: baseRef?.id ?? null,
          weapon:
            weapon && !inheritsWeapon
              ? { weapon_type: weaponType, damage_dice: dice.trim(), damage_bonus: orNull(bonus), damage_type: damageType, range_ft: rangeFt, mag }
              : null,
          weapon_properties: weapon && !inheritsProperties ? properties : [],
        };
      }}
    >
      <SectionTabs<Section>
        value={section}
        onChange={setSection}
        sections={[
          { id: "basics", label: "Basics" },
          { id: "details", label: "Price & text" },
          ...(weapon ? [{ id: "weapon" as const, label: "Weapon" }] : []),
        ]}
      />

      {section === "basics" && (
        <>
          <div className="space-y-1">
            <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Based on</span>
            {baseRef ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200 bg-violet-50 px-3 py-2">
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <Link2 size={15} className="shrink-0 text-violet-600" />
                  <span className="min-w-0">
                    <span className="font-semibold text-slate-900">{baseRef.name}</span>
                    <span className="block text-xs text-slate-500">Its type, weapon stats, and properties carry over unless this item sets its own.</span>
                  </span>
                </span>
                <span className="flex gap-1">
                  <button type="button" onClick={() => setPickingBase(true)} className="rounded-lg px-2 py-1 text-sm font-semibold text-violet-700 hover:bg-violet-100">
                    Change
                  </button>
                  <button type="button" onClick={removeBase} aria-label="Remove the base item" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
                    <X size={15} />
                  </button>
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <AddButton icon="link" onClick={() => setPickingBase(true)}>Choose a base item</AddButton>
                <span className="text-xs text-slate-500">e.g. a magic sword based on Long Sword</span>
              </div>
            )}
          </div>
          <Text label="Name" value={name} onChange={setName} />
          <Row>
            <Select
              label="Type"
              value={type}
              disabled={baseRef !== null}
              options={ITEM_TYPES.map((t) => ({ value: t, label: formatItemType(t) }))}
              onChange={setType}
            />
            <Select label="Rarity" value={rarity} options={ITEM_RARITIES.map((r) => ({ value: r, label: formatItemRarity(r) }))} onChange={setRarity} />
          </Row>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            <Check label="Magic" checked={magic} onChange={setMagic} />
            <Check label="Requires attunement" checked={attunement} onChange={setAttunement} />
          </div>
        </>
      )}

      {section === "details" && (
        <>
          <Row>
            <Num label="Cost (bronze)" value={cost} onChange={setCost} />
            <Num label="Charges" value={charges} onChange={setCharges} />
            <Num label="Stacks to" value={stack} onChange={setStack} min={1} />
            <Num label="Sold in bundles of" value={bundle} onChange={setBundle} min={1} />
          </Row>
          <Area label="Description" value={description} onChange={setDescription} rows={3} />
          <Area label="Effect" value={effect} onChange={setEffect} rows={5} />
        </>
      )}

      {section === "weapon" && weapon && (
        <>
          {baseRef && (
            <Check
              label={`Use ${baseRef.name}'s weapon stats`}
              checked={!ownWeapon}
              onChange={(inherit) => {
                // Overriding starts from the base's stats.
                if (!inherit && inheritsWeapon) fillWeapon(base?.weapon ?? null);
                setOwnWeapon(!inherit);
              }}
            />
          )}
          {inheritsWeapon ? (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {base?.weapon ? weaponSummary(base.weapon) : base ? `${baseRef?.name} has no weapon stats.` : "Loading the base's stats…"}
            </p>
          ) : (
            <>
              <Row>
                <Select label="Weapon type" value={weaponType} allowEmpty="Choose…" options={(reference?.weaponTypes ?? []).map((t) => ({ value: t.name, label: t.name }))} onChange={setWeaponType} />
                <Text label="Damage dice" value={dice} onChange={setDice} placeholder="1d8" />
                <Text label="Damage bonus" value={bonus} onChange={setBonus} placeholder="PD" />
                <Select label="Damage type" value={damageType} allowEmpty="Choose…" options={(reference?.damageTypes ?? []).map((t) => ({ value: t.name, label: t.name }))} onChange={setDamageType} />
              </Row>
              <Row>
                <Num label="Range (ft)" value={rangeFt} onChange={setRangeFt} />
                <Num label="MAG" value={mag} onChange={setMag} min={1} />
              </Row>
            </>
          )}

          {baseRef && (
            <Check
              label={`Use ${baseRef.name}'s properties`}
              checked={!ownProperties}
              onChange={(inherit) => {
                if (!inherit && inheritsProperties) setProperties(base?.weapon?.properties.map((p) => p.name) ?? []);
                setOwnProperties(!inherit);
              }}
            />
          )}
          {inheritsProperties ? (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {base?.weapon?.properties.length ? base.weapon.properties.map((p) => p.name).join(", ") : base ? "No properties." : "Loading…"}
            </p>
          ) : (
            <Chips label="Properties" values={properties} options={(reference?.weaponProperties ?? []).map((p) => ({ value: p.name, label: p.name }))} onChange={setProperties} />
          )}
        </>
      )}

      {pickingBase && linkSourceIds && (
        <EntityPicker
          kind="items"
          title="Choose a base item"
          hint="Official items or this source's own. The new item keeps the base's type."
          sourceIds={linkSourceIds}
          onPick={(picked) => chooseBase(picked)}
          onClose={() => setPickingBase(false)}
        />
      )}
    </ContentFormModal>
  );
}
