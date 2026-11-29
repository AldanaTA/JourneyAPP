import { useEffect, useState } from "react";
import { Volume2 } from "lucide-react";
import { usePreferences } from "@/settings/preferences";
import { speak, speechSupported, useSpeech } from "./speech";

/** While text is selected anywhere in the app, a "Read selection" button reads it aloud (Settings can hide it). */
export function SelectionReader() {
  const enabled = usePreferences((s) => s.readSelection);
  const speaking = useSpeech((s) => s.status !== "idle");
  const [text, setText] = useState("");

  useEffect(() => {
    if (!enabled || !speechSupported) return;
    const onChange = () => {
      const selection = window.getSelection();
      const anchor = selection?.anchorNode?.parentElement;
      // Not while typing in a field (selecting text there is editing).
      if (!selection || selection.isCollapsed || anchor?.closest("input, textarea, [contenteditable='true']")) {
        setText("");
        return;
      }
      setText(selection.toString().trim());
    };
    document.addEventListener("selectionchange", onChange);
    return () => document.removeEventListener("selectionchange", onChange);
  }, [enabled]);

  if (!enabled || !speechSupported || speaking || text.length < 2) return null;
  return (
    <button
      type="button"
      data-no-read
      // Keep the selection: pressing the button must not clear it before it is read.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => speak(text, text.length > 40 ? `${text.slice(0, 40)}…` : text)}
      className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-4 z-[90] flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg"
    >
      <Volume2 size={16} aria-hidden="true" /> Read selection
    </button>
  );
}
