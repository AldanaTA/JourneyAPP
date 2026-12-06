import { lazy, memo, Suspense, useState } from "react";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import type { RuleAsset, RuleEntityType } from "@/models/Rules";
import { AuthImage } from "@/sections/game-library/rules/AuthImage";
import { isRuleScheme, parseAssetLink, parseEntityLink } from "@/sections/game-library/rules/ruleLinks";
import type { RuleEntityRef, RuleEntitySelection } from "@/sections/game-library/rules/ruleLinks";
import { loadLinkedEntity, useLinkedEntities } from "./linkedEntities";
import type { EntityResolver } from "./linkedEntities";

const RuleEntityCard = lazy(() => import("@/sections/game-library/rules/RuleEntityCard").then((m) => ({ default: m.RuleEntityCard })));
const RuleEntityDetails = lazy(() => import("@/sections/game-library/rules/RuleEntityCard").then((m) => ({ default: m.RuleEntityDetails })));

export type MarkdownVariant = "note" | "reader";

export interface MarkdownProps {
  body: string;
  /**
   * "note": compact text for notes and small windows. "reader": the rules reader's larger type, tables and
   * quotes.
   */
  variant?: MarkdownVariant;
  /** Where link targets come from (the rules reader passes its chapter's); by default they are fetched. */
  resolve?: EntityResolver;
  /** Images' stored sizes and alt text, by asset id (the rules reader's chapter). */
  assets?: Record<string, RuleAsset>;
  /** Opens an entity's details; by default this component shows them itself. */
  onOpenEntity?: (selection: RuleEntitySelection) => void;
}

/** Minimal shape of the hast nodes react-markdown passes to components. */
interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

/** Keeps the trait:/power:/.../asset: links; every other URL goes through react-markdown's safe filter. */
function urlTransform(url: string): string {
  return isRuleScheme(url) ? url : defaultUrlTransform(url);
}

/** Plain text of a hast node, used for the link label of a card. */
function textOf(node: HastNode): string {
  if (node.type === "text") return node.value ?? "";
  return (node.children ?? []).map(textOf).join("");
}

/** When a paragraph holds nothing but one entity link, returns that link node (it renders as a card). */
function soleEntityLink(node: HastNode | undefined): HastNode | null {
  const children = (node?.children ?? []).filter((child) => !(child.type === "text" && !child.value?.trim()));
  if (children.length !== 1) return null;
  const [child] = children;
  if (child.type !== "element" || child.tagName !== "a") return null;
  return parseEntityLink(String(child.properties?.href ?? "")) ? child : null;
}

const NOTE_CLASS =
  "space-y-2 text-sm text-slate-800 [&_a]:text-violet-700 [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-slate-300 " +
  "[&_blockquote]:pl-3 [&_blockquote]:text-slate-600 [&_code]:rounded [&_code]:bg-slate-100 [&_code]:px-1 [&_h1]:text-lg " +
  "[&_h1]:font-semibold [&_h2]:text-base [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 " +
  "[&_table]:text-xs [&_td]:border [&_td]:px-2 [&_th]:border [&_th]:px-2 [&_ul]:list-disc [&_ul]:pl-5";

/** The rules reader's typography (headings come from the chapter's sections, so only the body is styled). */
const READER_COMPONENTS: Components = {
  ul: ({ children }) => <ul className="my-3 list-disc space-y-1 pl-6 text-slate-700 marker:text-violet-400">{children}</ul>,
  ol: ({ children }) => <ol className="my-3 list-decimal space-y-1 pl-6 text-slate-700 marker:text-violet-500">{children}</ol>,
  li: ({ children }) => <li className="leading-7 [&>ul]:my-1 [&>ol]:my-1">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
  h1: ({ children }) => <h3 className="mt-5 mb-2 text-xl font-semibold text-slate-900">{children}</h3>,
  h2: ({ children }) => <h4 className="mt-4 mb-2 text-lg font-semibold text-slate-900">{children}</h4>,
  h3: ({ children }) => <h5 className="mt-3 mb-1 text-base font-semibold text-slate-900">{children}</h5>,
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-l-4 border-violet-200 bg-violet-50/60 px-4 py-2 text-slate-700">{children}</blockquote>
  ),
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto rounded-xl border border-slate-200">
      <table className="w-full border-collapse text-left text-sm">{children}</table>
    </div>
  ),
  thead: ({ children }) => <thead className="bg-slate-100 text-slate-900">{children}</thead>,
  th: ({ children }) => <th className="border-b border-slate-200 px-3 py-2 font-semibold">{children}</th>,
  td: ({ children }) => <td className="border-t border-slate-100 px-3 py-2 align-top text-slate-700">{children}</td>,
  hr: () => <hr className="my-6 border-slate-200" />,
};

