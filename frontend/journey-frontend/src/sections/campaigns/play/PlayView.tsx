import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import { GripVertical, LayoutGrid, Maximize2, MessagesSquare, Minus, NotebookPen, Plus, Search, Users, X } from "lucide-react";
import GridLayout, { getBreakpointFromWidth, useContainerWidth, verticalCompactor, type Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "./playGrid.css";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useCampaign } from "../campaignStore";
import { useChatStore } from "./chatStore";
import {
  BREAKPOINTS,
  COLS,
  loadLayout,
  MARGIN,
  ROW_HEIGHT,
  saveLayout,
  shownLayout,
  tidied,
  withGridLayout,
  withWindows,
  type Breakpoint,
  type Tool,
} from "./playLayout";

const SearchTool = lazy(() => import("./SearchTool"));
const PlayersTool = lazy(() => import("./PlayersTool"));
const ChatTool = lazy(() => import("./ChatTool"));
const NotesBrowser = lazy(() => import("../notes/NotesBrowser"));

const TOOLS: { id: Tool; label: string; icon: LucideIcon }[] = [
  { id: "search", label: "Search", icon: Search },
  { id: "players", label: "Players", icon: Users },
  { id: "chat", label: "Chat", icon: MessagesSquare },
  { id: "notes", label: "Notes", icon: NotebookPen },
];

/** Windows move by their title bar; its buttons only click. */
const DRAG_CONFIG = { handle: ".play-window-handle", cancel: "button" };

/**
 * Play mode: as many windows as the storyteller wants, on a grid that fits the screen. Each window shows one tool
 * (search, players, chat, notes), switched with its four icons; it is moved by dragging its title bar, resized from
 * its edges, and can be minimized to its title bar or closed. Other windows move aside, never overlap. On a phone
 * the grid is one column: windows are reordered by dragging and resized in height only. The layout is remembered
 * per campaign on this device, separately for each screen width.
 */
