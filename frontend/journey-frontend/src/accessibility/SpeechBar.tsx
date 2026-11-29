import { Pause, Play, Square, Volume2 } from "lucide-react";
import { usePreferences } from "@/settings/preferences";
import { pause, resume, stop, useSpeech } from "./speech";

const RATES = [0.75, 1, 1.25, 1.5];

/** The player shown while something is read aloud: what, pause/resume, stop, and speed. */
export function SpeechBar() {
  const { status, title } = useSpeech();
  const rate = usePreferences((s) => s.speechRate);
  const setPrefs = usePreferences((s) => s.set);
  if (status === "idle") return null;
  return (
    <div
      role="region"
      aria-label="Read aloud"
      data-no-read
      className="keep-dark fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[90] mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-slate-700 bg-slate-900 px-3 py-2 text-slate-100 shadow-2xl"
    >
      <Volume2 size={18} className="shrink-0 text-violet-300" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate text-sm" aria-live="polite">
        {status === "paused" ? "Paused: " : "Reading: "}
        <span className="font-semibold">{title}</span>
      </span>
      <label className="sr-only" htmlFor="speech-rate">
        Reading speed
      </label>
      <select
        id="speech-rate"
        value={rate}
        onChange={(event) => setPrefs({ speechRate: Number(event.target.value) })}
        className="rounded-md border border-slate-600 bg-slate-800 px-1.5 py-1 text-xs text-slate-100"
        title="Reading speed (applies from the next sentence)"
      >
        {RATES.map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={status === "speaking" ? pause : resume}
        aria-label={status === "speaking" ? "Pause reading" : "Resume reading"}
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700"
      >
        {status === "speaking" ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
      </button>
      <button
        type="button"
        onClick={stop}
        aria-label="Stop reading"
        className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700"
      >
        <Square size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
