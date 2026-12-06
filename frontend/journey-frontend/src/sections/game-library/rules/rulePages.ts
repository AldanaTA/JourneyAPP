import type { RuleSection } from "../../../models/Rules";

/**
 * Cuts a chapter into pages for the reader, like an ebook. Sections fill a page in reading order, so short ones share
 * it, up to about two phone screens. A section that does not fit in what is left starts the next page; one longer
 * than a page is cut between paragraphs. A table, list, or code block is never cut in half, and a heading never sits
 * alone at the bottom of a page. Sizes are rough "characters":
 * text counts its length, a compendium card or an image counts what it takes on screen.
 */

/** One section's heading (or "continued") and the part of its body on a page. */
export interface RulePagePiece {
  section: RuleSection;
  /** Markdown: the whole body, or the paragraphs of it that fit on this page. */
  body: string;
  /** True when the section started on an earlier page (its heading is not repeated). */
  continued: boolean;
}

export interface RulePage {
  pieces: RulePagePiece[];
}

/** Heading levels (from the chapter's top level down) listed in the reader's table of contents. */
export const MAIN_HEADING_DEPTH = 2;

/** A page is cut once it would pass this size (about two phone screens of text). */
const PAGE_MAX = 2400;
/** A long section fills the rest of a page with less than this on it, rather than leaving it nearly empty. */
const PAGE_MIN = 600;
/** Rough sizes of what is not plain text. */
const HEADING_SIZE = 120;
const BLOCK_GAP = 40;
const CARD_SIZE = 500;
const IMAGE_SIZE = 800;

const SOLE_ENTITY_LINK = /^\[[^\]]*\]\((trait|power|item|race|job|creature):[0-9a-f-]{36}\)$/i;
const IMAGE = /!\[[^\]]*\]\(asset:[0-9a-f-]{36}\)/gi;
const LINK_TARGET = /\]\([^)]*\)/g;

/** The section's body in blocks (paragraphs, tables, lists, ...) that can go on different pages. */
export function splitBlocks(body: string): string[] {
  const blocks: string[] = [];
  let fence: string[] | null = null;
  for (const part of body.split(/\n[ \t]*\n/)) {
    if (fence) {
      // Inside a code fence the blank lines belong to it: keep adding until it closes.
      fence.push(part);
      if (countFences(part) % 2 === 1) {
        blocks.push(fence.join("\n\n"));
        fence = null;
      }
    } else if (countFences(part) % 2 === 1) {
      fence = [part];
    } else if (part.trim() !== "") {
      blocks.push(part);
    }
  }
  if (fence) blocks.push(fence.join("\n\n"));
  return blocks;
}

function countFences(text: string): number {
  return (text.match(/^\s*(```|~~~)/gm) ?? []).length;
}

/** About how much room a block takes on screen. */
function blockSize(block: string): number {
  const trimmed = block.trim();
  if (SOLE_ENTITY_LINK.test(trimmed)) return CARD_SIZE;
  const images = trimmed.match(IMAGE)?.length ?? 0;
  const text = trimmed.replace(IMAGE, "").replace(LINK_TARGET, "]");
  return BLOCK_GAP + images * IMAGE_SIZE + text.length;
}

/** The chapter's sections (in reading order) cut into pages; none for an empty chapter. */
export function paginateChapter(sections: RuleSection[]): RulePage[] {
  if (sections.length === 0) return [];
  const pages: RulePage[] = [];
  let pieces: RulePagePiece[] = [];
  let size = 0;

  const endPage = () => {
    if (pieces.length > 0) pages.push({ pieces });
    pieces = [];
    size = 0;
  };

  for (const section of sections) {
    const blocks = splitBlocks(section.body ?? "");
    const sizes = blocks.map(blockSize);
    const total = HEADING_SIZE + sizes.reduce((sum, value) => sum + value, 0);
    // A section that does not fit in what is left of the page starts the next one rather than being cut, if it fits
    // on a page of its own; a longer one fills this page first unless the page is already well filled.
    if (pieces.length > 0 && size + total > PAGE_MAX && (total <= PAGE_MAX || size >= PAGE_MIN)) endPage();

    let taken: string[] = [];
    let continued = false;
    size += HEADING_SIZE;
    sizes.forEach((blockSizeValue, index) => {
      const rest = sizes.slice(index).reduce((sum, value) => sum + value, 0);
      // Cut between paragraphs when the page is full, unless only a little is left (it would sit alone on a page).
      const full = size + blockSizeValue > PAGE_MAX;
      const littleLeft = rest < PAGE_MIN / 2 && size + rest <= PAGE_MAX * 1.3;
      if (full && !littleLeft && (taken.length > 0 || pieces.length > 0)) {
        // With nothing of the section on this page yet, its heading moves to the next page with its text.
        if (taken.length > 0) {
          pieces.push({ section, body: taken.join("\n\n"), continued });
          continued = true;
        }
        endPage();
        taken = [];
        size = continued ? 0 : HEADING_SIZE;
      }
      taken.push(blocks[index]);
      size += blockSizeValue;
    });
    pieces.push({ section, body: taken.join("\n\n"), continued });
  }
  endPage();
  return pages;
}

/** The page where the section with this slug starts; null when no section has it. */
export function pageOfSlug(pages: RulePage[], slug: string): number | null {
  const index = pages.findIndex((page) => page.pieces.some((piece) => !piece.continued && piece.section.slug === slug));
  return index >= 0 ? index : null;
}
