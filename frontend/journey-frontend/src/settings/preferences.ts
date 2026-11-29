import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Display and accessibility preferences, kept on this device (localStorage "journey:prefs"). index.html applies the
 * theme and text size before the app loads, so there is no flash of the wrong theme; {@link applyPreferences} keeps
 * the page in step afterwards.
 */

export type Theme = "light" | "dark" | "mint" | "contrast";
/** "system" follows the device's reduce-motion setting. */
export type Motion = "system" | "reduce" | "full";

export const THEMES: { value: Theme; label: string; description: string; swatches: string[] }[] = [
  { value: "light", label: "Light", description: "Parchment, purple, and gold", swatches: ["#f5efe7", "#2a1747", "#7c3aed", "#e2b44f"] },
  { value: "dark", label: "Dark", description: "Dark backgrounds for evening sessions", swatches: ["#121019", "#1c1827", "#7c3aed", "#e8bd5c"] },
  { value: "mint", label: "Mint", description: "Fresh greens with gold", swatches: ["#eaf5f0", "#0f3b33", "#138467", "#e9b949"] },
  { value: "contrast", label: "High contrast", description: "Black on white with strong outlines", swatches: ["#ffffff", "#000000", "#3d1497", "#000000"] },
];

export const TEXT_SIZES: { value: number; label: string }[] = [
  { value: 0.875, label: "Small" },
  { value: 1, label: "Default" },
  { value: 1.125, label: "Large" },
  { value: 1.25, label: "Larger" },
  { value: 1.5, label: "Largest" },
];

/** The browser bar color per theme (mobile Safari and Chrome). */
const THEME_COLORS: Record<Theme, string> = { light: "#2a1747", dark: "#0b0910", mint: "#0f3b33", contrast: "#000000" };

export interface Preferences {
  theme: Theme;
  /** 1 = default; scales all text (and spacing) through the root font size. */
  fontScale: number;
  motion: Motion;
  /** Read aloud: speed (1 = normal) and voice (the voiceURI; "" = the device's default for the page language). */
  speechRate: number;
  speechVoice: string;
  /** Show a "Read selection" button whenever text is selected. */
  readSelection: boolean;
  set: (patch: Partial<Omit<Preferences, "set" | "reset">>) => void;
  reset: () => void;
}

const DEFAULTS = {
  theme: "light" as Theme,
  fontScale: 1,
  motion: "system" as Motion,
  speechRate: 1,
  speechVoice: "",
  readSelection: true,
};

export const usePreferences = create<Preferences>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      set: (patch) => set(patch),
      reset: () => set(DEFAULTS),
    }),
    { name: "journey:prefs", version: 1 },
  ),
);

/** Puts the preferences on <html> (theme, text size, motion) and the browser bar color. */
export function applyPreferences({ theme, fontScale, motion }: Pick<Preferences, "theme" | "fontScale" | "motion">) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.setProperty("--font-scale", String(fontScale));
  if (motion === "system") delete root.dataset.motion;
  else root.dataset.motion = motion;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.name = "theme-color";
    document.head.appendChild(meta);
  }
  meta.content = THEME_COLORS[theme] ?? THEME_COLORS.light;
}

// Keep the page in step with the store (also when another tab changes it: persist rehydrates on storage events
// only on reload, so this covers this tab).
applyPreferences(usePreferences.getState());
usePreferences.subscribe((state, previous) => {
  if (state.theme !== previous.theme || state.fontScale !== previous.fontScale || state.motion !== previous.motion) {
    applyPreferences(state);
  }
});
