import { create } from "zustand";
import { usePreferences } from "@/settings/preferences";

/**
 * Read aloud with the browser's speech engine (Web Speech API; works offline with the device's voices). Screen
 * readers (VoiceOver, TalkBack, NVDA) remain the main tool for blind users; this helps people with low vision or
 * reading difficulties listen to long text such as rule chapters.
 *
 * Text is spoken in sentence-sized pieces, because some browsers stop long utterances after a few seconds and
 * cannot pause them reliably.
 */

export const speechSupported = typeof window !== "undefined" && "speechSynthesis" in window;

interface SpeechState {
  status: "idle" | "speaking" | "paused";
  /** What is being read ("Combat", "Fireball"), for the player bar. */
  title: string | null;
  /** Which button started it, so that button can show Pause/Stop. */
  sourceId: string | null;
}

export const useSpeech = create<SpeechState>(() => ({ status: "idle", title: null, sourceId: null }));

let generation = 0;

/** Splits text into pieces of about one sentence (at most ~220 characters). */
function chunks(text: string): string[] {
  const sentences = text.replace(/\s+\n/g, "\n").match(/[^.!?;:\n]+[.!?;:]*[\s\n]*|\n+/g) ?? [text];
  const pieces: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const s = sentence.trim();
    if (!s) continue;
    if ((current + " " + s).length > 220 && current) {
      pieces.push(current);
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current) pieces.push(current);
  return pieces;
}

function voiceFor(uri: string): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  if (uri) return voices.find((v) => v.voiceURI === uri);
  const lang = document.documentElement.lang || "en";
  return voices.find((v) => v.default && v.lang.startsWith(lang)) ?? voices.find((v) => v.lang.startsWith(lang));
}

/** Reads the text aloud, replacing anything being read. */
export function speak(text: string, title: string, sourceId: string | null = null) {
  if (!speechSupported) return;
  const synth = window.speechSynthesis;
  synth.cancel();
  const pieces = chunks(text);
  if (pieces.length === 0) return;
  const mine = ++generation;
  const voice = voiceFor(usePreferences.getState().speechVoice);
  useSpeech.setState({ status: "speaking", title, sourceId });

  const next = (index: number) => {
    if (mine !== generation) return;
    if (index >= pieces.length) {
      useSpeech.setState({ status: "idle", title: null, sourceId: null });
      return;
    }
    const utterance = new SpeechSynthesisUtterance(pieces[index]);
    // Read per sentence, so a speed change in the player applies from the next sentence.
    utterance.rate = usePreferences.getState().speechRate;
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = document.documentElement.lang || "en";
    }
    utterance.onend = () => next(index + 1);
    utterance.onerror = (event) => {
      // "interrupted"/"canceled" come from stop() or a new speak(); anything else skips to the next piece.
      if (event.error !== "interrupted" && event.error !== "canceled") next(index + 1);
    };
    synth.speak(utterance);
  };
  next(0);
}

export function pause() {
  if (!speechSupported || useSpeech.getState().status !== "speaking") return;
  window.speechSynthesis.pause();
  useSpeech.setState({ status: "paused" });
}

export function resume() {
  if (!speechSupported || useSpeech.getState().status !== "paused") return;
  window.speechSynthesis.resume();
  useSpeech.setState({ status: "speaking" });
}

export function stop() {
  if (!speechSupported) return;
  generation++;
  window.speechSynthesis.cancel();
  useSpeech.setState({ status: "idle", title: null, sourceId: null });
}

const SKIP = "button, svg, script, style, input, select, textarea, [aria-hidden='true'], [data-no-read], .visually-hidden";
const INLINE = new Set(["inline", "inline-block", "inline-flex", "contents"]);

/**
 * The readable text of an element, in reading order, with a pause between blocks (headings, paragraphs, list
 * items). Buttons, icons, form fields, hidden text, and anything marked data-no-read are skipped.
 */
export function readableText(root: HTMLElement): string {
  const parts: string[] = [];
  let lastBlock: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent || parent.closest(SKIP)) return NodeFilter.FILTER_REJECT;
      if (!node.textContent?.trim()) return NodeFilter.FILTER_SKIP;
      const style = window.getComputedStyle(parent);
      if (style.display === "none" || style.visibility === "hidden") return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    let block: Element | null = node.parentElement;
    while (block && block !== root && INLINE.has(window.getComputedStyle(block).display)) block = block.parentElement;
    const text = node.textContent!.replace(/\s+/g, " ").trim();
    if (block !== lastBlock && parts.length > 0) {
      // A full stop between blocks, so headings and list items are read as separate sentences.
      if (!/[.!?:;]$/.test(parts[parts.length - 1])) parts[parts.length - 1] += ".";
      parts.push("\n");
    }
    parts.push(text);
    lastBlock = block;
  }
  return parts.join(" ").replace(/ \n /g, "\n").trim();
}
