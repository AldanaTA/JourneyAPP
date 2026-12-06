import { lazy, Suspense, useState } from "react";
import { NodeViewWrapper } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import { Eye, X } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RuleEntityType } from "@/models/Rules";
import { KINDS } from "@/sections/campaigns/prep/contentKinds";
import type { ContentTabKind } from "@/sections/campaigns/prep/contentKinds";
import { AuthImage } from "@/sections/game-library/rules/AuthImage";
import { ENTITY_TYPE_LABELS, parseAssetLink } from "@/sections/game-library/rules/ruleLinks";
import type { RuleEntitySelection } from "@/sections/game-library/rules/ruleLinks";
import { useLinkedEntities } from "./linkedEntities";

const RuleEntityDetails = lazy(() => import("@/sections/game-library/rules/RuleEntityCard").then((m) => ({ default: m.RuleEntityDetails })));

const PLURAL: Record<RuleEntityType, ContentTabKind> = {
  trait: "traits",
  power: "powers",
  item: "items",
  race: "races",
  job: "jobs",
  creature: "creatures",
};

/**
 * How a content card looks while writing: its type, name, and a one-line summary. Tapping it shows the full
 * details and leaves the text cursor alone; the × removes it.
 */
export function ContentCardView({ node, editor, getPos }: NodeViewProps) {
  const { type, id, label } = node.attrs as { type: RuleEntityType; id: string; label: string };
  const resolve = useLinkedEntities(`](${type}:${id})`);
  const reference = resolve(type, id);
  const [open, setOpen] = useState(false);
  const kind = KINDS[PLURAL[type]];
  const summary = reference?.entity ? kind.summary(reference.entity as never) : reference ? "No longer available" : "";

  const remove = () => {
    const pos = getPos();
    if (typeof pos === "number") editor.commands.deleteRange({ from: pos, to: pos + node.nodeSize });
  };

  return (
    <NodeViewWrapper className="my-2">
      {/* The editor ignores presses on the card (stopEvent in richTextExtensions), and pressing does not move the
          focus, so the text cursor stays where it was. */}
      <div
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        className="flex items-stretch rounded-xl border border-slate-200 bg-surface shadow-sm"
      >
        <button
          type="button"
          onClick={() => reference?.entity && setOpen(true)}
          disabled={!reference?.entity}
          title={reference?.entity ? "Show details" : undefined}
          aria-label={`Show ${label}`}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-l-xl px-3 py-2 text-left hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-transparent"
        >
          <span className="rounded-md bg-violet-100 px-1.5 py-0.5 text-[0.6875rem] font-bold uppercase tracking-wide text-violet-800">
            {ENTITY_TYPE_LABELS[type]}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-slate-900">{label}</span>
            {summary && <span className="block truncate text-xs text-slate-500">{summary}</span>}
          </span>
          {reference?.entity && <Eye size={16} className="shrink-0 text-slate-400" aria-hidden />}
        </button>
        {editor.isEditable && (
          <button
            type="button"
            onClick={remove}
            title="Remove"
            aria-label={`Remove ${label}`}
            className="cursor-pointer rounded-r-xl px-2.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
          >
            <X size={16} />
          </button>
        )}
      </div>
      {open && reference?.entity && (
        <Suspense fallback={null}>
          <RuleEntityDetails selection={reference as RuleEntitySelection} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </NodeViewWrapper>
  );
}

/** A rules image (asset:<id>) loaded through the asset endpoint, as the reader shows it. */
export function AssetImageView({ node, selected }: NodeViewProps) {
  const { src, alt } = node.attrs as { src: string; alt: string | null };
  const assetId = parseAssetLink(src);
  return (
    <NodeViewWrapper as="span" className={cn("inline-block max-w-full", selected && "rounded-xl ring-2 ring-violet-400")}>
      {assetId ? (
        <AuthImage assetId={assetId} alt={alt ?? ""} className="my-2 h-auto max-w-full rounded-xl border border-slate-200" />
      ) : (
        <img src={src} alt={alt ?? ""} className="my-2 h-auto max-w-full rounded-xl" />
      )}
    </NodeViewWrapper>
  );
}
