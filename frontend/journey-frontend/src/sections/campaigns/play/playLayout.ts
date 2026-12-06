import type { Layout, LayoutItem } from "react-grid-layout";

/**
 * The play view's windows and where they sit on its grid, saved per campaign on this device.
 *
 * The grid's column count follows the play area's width (BREAKPOINTS/COLS), and each width keeps its own
 * arrangement, so arranging windows on a PC does not move them on a phone. Rows are ROW_HEIGHT pixels.
 */

export type Tool = "search" | "players" | "chat" | "notes";
export const TOOL_IDS: Tool[] = ["search", "players", "chat", "notes"];

export interface PlayWindow {
  id: string;
  tool: Tool;
  /** Collapsed to its title bar (its tool is not kept open). It keeps its height for when it is restored. */
  minimized?: boolean;
}

export const BREAKPOINTS = { lg: 1200, md: 900, sm: 600, xs: 0 } as const;
export type Breakpoint = keyof typeof BREAKPOINTS;
export const COLS: Record<Breakpoint, number> = { lg: 12, md: 8, sm: 4, xs: 1 };
const ALL: Breakpoint[] = ["lg", "md", "sm", "xs"];

/** Pixels per row. A minimized window is one row: its 38px title bar and 1px borders. */
export const ROW_HEIGHT = 40;
export const MARGIN = 12;
/** A new window: a third of a wide screen (the full width on a phone), and about 720px tall. */
const DEFAULT_W: Record<Breakpoint, number> = { lg: 4, md: 4, sm: 4, xs: 1 };
const DEFAULT_H = 14;
/** Small enough to fit several windows, large enough for the title bar's buttons and some content. */
export const MIN_W: Record<Breakpoint, number> = { lg: 3, md: 3, sm: 2, xs: 1 };
export const MIN_H = 5;

/** Only position and size are saved. */
type Cell = Pick<LayoutItem, "i" | "x" | "y" | "w" | "h">;
export type Layouts = Record<Breakpoint, Cell[]>;

export interface PlayLayout {
  windows: PlayWindow[];
  layouts: Layouts;
}

const DEFAULT_WINDOWS: PlayWindow[] = [
  { id: "w1", tool: "chat" },
  { id: "w2", tool: "players" },
  { id: "w3", tool: "search" },
];

function storageKey(campaignId: string) {
  return `journey:play-layout:${campaignId}`;
}

/** Before windows could be moved and resized, only the list of windows was saved, under this key. */
function oldStorageKey(campaignId: string) {
  return `journey:play-windows:${campaignId}`;
}

function validWindows(value: unknown): value is PlayWindow[] {
  return (
    Array.isArray(value) &&
    value.every((w) => w && typeof w.id === "string" && TOOL_IDS.includes(w.tool))
  );
}

function validCells(value: unknown): value is Cell[] {
  return (
    Array.isArray(value) &&
    value.every((c) => c && typeof c.i === "string" && [c.x, c.y, c.w, c.h].every((n) => Number.isInteger(n) && n >= 0))
  );
}

/** Side by side in rows, in the order of the list. */
function tile(windows: PlayWindow[], bp: Breakpoint): Cell[] {
  const w = DEFAULT_W[bp];
  const perRow = Math.max(1, Math.floor(COLS[bp] / w));
  return windows.map((win, k) => ({ i: win.id, x: (k % perRow) * w, y: Math.floor(k / perRow) * DEFAULT_H, w, h: DEFAULT_H }));
}

