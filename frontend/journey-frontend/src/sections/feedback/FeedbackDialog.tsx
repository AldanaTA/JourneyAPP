import { useState } from "react";
import { Bug, Lightbulb, MessageSquare } from "lucide-react";
import { useLocation } from "react-router-dom";
import type { FeedbackKind } from "@/apis/feedbackApi";
import { sendFeedback } from "@/apis/feedbackApi";
import { lastErrorReference } from "@/auth/session";
import { cn } from "@/lib/utils";
import { Modal, PrimaryButton, SecondaryButton, inputClass } from "../characters/editor/ui";

const KINDS: { value: FeedbackKind; label: string; icon: typeof Bug; prompt: string }[] = [
  { value: "bug", label: "Bug", icon: Bug, prompt: "What happened, and what did you expect? Steps to repeat it help a lot." },
  { value: "idea", label: "Idea", icon: Lightbulb, prompt: "What would make Journey better for you?" },
  { value: "other", label: "Other", icon: MessageSquare, prompt: "Tell us anything." },
];

/** "Report a bug or give feedback": sent to the admins with the page you were on. */
export default function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const location = useLocation();
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [message, setMessage] = useState("");
  const [reference] = useState(() => lastErrorReference());
  const [includeReference, setIncludeReference] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const current = KINDS.find((k) => k.value === kind)!;

  const submit = async () => {
    if (!message.trim()) {
      setError("Write a few words first.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await sendFeedback({
        kind,
        message: message.trim(),
        page: location.pathname,
        error_reference: includeReference && reference ? reference : undefined,
      });
      setSent(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send it");
    } finally {
      setBusy(false);
    }
  };

  if (sent) {
    return (
      <Modal title="Thank you!" onClose={onClose} footer={<PrimaryButton onClick={onClose}>Close</PrimaryButton>}>
        <p className="text-sm text-slate-700" role="status">
          Your {kind === "bug" ? "bug report" : kind === "idea" ? "idea" : "message"} was sent to the Journey admins.
        </p>
      </Modal>
    );
  }

  return (
    <Modal
      title="Report a bug or give feedback"
      onClose={onClose}
      footer={
        <>
          <SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
          <PrimaryButton disabled={busy} onClick={() => void submit()}>
            Send
          </PrimaryButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-2" role="radiogroup" aria-label="What is it?">
          {KINDS.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={kind === value}
              onClick={() => setKind(value)}
              className={cn(
                "flex flex-1 items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-2 text-sm font-semibold",
                kind === value ? "border-violet-500 bg-violet-50 text-violet-800" : "border-slate-200 bg-surface text-slate-600",
              )}
            >
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="block text-sm font-medium text-slate-800">{current.prompt}</span>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={6}
            maxLength={5000}
            className={cn(inputClass, "resize-y")}
          />
          <span className="block text-right text-xs text-slate-500">{message.length}/5000</span>
        </label>
        {reference && (
          <label className="flex items-start gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={includeReference}
              onChange={(event) => setIncludeReference(event.target.checked)}
              className="mt-0.5 h-4 w-4 accent-violet-600"
            />
            <span>
              Include the reference of the last error you saw (<code className="text-xs">{reference}</code>), so the admins
              can find it in the logs.
            </span>
          </label>
        )}
        <p className="text-xs text-slate-500">
          Sent with your account name, this page ({location.pathname}), and your browser, so we can reproduce it.
        </p>
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
