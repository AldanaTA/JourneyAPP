import { useId, useRef } from "react";
import { Pause, Play, Square, Volume2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { pause, readableText, resume, speak, speechSupported, stop, useSpeech } from "./speech";

/**
 * "Read aloud" for a block of content: a dialog (the nearest role="dialog") or whatever {@code target} returns.
 * While it is reading, the button becomes Pause/Resume with a Stop next to it.
 */
export function ReadAloudButton({
  title,
  target,
  tone = "light",
  className,
}: {
  /** What is read, for the player bar and the button's label ("Fireball"). */
  title: string;
  /** The element to read; by default the nearest [data-read-root] or dialog around the button. */
  target?: () => HTMLElement | null;
  /** "dark" on dark panels (compendium details). */
  tone?: "light" | "dark";
  className?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const status = useSpeech((s) => (s.sourceId === id ? s.status : "idle"));
  if (!speechSupported) return null;

  const start = () => {
    const root = target?.() ?? ref.current?.closest<HTMLElement>("[data-read-root], [role='dialog']") ?? null;
    if (!root) return;
    speak(readableText(root), title, id);
  };

  const base =
    tone === "dark"
      ? "border-slate-600 bg-slate-800 text-slate-100 hover:bg-slate-700"
      : "border-slate-200 bg-surface text-slate-700 hover:bg-slate-50";

  return (
    <span ref={ref} className={cn("inline-flex shrink-0 gap-1.5", className)} data-no-read>
      {status === "idle" ? (
        <button
          type="button"
          onClick={start}
          aria-label={`Read ${title} aloud`}
          title="Read aloud"
          className={cn("flex h-10 items-center gap-1.5 rounded-md border px-3 text-sm font-medium", base)}
        >
          <Volume2 size={16} aria-hidden="true" />
          <span className="hidden sm:inline">Read aloud</span>
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={status === "speaking" ? pause : resume}
            aria-label={status === "speaking" ? "Pause reading" : "Resume reading"}
            title={status === "speaking" ? "Pause" : "Resume"}
            className={cn("flex h-10 w-10 items-center justify-center rounded-md border", base)}
          >
            {status === "speaking" ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={stop}
            aria-label="Stop reading"
            title="Stop"
            className={cn("flex h-10 w-10 items-center justify-center rounded-md border", base)}
          >
            <Square size={14} aria-hidden="true" />
          </button>
        </>
      )}
    </span>
  );
}
