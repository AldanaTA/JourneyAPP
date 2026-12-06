import type { Power, PowerCategory } from "../../../../models/Power";

/** Turns an enum label like "STRONG_ATTACK" into readable text like "Strong Attack". */
export function formatPowerCategory(category: PowerCategory): string {
  return category
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Lists the resource costs that are set, e.g. ["2 MP", "1 TP"]. */
export function formatPowerCost(power: Power): string[] {
  return [
    power.mpCost !== null ? `${power.mpCost} MP` : null,
    power.tpCost !== null ? `${power.tpCost} TP` : null,
    power.hpCost !== null ? `${power.hpCost} HP` : null,
    power.epCost !== null ? `${power.epCost} EP` : null,
  ].filter((cost): cost is string => cost !== null);
}

/** The component flags of a power (a compendium power or a character's version of one). */
export interface PowerComponentFlags {
  verbal: boolean | null;
  sight: boolean | null;
  somatic: boolean | null;
  isDistinct: boolean | null;
  concentration: boolean | null;
}

/** A component's field in the power filter request (POST /powers/filter-by-category). */
export type PowerComponentFilterKey = "verbal" | "sight" | "somatic" | "distinct" | "concentration";

/** The components in the rules' order and letters: V (verbal), O (sight), S (somatic), D (distinct), C (concentration). */
export const POWER_COMPONENTS: ReadonlyArray<{
  key: keyof PowerComponentFlags;
  filterKey: PowerComponentFilterKey;
  letter: string;
  name: string;
}> = [
  { key: "verbal", filterKey: "verbal", letter: "V", name: "Verbal" },
  { key: "sight", filterKey: "sight", letter: "O", name: "Sight" },
  { key: "somatic", filterKey: "somatic", letter: "S", name: "Somatic" },
  { key: "isDistinct", filterKey: "distinct", letter: "D", name: "Distinct" },
  { key: "concentration", filterKey: "concentration", letter: "C", name: "Concentration" },
];

/** The power's components as the rules write them, e.g. "V, S, D, C"; null when it has none. */
export function formatPowerComponents(power: PowerComponentFlags): string | null {
  const letters = POWER_COMPONENTS.filter((c) => power[c.key]).map((c) => c.letter);
  return letters.length > 0 ? letters.join(", ") : null;
}

/** The power's components spelled out, e.g. "Verbal, Somatic, Distinct" (for a tooltip or screen readers). */
export function describePowerComponents(power: PowerComponentFlags): string | null {
  const names = POWER_COMPONENTS.filter((c) => power[c.key]).map((c) => c.name);
  return names.length > 0 ? names.join(", ") : null;
}

/** Returns the text unless it is empty or the database placeholder "None". */
export function meaningfulText(value: string | null): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  return trimmed === "" || trimmed.toLowerCase() === "none" ? null : trimmed;
}