export default function PlayView() {
  const campaign = useCampaign();
  const [layout, setLayout] = useState(() => loadLayout(campaign.id));
  const { width, containerRef, mounted } = useContainerWidth();
  const startChat = useChatStore((state) => state.start);
  const unread = useChatStore((state) => state.unread);
  const { windows } = layout;
  const bp = getBreakpointFromWidth(BREAKPOINTS, width) as Breakpoint;
  const phone = bp === "xs";

  useEffect(() => startChat(campaign.id), [campaign.id, startChat]);
  useEffect(() => saveLayout(campaign.id, layout), [campaign.id, layout]);

  const setWindows = (next: typeof windows) => setLayout((current) => withWindows(current, next));
  const add = () => setWindows([...windows, { id: `w${Date.now()}`, tool: "search" }]);
  // Picking a tool also opens a minimized window.
  const setTool = (id: string, tool: Tool) => setWindows(windows.map((w) => (w.id === id ? { ...w, tool, minimized: false } : w)));
  const toggleMinimized = (id: string) => setWindows(windows.map((w) => (w.id === id ? { ...w, minimized: !w.minimized } : w)));
  const close = (id: string) => setWindows(windows.filter((w) => w.id !== id));
  const onLayoutChange = useCallback(
    (grid: Layout) => setLayout((current) => withGridLayout(current, bp, grid) ?? current),
    [bp],
  );
  // The same objects from render to render, so the grid only re-syncs when something really changed.
  const shown = useMemo(() => shownLayout(layout, bp), [layout, bp]);
  const gridConfig = useMemo(() => ({ cols: COLS[bp], rowHeight: ROW_HEIGHT, margin: [MARGIN, MARGIN] as const, containerPadding: [0, 0] as const }), [bp]);
  const resizeConfig = useMemo(() => ({ handles: phone ? (["s"] as const) : (["s", "e", "se"] as const) }), [phone]);

  // The scrollbar's space is always kept, so windows do not change width when the page starts or stops scrolling.
  return (
    <main className="flex-1 overflow-y-auto overscroll-contain p-3 [scrollbar-gutter:stable]">
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-500">{windows.length} window{windows.length === 1 ? "" : "s"}</span>
        <div className="flex items-center gap-2">
          {windows.length > 1 && (
            <button
              type="button"
              onClick={() => setLayout(tidied)}
              title="Put every window back to its default size, side by side"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-800"
            >
              <LayoutGrid size={15} /> Tidy up
            </button>
          )}
          <button type="button" onClick={add} className="flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold text-white shadow-sm hover:brightness-90">
            <Plus size={15} /> Window
          </button>
        </div>
      </div>
      {/* Always on the page, even with no windows: the grid's width is measured from it. */}
      <div ref={containerRef} className="play-grid">
        {windows.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-slate-300 bg-surface/60 px-4 py-10 text-center text-sm text-slate-500">
            No windows open. Add one for search, players, chat, or notes.
          </p>
        ) : (
          mounted && (
            // This page picks the column count from the width and keeps one saved layout per column count; the
            // grid starts fresh (key) when the column count changes, so it never mixes two layouts.
            <GridLayout
              key={bp}
              width={width}
              layout={shown}
              gridConfig={gridConfig}
              compactor={verticalCompactor}
              dragConfig={DRAG_CONFIG}
              resizeConfig={resizeConfig}
              onLayoutChange={onLayoutChange}
            >
              {windows.map((w) => (
                <section key={w.id} className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-raised shadow-sm">
                  {/* Dragging the title bar moves the window (its buttons do not). Tool names show only when this
                      window is wide enough, and the tool icons give way before the minimize and close buttons. */}
                  <header className="play-window-handle @container flex h-[38px] shrink-0 cursor-grab items-center gap-1 border-b border-slate-200 bg-surface px-2 active:cursor-grabbing">
                    <GripVertical size={14} className="shrink-0 text-slate-300" aria-hidden />
                    <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
                      {TOOLS.map(({ id, label, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setTool(w.id, id)}
                          aria-pressed={w.tool === id}
                          title={label}
                          className={cn(
                            "relative flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition",
                            w.tool === id ? "bg-violet-100 text-violet-800" : "text-slate-500 hover:bg-slate-100 hover:text-slate-800",
                          )}
                        >
                          <Icon size={15} />
                          <span className="hidden @[440px]:inline">{label}</span>
                          {id === "chat" && unread > 0 && (w.tool !== "chat" || w.minimized) && (
                            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-red-500" aria-label={`${unread} unread`} />
                          )}
                        </button>
                      ))}
                    </div>
                    {w.minimized && (
                      <span className="ml-1 min-w-0 truncate text-xs font-medium text-slate-500">{TOOLS.find((t) => t.id === w.tool)?.label}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => toggleMinimized(w.id)}
                      aria-label={w.minimized ? "Restore window" : "Minimize window"}
                      title={w.minimized ? "Restore" : "Minimize"}
                      className="ml-auto shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {w.minimized ? <Maximize2 size={15} /> : <Minus size={16} />}
                    </button>
                    <button type="button" onClick={() => close(w.id)} aria-label="Close window" title="Close" className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      <X size={16} />
                    </button>
                  </header>
                  {!w.minimized && <div className={cn("min-h-0 flex-1", w.tool === "chat" ? "flex flex-col" : "overflow-y-auto p-3")}>
                    <Suspense fallback={<div className="flex justify-center py-8 text-slate-400"><Spinner className="h-5 w-5" /></div>}>
                      {w.tool === "search" && <SearchTool />}
                      {w.tool === "players" && <PlayersTool />}
                      {w.tool === "chat" && <ChatTool />}
                      {w.tool === "notes" && <NotesBrowser compact />}
                    </Suspense>
                  </div>}
                </section>
              ))}
            </GridLayout>
          )
        )}
      </div>
    </main>
  );
}
