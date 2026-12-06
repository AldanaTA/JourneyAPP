import { mergeAttributes, Node } from "@tiptap/core";
import type { Extensions } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import Placeholder from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import { ReactNodeViewRenderer } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { AssetImageView, ContentCardView } from "./richTextViews";

/** Link targets the app understands besides web addresses: [Name](creature:<id>) and the like. */
export const CONTENT_SCHEME = /^(trait|power|item|race|job|creature):[0-9a-f-]{36}$/i;
const CARD_LINE = /^\[([^\]\n]*)\]\(((?:trait|power|item|race|job|creature)):([0-9a-f-]{36})\)[ \t]*(?:\n[ \t]*(?:\n|$)|\n?$)/i;

/** A content link on its own line, which the reader shows as a card. In the editor it is a small card too. */
export const ContentCard = Node.create({
  name: "contentCard",
  group: "block",
  atom: true,
  selectable: true,

  addAttributes() {
    return { type: { default: "creature" }, id: { default: "" }, label: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "div[data-content-card]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { "data-content-card": "" })];
  },
  addNodeView() {
    // The card handles its own presses (ContentCardView): the editor must not select it or move the cursor.
    return ReactNodeViewRenderer(ContentCardView, {
      stopEvent: ({ event }) => /^(mouse|touch|pointer|click|dblclick)/.test(event.type),
    });
  },

  markdownTokenizer: {
    name: "contentCard",
    level: "block",
    start: (src: string) => src.search(/^\[[^\]\n]*\]\((?:trait|power|item|race|job|creature):/im),
    tokenize: (src: string) => {
      const match = CARD_LINE.exec(src);
      if (!match) return undefined;
      return { type: "contentCard", raw: match[0], label: match[1], entityType: match[2].toLowerCase(), id: match[3].toLowerCase() };
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode("contentCard", { type: token.entityType, id: token.id, label: token.label }),
  renderMarkdown: (node) => {
    const attrs = (node.attrs ?? {}) as { type: string; id: string; label: string };
    return `[${String(attrs.label).replace(/[[\]]/g, "")}](${attrs.type}:${attrs.id})`;
  },
});

/** Rules images are stored as asset:<id>, which the browser cannot load on its own. */
const AssetImage = Image.extend({
  addNodeView() {
    return ReactNodeViewRenderer(AssetImageView);
  },
});

/** Everything the editor understands, each written back as the same markdown the app has always stored. */
export function richTextExtensions(placeholder: string): Extensions {
  return [
    StarterKit.configure({
      code: false,
      codeBlock: false,
      underline: false,
      link: {
        openOnClick: false,
        autolink: true,
        linkOnPaste: true,
        isAllowedUri: (url, ctx) => CONTENT_SCHEME.test(url) || ctx.defaultValidate(url),
      },
    }),
    TableKit.configure({ table: { resizable: false } }),
    AssetImage.configure({ inline: true }),
    ContentCard,
    Placeholder.configure({ placeholder }),
    Markdown,
  ];
}
