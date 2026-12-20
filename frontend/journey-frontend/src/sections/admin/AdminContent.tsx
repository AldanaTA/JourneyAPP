import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { BookOpen, Briefcase, Package, Skull, Sparkles, UserRound, Wand2 } from "lucide-react";
import { officialRulesScope } from "@/apis/ruleWritingApi";
import { getContentSources } from "@/apis/contentSourceApi";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { ContentSource } from "@/models/ContentSource";
import type { ContentTabKind } from "../campaigns/prep/contentKinds";
import { inputClass } from "../characters/editor/ui";

const ContentTab = lazy(() => import("../campaigns/prep/ContentTab"));
const RulesTab = lazy(() => import("../campaigns/prep/RulesTab"));

type Kind = ContentTabKind | "rules";

const KINDS: { id: Kind; label: string; icon: LucideIcon }[] = [
  { id: "traits", label: "Traits", icon: Sparkles },
  { id: "powers", label: "Powers", icon: Wand2 },
  { id: "items", label: "Items", icon: Package },
  { id: "creatures", label: "Creatures", icon: Skull },
  { id: "races", label: "Races", icon: UserRound },
  { id: "jobs", label: "Jobs", icon: Briefcase },
  { id: "rules", label: "Rules", icon: BookOpen },
];

/**
 * Official content (Core, Calthora, ...): the same editors storytellers use for their campaigns, on an official
 * source. Changes are seen by everyone at once.
 */
export default function AdminContent() {
  const [sources, setSources] = useState<ContentSource[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The source and the kind are in the address (?source=&kind=), so coming back from the rules reader opens them again.
  const [params, setParams] = useSearchParams();
  const setParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.set(key, value);
        return next;
      },
      { replace: true },
    );
  const kindParam = params.get("kind");
  const kind: Kind = KINDS.find((entry) => entry.id === kindParam)?.id ?? "traits";
  const setKind = (id: Kind) => setParam("kind", id);
  const setSourceId = (id: string) => setParam("source", id);

  useEffect(() => {
    getContentSources()
      .then((all) => {
        const official = all.filter((s) => s.kind !== "campaign");
        setSources(official);
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Could not load the content sources"));
  }, []);

  // The source in the address, else Core (or the first official source).
  const source =
    sources?.find((s) => s.id === params.get("source")) ?? sources?.find((s) => s.kind === "core") ?? sources?.[0] ?? null;
  const sourceId = source?.id ?? "";

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-surface p-4 shadow-sm">
        <label className="block space-y-1">
          <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Content source</span>
          <select value={sourceId} onChange={(event) => setSourceId(event.target.value)} className={inputClass}>
            {sources === null && <option value="">Loading…</option>}
            {sources?.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          This is official content: every player sees changes at once. Re-importing a rules document later replaces
          the chapters it contains, including edits made here.
        </p>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="What to edit">
          {KINDS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={kind === id}
              onClick={() => setKind(id)}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-semibold",
                kind === id ? "border-violet-500 bg-violet-600 text-white" : "border-slate-200 bg-surface text-slate-600",
              )}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {source && (
        <Suspense
          fallback={
            <div className="flex justify-center py-10 text-slate-500">
              <Spinner className="h-5 w-5" />
            </div>
          }
        >
          {kind === "rules" ? (
            <RulesTab
              key={source.id}
              scope={officialRulesScope(source.id, source.name)}
              eyebrow={source.name}
              intro={`The ${source.name} rule books everyone reads in the library. Edits keep the previous version of each changed section.`}
              fabClassName="bottom-6"
              linkSourceIds={[]}
            />
          ) : (
            <ContentTab
              key={`${source.id}-${kind}`}
              kind={kind}
              sourceId={source.id}
              eyebrow={source.name}
              emptyText={(label) => `${source.name} has no ${label} yet. Tap + to make one.`}
              fabClassName="bottom-6"
            />
          )}
        </Suspense>
      )}
    </div>
  );
}
