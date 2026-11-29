import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Check, RotateCcw, Volume2 } from "lucide-react";
import { speak, speechSupported, stop } from "@/accessibility/speech";
import { cn } from "@/lib/utils";
import type { Motion } from "@/settings/preferences";
import { TEXT_SIZES, THEMES, usePreferences } from "@/settings/preferences";

const MOTION: { value: Motion; label: string; description: string }[] = [
  { value: "system", label: "Match my device", description: "Follows the reduce-motion setting of your phone or computer" },
  { value: "reduce", label: "Reduce motion", description: "No sliding, fading, or spinning animations" },
  { value: "full", label: "Full motion", description: "All animations, even if the device asks for less" },
];

/** The device's voices, which some browsers load a moment after the page. */
function useVoices(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() => (speechSupported ? window.speechSynthesis.getVoices() : []));
  useEffect(() => {
    if (!speechSupported) return;
    const update = () => setVoices(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener("voiceschanged", update);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", update);
  }, []);
  return voices;
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-surface p-5 shadow-sm" aria-labelledby={`${title}-heading`}>
      <div>
        <h3 id={`${title}-heading`} className="text-lg font-semibold text-slate-900">
          {title}
        </h3>
        {description && <p className="text-sm text-slate-600">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** Theme, text size, motion, and read aloud. Saved on this device. */
export default function SettingsPage() {
  const prefs = usePreferences();
  const voices = useVoices();
  const lang = (document.documentElement.lang || "en").slice(0, 2);
  // The page's language first, then the rest.
  const sortedVoices = [...voices].sort(
    (a, b) => Number(b.lang.startsWith(lang)) - Number(a.lang.startsWith(lang)) || a.name.localeCompare(b.name),
  );

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="space-y-1 border-b border-slate-200 pb-3">
        <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-violet-600">Settings</p>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl">Display & accessibility</h2>
        <p className="text-sm text-slate-600">Saved on this device.</p>
      </header>

      <Section title="Theme">
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Theme">
          {THEMES.map((theme) => {
            const selected = prefs.theme === theme.value;
            return (
              <button
                key={theme.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => prefs.set({ theme: theme.value })}
                className={cn(
                  "flex items-center gap-3 rounded-xl border-2 p-3 text-left",
                  selected ? "border-violet-500 bg-violet-50" : "border-slate-200 bg-surface hover:border-violet-300",
                )}
              >
                <span className="flex shrink-0 overflow-hidden rounded-lg border border-slate-200" aria-hidden="true">
                  {theme.swatches.map((color) => (
                    <span key={color} className="h-9 w-4" style={{ background: color }} />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-slate-900">{theme.label}</span>
                  <span className="block text-xs text-slate-600">{theme.description}</span>
                </span>
                {selected && <Check size={18} className="shrink-0 text-violet-700" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Text size" description="Makes all text (and the space around it) bigger or smaller.">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Text size">
          {TEXT_SIZES.map((size) => {
            const selected = prefs.fontScale === size.value;
            return (
              <button
                key={size.value}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => prefs.set({ fontScale: size.value })}
                className={cn(
                  "rounded-xl border-2 px-3 py-2 font-semibold",
                  selected ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 bg-surface text-slate-700 hover:border-violet-300",
                )}
                style={{ fontSize: `${size.value}rem` }}
              >
                {size.label}
              </button>
            );
          })}
        </div>
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
          Preview: <strong>Fireball.</strong> A burst of flame fills a 20 ft sphere; every creature inside rolls to dodge.
        </p>
      </Section>

      <Section title="Motion">
        <div className="space-y-2" role="radiogroup" aria-label="Motion">
          {MOTION.map((option) => (
            <label key={option.value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50">
              <input
                type="radio"
                name="motion"
                checked={prefs.motion === option.value}
                onChange={() => prefs.set({ motion: option.value })}
                className="mt-1 h-4 w-4 accent-violet-600"
              />
              <span>
                <span className="block font-medium text-slate-900">{option.label}</span>
                <span className="block text-sm text-slate-600">{option.description}</span>
              </span>
            </label>
          ))}
        </div>
      </Section>

      <Section
        title="Read aloud"
        description="Rule chapters and compendium details have a Read aloud button. The app also works with your device's screen reader (VoiceOver, TalkBack, NVDA)."
      >
        {!speechSupported ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">This browser cannot read text aloud.</p>
        ) : (
          <div className="space-y-4">
            <label className="block space-y-1">
              <span className="block text-sm font-medium text-slate-800">Voice</span>
              <select
                value={prefs.speechVoice}
                onChange={(event) => prefs.set({ speechVoice: event.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-surface px-3 py-2 text-slate-900"
              >
                <option value="">Device default</option>
                {sortedVoices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="flex justify-between text-sm font-medium text-slate-800">
                <span>Speed</span>
                <span aria-hidden="true">{prefs.speechRate.toFixed(2).replace(/0$/, "")}×</span>
              </span>
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={prefs.speechRate}
                onChange={(event) => prefs.set({ speechRate: Number(event.target.value) })}
                aria-valuetext={`${prefs.speechRate.toFixed(2)} times normal speed`}
                className="w-full accent-violet-600"
              />
            </label>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={prefs.readSelection}
                onChange={(event) => prefs.set({ readSelection: event.target.checked })}
                className="mt-1 h-4 w-4 accent-violet-600"
              />
              <span>
                <span className="block font-medium text-slate-900">Read selected text</span>
                <span className="block text-sm text-slate-600">Show a Read selection button when you select text anywhere.</span>
              </span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => speak("Welcome to Journey. This is how the read aloud voice sounds.", "Voice test")}
                className="flex items-center gap-2 rounded-lg bg-violet-600 px-3.5 py-2 text-sm font-semibold text-white hover:brightness-90"
              >
                <Volume2 size={16} aria-hidden="true" /> Test the voice
              </button>
              <button type="button" onClick={stop} className="rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Stop
              </button>
            </div>
          </div>
        )}
      </Section>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={prefs.reset}
          className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100"
        >
          <RotateCcw size={15} aria-hidden="true" /> Back to the defaults
        </button>
      </div>
    </div>
  );
}