/**
 * Markdown for everything people write in the app: player and storyteller notes, and rules chapters. Content
 * links ([Name](creature:id) and the like) on their own line become the compendium's cards; inside a sentence
 * they are links. Either opens the full details. Images are loaded from the asset endpoint.
 */
export const Markdown = memo(function Markdown({ body, variant = "note", resolve, assets, onOpenEntity }: MarkdownProps) {
  const fetched = useLinkedEntities(body, !resolve);
  const lookup = resolve ?? fetched;
  const [selection, setSelection] = useState<RuleEntitySelection | null>(null);
  const open = onOpenEntity ?? setSelection;
  const reader = variant === "reader";

  /** Opens a link's details; one tapped before it finished loading opens once it has. */
  const openRef = (type: RuleEntityType, id: string, reference: RuleEntityRef | undefined) => {
    if (reference) {
      if (reference.entity) open(reference as RuleEntitySelection);
      return;
    }
    void loadLinkedEntity(type, id).then((loaded) => loaded.entity && open(loaded as RuleEntitySelection));
  };

  const components: Components = {
    ...(reader ? READER_COMPONENTS : {}),
    p({ node, children }) {
      const link = soleEntityLink(node as HastNode | undefined);
      if (link) {
        const target = parseEntityLink(String(link.properties?.href))!;
        const reference = lookup(target.type, target.id);
        const label = textOf(link);
        const placeholder = <p className="my-2 rounded-xl border border-dashed border-slate-200 px-3 py-2 text-sm text-slate-500">{label}</p>;
        if (!reference) return placeholder;
        return (
          <Suspense fallback={placeholder}>
            <div className={reader ? undefined : "my-2"}>
              <RuleEntityCard reference={reference} label={label} onOpen={open} />
            </div>
          </Suspense>
        );
      }
      return reader ? <p className="my-3 leading-7 text-slate-700">{children}</p> : <p>{children}</p>;
    },
    a({ href, children }) {
      const target = parseEntityLink(href);
      if (target) {
        const reference = lookup(target.type, target.id);
        if (reference && !reference.entity) return <span className="text-slate-500">{children}</span>;
        return (
          <button
            type="button"
            onClick={() => openRef(target.type, target.id, reference)}
            className="font-medium text-violet-700 underline decoration-violet-300 underline-offset-2 hover:text-violet-900"
          >
            {children}
          </button>
        );
      }
      return (
        <a href={href} target="_blank" rel="noreferrer noopener" className="text-violet-700 underline underline-offset-2">
          {children}
        </a>
      );
    },
    img({ src, alt }) {
      const assetId = parseAssetLink(typeof src === "string" ? src : null);
      if (!assetId) return null;
      const asset = assets?.[assetId];
      return (
        <AuthImage
          assetId={assetId}
          alt={asset?.altText ?? alt ?? ""}
          width={asset?.width ?? undefined}
          height={asset?.height ?? undefined}
          className="my-4 h-auto max-w-full rounded-xl border border-slate-200 shadow-sm"
        />
      );
    },
  };

  const content = (
    <ReactMarkdown remarkPlugins={[remarkGfm]} urlTransform={urlTransform} components={components}>
      {body}
    </ReactMarkdown>
  );
  return (
    <>
      {reader ? content : <div className={NOTE_CLASS}>{content}</div>}
      {!onOpenEntity && selection && (
        <Suspense fallback={null}>
          <RuleEntityDetails selection={selection} onClose={() => setSelection(null)} />
        </Suspense>
      )}
    </>
  );
});
