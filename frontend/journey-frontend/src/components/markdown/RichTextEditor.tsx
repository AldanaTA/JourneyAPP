import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { NodeSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import type { Editor } from "@tiptap/react";
import {
  Bold, Columns3, Heading1, Heading2, Heading3, Italic, Link2, List, ListOrdered, Quote, Redo2, Rows3, Strikethrough, Table, Trash2, Undo2,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ContentLink } from "./ContentLinkPicker";
import { parseEntityLink } from "@/sections/game-library/rules/ruleLinks";
import type { RuleEntitySelection } from "@/sections/game-library/rules/ruleLinks";
import { loadLinkedEntity } from "./linkedEntities";
import { cleanMarkdown } from "./markdownText";
import { richTextExtensions } from "./richTextExtensions";
import "./richText.css";

const ContentLinkPicker = lazy(() => import("./ContentLinkPicker"));
const RuleEntityDetails = lazy(() => import("@/sections/game-library/rules/RuleEntityCard").then((m) => ({ default: m.RuleEntityDetails })));

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = IS_MAC ? "⌘" : "Ctrl+";

/**
 * The app's text editor: headings, bold, italic, lists, quotes, and tables look as they will read, with no
 * markup to learn. It stores markdown, so everything already written (and the rules reader) keeps working.
 * With {@code linkSourceIds}, "Link content" adds creatures, traits, items, and so on (storytellers and admins).
 */
export function RichTextEditor({
  value,
  onChange,
  label,
  placeholder = "Start writing…",
  minHeight = 160,
  fill = false,
  linkSourceIds,
  tables = false,
}: {
  /** Markdown. */
  value: string;
  onChange: (markdown: string) => void;
  /** The editor's accessible name. */
  label: string;
  placeholder?: string;
  /** Smallest height in px of the writing area. */
  minHeight?: number;
  /** Grow to fill a flex column (e.g. a tall dialog). */
  fill?: boolean;
  /** Content sources to link from; leave out to hide "Link content" ([] = everything the writer can read). */
  linkSourceIds?: string[];
  /** Show the table buttons (rules chapters). Tables already in the text are kept either way. */
  tables?: boolean;
}) {
  // The markdown this editor last produced or loaded, to tell our own changes from new text arriving from outside.
  const known = useRef(value);
  const [picking, setPicking] = useState(false);
  const [details, setDetails] = useState<RuleEntitySelection | null>(null);

  const editor = useEditor({
    extensions: richTextExtensions(placeholder),
    content: value,
    contentType: "markdown",
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: { "aria-label": label, "aria-multiline": "true", role: "textbox", class: "rich-text-content" },
      handleDOMEvents: {
        // Tapping a linked name (creature, trait, …) shows its details instead of moving the cursor there.
        mousedown: (_view, event) => {
          const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
          const target = parseEntityLink(link?.getAttribute("href"));
          if (!target || event.button !== 0) return false;
          event.preventDefault();
          void loadLinkedEntity(target.type, target.id).then((reference) => reference.entity && setDetails(reference as RuleEntitySelection));
          return true;
        },
      },
    },
    onUpdate: ({ editor: e }) => {
      const markdown = cleanMarkdown(e.getMarkdown());
      known.current = markdown;
      onChange(markdown);
    },
  });

  // Text replaced from outside (a note finished loading, a chapter was saved and came back from the server).
  useEffect(() => {
    if (!editor || value === known.current) return;
    known.current = value;
    editor.commands.setContent(value, { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  return (
    <div
      className={cn(
        "rich-text flex flex-col rounded-xl border border-slate-200 bg-surface focus-within:border-violet-400 focus-within:ring-2 focus-within:ring-violet-100",
        fill && "min-h-0 flex-1",
      )}
    >
      {editor && <Toolbar editor={editor} tables={tables} onLink={linkSourceIds ? () => setPicking(true) : undefined} />}
      <EditorContent
        editor={editor}
        className={cn("cursor-text px-3 py-2", fill ? "min-h-0 flex-1 overflow-y-auto" : "")}
        style={{ minHeight }}
        onClick={(e) => {
          // A click on the empty space under the text still puts the cursor in.
          if (e.target === e.currentTarget) editor?.commands.focus("end");
        }}
      />
      {details && (
        <Suspense fallback={null}>
          <RuleEntityDetails selection={details} onClose={() => setDetails(null)} />
        </Suspense>
      )}
      {picking && linkSourceIds && editor && (
        <Suspense fallback={null}>
          <ContentLinkPicker
            sourceIds={linkSourceIds}
            defaultAsCards={editor.state.selection.$from.parent.textContent.trim() === ""}
            onPick={(links, asCards) => insertLinks(editor, links, asCards)}
            onClose={() => setPicking(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

/** Cards go in as blocks after the current paragraph; inline links go in at the cursor, separated by commas. */
function insertLinks(editor: Editor, links: ContentLink[], asCards: boolean) {
  const chain = editor.chain().focus();
  if (asCards) {
    chain.insertContent(links.map((l) => ({ type: "contentCard", attrs: { type: l.type, id: l.id, label: l.name } }))).run();
    // The last card is left selected, so typing would replace it: carry on writing on the line under it instead.
    const selection = editor.state.selection;
    if (selection instanceof NodeSelection) {
      const after = selection.to;
      const next = editor.state.doc.nodeAt(after);
      if (next?.type.name === "paragraph" && next.content.size === 0) editor.chain().focus().setTextSelection(after + 1).run();
      else editor.chain().focus().insertContentAt(after, { type: "paragraph" }).setTextSelection(after + 1).run();
    }
    return;
  }
  const { from, to } = editor.state.selection;
  const selected = editor.state.doc.textBetween(from, to, " ").trim();
  if (links.length === 1 && selected) {
    chain.extendMarkRange("link").setLink({ href: `${links[0].type}:${links[0].id}` }).run();
    return;
  }
  const content = links.flatMap((l, i) => [
    ...(i > 0 ? [{ type: "text", text: ", " }] : []),
    { type: "text", text: l.name, marks: [{ type: "link", attrs: { href: `${l.type}:${l.id}` } }] },
  ]);
  chain.insertContent(content).unsetMark("link").insertContent(" ").run();
}

function Toolbar({ editor, tables, onLink }: { editor: Editor; tables: boolean; onLink?: () => void }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      inTable: e.isActive("table"),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const run = (fn: (c: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>) => fn(editor.chain().focus()).run();

  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b border-slate-200 px-1.5 py-1" role="toolbar" aria-label="Formatting">
      <Tool title="Heading" icon={Heading1} active={state.h1} onClick={() => run((c) => c.toggleHeading({ level: 1 }))} />
      <Tool title="Subheading" icon={Heading2} active={state.h2} onClick={() => run((c) => c.toggleHeading({ level: 2 }))} />
      <Tool title="Small heading" icon={Heading3} active={state.h3} onClick={() => run((c) => c.toggleHeading({ level: 3 }))} />
      <Divider />
      <Tool title={`Bold (${MOD}B)`} icon={Bold} active={state.bold} onClick={() => run((c) => c.toggleBold())} />
      <Tool title={`Italic (${MOD}I)`} icon={Italic} active={state.italic} onClick={() => run((c) => c.toggleItalic())} />
      <Tool title="Strikethrough" icon={Strikethrough} active={state.strike} onClick={() => run((c) => c.toggleStrike())} />
      <Divider />
      <Tool title="Bulleted list" icon={List} active={state.bullet} onClick={() => run((c) => c.toggleBulletList())} />
      <Tool title="Numbered list" icon={ListOrdered} active={state.ordered} onClick={() => run((c) => c.toggleOrderedList())} />
      <Tool title="Quote" icon={Quote} active={state.quote} onClick={() => run((c) => c.toggleBlockquote())} />
      {tables && (
        <>
          <Divider />
          {state.inTable ? (
            <>
              <Tool title="Add a row" icon={Rows3} onClick={() => run((c) => c.addRowAfter())} />
              <Tool title="Add a column" icon={Columns3} onClick={() => run((c) => c.addColumnAfter())} />
              <Tool title="Delete the table" icon={Trash2} onClick={() => run((c) => c.deleteTable())} />
            </>
          ) : (
            <Tool title="Insert a table" icon={Table} onClick={() => run((c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }))} />
          )}
        </>
      )}
      {onLink && (
        <>
          <Divider />
          <Tool title="Link content (creatures, traits, items…)" icon={Link2} onClick={onLink}>
            <span className="hidden text-xs font-semibold sm:inline">Link content</span>
          </Tool>
        </>
      )}
      <span className="ml-auto flex">
        <Tool title={`Undo (${MOD}Z)`} icon={Undo2} disabled={!state.canUndo} onClick={() => run((c) => c.undo())} />
        <Tool title={`Redo (${MOD}${IS_MAC ? "⇧Z" : "Y"})`} icon={Redo2} disabled={!state.canRedo} onClick={() => run((c) => c.redo())} />
      </span>
    </div>
  );
}

function Divider() {
  return <span className="mx-0.5 h-5 w-px shrink-0 bg-slate-200" aria-hidden />;
}

/** A toolbar button. Pressing it does not take focus from the text, so the selection stays. */
function Tool({ title, icon: Icon, active = false, disabled = false, onClick, children }: {
  title: string;
  icon: LucideIcon;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={children ? undefined : title}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-md px-1.5 disabled:opacity-35",
        active ? "bg-violet-100 text-violet-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
      )}
    >
      <Icon size={16} />
      {children}
    </button>
  );
}