/** Every window has exactly one place at every width: new ones go below the others, closed ones are removed. */
function reconcile(windows: PlayWindow[], layouts: Partial<Record<Breakpoint, Cell[]>>): Layouts {
  const ids = new Set(windows.map((w) => w.id));
  const result = {} as Layouts;
  for (const bp of ALL) {
    const saved = layouts[bp];
    if (!saved) {
      result[bp] = tile(windows, bp);
      continue;
    }
    const cells = saved
      .filter((c) => ids.has(c.i))
      .map((c) => {
        const w = Math.min(Math.max(c.w, MIN_W[bp]), COLS[bp]);
        return { i: c.i, x: Math.min(c.x, COLS[bp] - w), y: c.y, w, h: Math.max(c.h, MIN_H) };
      });
    let bottom = cells.reduce((max, c) => Math.max(max, c.y + c.h), 0);
    for (const win of windows) {
      if (cells.some((c) => c.i === win.id)) continue;
      cells.push({ i: win.id, x: 0, y: bottom, w: DEFAULT_W[bp], h: DEFAULT_H });
      bottom += DEFAULT_H;
    }
    result[bp] = cells;
  }
  return result;
}

export function loadLayout(campaignId: string): PlayLayout {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey(campaignId)) ?? "null") as Partial<PlayLayout> | null;
    if (saved && validWindows(saved.windows)) {
      const layouts: Partial<Record<Breakpoint, Cell[]>> = {};
      for (const bp of ALL) if (validCells(saved.layouts?.[bp])) layouts[bp] = saved.layouts[bp];
      return { windows: saved.windows, layouts: reconcile(saved.windows, layouts) };
    }
    // Keep the windows saved before the grid, tiled side by side.
    const old = JSON.parse(window.localStorage.getItem(oldStorageKey(campaignId)) ?? "null") as unknown;
    if (validWindows(old)) {
      window.localStorage.removeItem(oldStorageKey(campaignId));
      return { windows: old, layouts: reconcile(old, {}) };
    }
  } catch {
    // Fall back to the default layout.
  }
  return { windows: DEFAULT_WINDOWS, layouts: reconcile(DEFAULT_WINDOWS, {}) };
}

export function saveLayout(campaignId: string, layout: PlayLayout) {
  window.localStorage.setItem(storageKey(campaignId), JSON.stringify(layout));
}

export function withWindows(layout: PlayLayout, windows: PlayWindow[]): PlayLayout {
  return { windows, layouts: reconcile(windows, layout.layouts) };
}

/** Every window back to its default size, side by side, at every width. */
export function tidied(layout: PlayLayout): PlayLayout {
  return { windows: layout.windows, layouts: reconcile(layout.windows, {}) };
}

/**
 * The grid shown: a minimized window is one row tall and cannot be resized. Its saved height is kept, so it
 * comes back at the same size.
 */
export function shownLayout(layout: PlayLayout, bp: Breakpoint): LayoutItem[] {
  const minimized = new Set(layout.windows.filter((w) => w.minimized).map((w) => w.id));
  return layout.layouts[bp].map((c) =>
    minimized.has(c.i)
      ? { ...c, h: 1, minH: 1, maxH: 1, minW: MIN_W[bp], isResizable: false }
      : { ...c, minH: MIN_H, minW: MIN_W[bp] },
  );
}

/**
 * The grid after the storyteller moved or resized a window (or the grid moved others aside). Returns null when
 * nothing changed, so the grid reporting the layout it was given does not cause another update.
 */
export function withGridLayout(layout: PlayLayout, bp: Breakpoint, grid: Layout): PlayLayout | null {
  const before = new Map(layout.layouts[bp].map((c) => [c.i, c]));
  const minimized = new Set(layout.windows.filter((w) => w.minimized).map((w) => w.id));
  const cells: Cell[] = [];
  for (const item of grid) {
    const old = before.get(item.i);
    if (!old) continue;
    cells.push({ i: item.i, x: item.x, y: item.y, w: item.w, h: minimized.has(item.i) ? old.h : item.h });
  }
  const changed = cells.length !== before.size || cells.some((c) => {
    const old = before.get(c.i)!;
    return old.x !== c.x || old.y !== c.y || old.w !== c.w || old.h !== c.h;
  });
  return changed ? { ...layout, layouts: { ...layout.layouts, [bp]: cells } } : null;
}
