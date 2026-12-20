import { Link } from "react-router-dom";
import type { RuleBook, RuleSection } from "../../../models/Rules";

interface RuleContentsProps {
  book: RuleBook;
  currentChapterId: string | null;
  /** Headings of the open chapter, shown under it. */
  headings: RuleSection[];
  /** Slugs of the headings on the page being read (highlighted). */
  pageSlugs: ReadonlySet<string>;
  /** Opens the page a heading starts on. */
  onOpenHeading: (section: RuleSection) => void;
  /** Called after any link is followed (closes the mobile sheet). */
  onNavigate?: () => void;
  /** Router state for the chapter links (keeps where the reader was opened from). */
  linkState?: unknown;
  /** Chapter links replace the history entry (the reader is open on its own, left by its back button). */
  replaceLinks?: boolean;
}

/**
 * Table of contents: the book's chapters, with the open chapter's main headings nested under it; the headings on the
 * page being read are highlighted.
 */
export function RuleContents({ book, currentChapterId, headings, pageSlugs, onOpenHeading, onNavigate, linkState, replaceLinks }: RuleContentsProps) {
  const baseLevel = Math.min(...headings.map((section) => section.level));

  return (
    <nav aria-label={`${book.title} contents`}>
      <ol className="space-y-1">
        {book.chapters.map((chapter) => {
          const current = chapter.id === currentChapterId;
          return (
            <li key={chapter.id}>
              <Link
                to={`/library/books/${book.id}/chapters/${chapter.id}`}
                state={linkState}
                replace={replaceLinks}
                onClick={onNavigate}
                aria-current={current ? "page" : undefined}
                className={`flex gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${
                  current ? "bg-violet-100 font-semibold text-violet-800" : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                <span className="w-5 shrink-0 text-right tabular-nums text-slate-400">{chapter.sortOrder}</span>
                <span className="min-w-0">{chapter.title}</span>
              </Link>

              {current && headings.length > 0 && (
                <ol className="mb-2 ml-7 mt-1 space-y-0.5 border-l border-violet-200 pl-2">
                  {headings.map((section) => {
                    const onPage = pageSlugs.has(section.slug);
                    return (
                      <li key={section.id}>
                        <a
                          href={`#${section.slug}`}
                          onClick={(event) => {
                            event.preventDefault();
                            onOpenHeading(section);
                          }}
                          aria-current={onPage ? "location" : undefined}
                          className={`block truncate rounded px-1.5 py-0.5 text-xs hover:bg-slate-100 hover:text-slate-900 ${
                            onPage ? "font-semibold text-violet-800" : "text-slate-600"
                          } ${section.level > baseLevel ? "pl-4" : ""}`}
                        >
                          {section.title}
                        </a>
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
