import { Bug } from "lucide-react";
import { cn } from "@/lib/utils";
import { useFeedbackStore } from "./feedbackStore";

/** The bug icon in a dark page header: opens "Report a bug or give feedback" from wherever you are. */
export function ReportBugButton({ className }: { className?: string }) {
  const show = useFeedbackStore((state) => state.show);
  return (
    <button
      type="button"
      onClick={show}
      aria-label="Report a bug or give feedback"
      title="Report a bug or give feedback"
      className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-white hover:bg-white/10", className)}
    >
      <Bug size={17} />
    </button>
  );
}
