import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode, TouchEvent } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ChevronLeft, ChevronRight, ListTree } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { getRuleBook, getRuleChapter } from "../../../apis/rulesApi";
import type { RuleBook, RuleChapter, RuleSearchResult, RuleSection } from "../../../models/Rules";
import { ReadAloudButton } from "@/accessibility/ReadAloudButton";
import { Spinner } from "@/components/ui/spinner";
import { NoContent } from "../../compendium/components/NoContent";
import { RuleContents } from "./RuleContents";
import { originLabel, readerOrigin } from "./readerOrigin";
import type { ReaderOrigin } from "./readerOrigin";
import { RuleEntityDetails } from "./RuleEntityCard";
import { RuleMarkdown } from "./RuleMarkdown";
import { RuleSearch } from "./RuleSearch";
import { loadReadingPosition, saveReadingPosition } from "./readingPosition";
import { MAIN_HEADING_DEPTH, pageOfSlug, paginateChapter } from "./rulePages";
import type { RulePage } from "./rulePages";
import { sectionAnchorId } from "./ruleLinks";
import type { RuleEntitySelection } from "./ruleLinks";
import { lockBodyScroll } from "@/lib/bodyScrollLock";
import { ReportBugButton } from "@/sections/feedback/ReportBugButton";

type LoadState<T> = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; data: T };

/** Heading styles by section level (1 = biggest). */
const HEADING_CLASSES: Record<number, string> = {
  1: "text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl",
  2: "text-xl font-semibold tracking-tight text-slate-900",
  3: "text-lg font-semibold text-slate-900",
  4: "text-base font-semibold text-slate-900",
  5: "text-sm font-bold uppercase tracking-wide text-slate-700",
  6: "text-sm font-semibold text-slate-600",
};

/** Loads a value with an async function, re-running when the key changes; aborts stale requests. */
function useLoad<T>(key: string | null, load: (key: string, signal: AbortSignal) => Promise<T>, attempt: number) {
  const [state, setState] = useState<LoadState<T> & { key: string | null }>({ status: "loading", key });

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    load(key, controller.signal)
      .then((data) => setState({ status: "ready", data, key }))
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setState({ status: "error", message: reason instanceof Error ? reason.message : "Could not load", key });
      });
    return () => controller.abort();
  }, [key, load, attempt]);

  // A result for a previous key counts as loading, so the old chapter never flashes under a new title.
  return state.key === key ? state : ({ status: "loading", key } as const);
}

/**
 * Reader for one rulebook: table of contents, search, and the current chapter one page at a time (see rulePages),
 * rendered from Markdown with inline compendium cards. Pages turn with Previous / Next, a swipe, or the arrow keys;
 * past the last page comes the next chapter. Routes: /library/books/:bookId (opens where the reader left off) and
 * /library/books/:bookId/chapters/:chapterId, with ?page=N (or ?page=last) and an optional #section-slug, which
 * opens the page the section starts on and jumps to it.
 */
function RuleBookReader() {
  const { bookId = "", chapterId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [attempt, setAttempt] = useState(0);
  const [selection, setSelection] = useState<RuleEntitySelection | null>(null);
  const [contentsOpen, setContentsOpen] = useState(false);
  const pageRef = useRef<HTMLElement>(null);
  // Where the reader was opened from; every move inside the reader carries it along so the back link keeps it.
  const carried = location.state as unknown;
  const origin = readerOrigin(carried);
  // Opened from another page, the reader is shown on its own (no app navigation) and its back button returns there.
  // Moves inside it replace the history entry instead of adding one, so going back always lands on that page.
  const onItsOwn = origin !== null;
  const leave = useCallback(() => {
    if (!origin) return;
    // The first page of the tab (a refreshed or shared link) has nothing to go back to.
    if (location.key !== "default") navigate(-1);
    else navigate(origin.path, { replace: true });
  }, [origin, location.key, navigate]);

  const book = useLoad<RuleBook>(bookId, getRuleBook, attempt);
  const chapter = useLoad<RuleChapter>(chapterId ?? null, getRuleChapter, attempt);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const closeDetails = useCallback(() => setSelection(null), []);

  const headings = useMemo<RuleSection[]>(() => {
    if (chapter.status !== "ready") return [];
    const sections = chapter.data.sections;
    if (sections.length === 0) return [];
    const top = Math.min(...sections.map((section) => section.level));
    return sections.filter((section) => section.level < top + MAIN_HEADING_DEPTH);
  }, [chapter]);

  const pages = useMemo(() => (chapter.status === "ready" ? paginateChapter(chapter.data.sections) : []), [chapter]);

  // The page shown: the one a #slug section starts on, else ?page=, else the first.
  const slug = decodeURIComponent(location.hash.replace(/^#/, ""));
  const pageParam = new URLSearchParams(location.search).get("page");
  const slugPage = slug ? pageOfSlug(pages, slug) : null;
  const requestedPage = pageParam === "last" ? pages.length - 1 : (Number.parseInt(pageParam ?? "1", 10) || 1) - 1;
  const pageIndex = pages.length === 0 ? 0 : (slugPage ?? Math.min(Math.max(requestedPage, 0), pages.length - 1));

  const chapters = book.status === "ready" ? book.data.chapters : [];
  const index = chapters.findIndex((entry) => entry.id === chapterId);
  const previousChapter = index > 0 ? chapters[index - 1] : null;
  const nextChapter = index >= 0 && index < chapters.length - 1 ? chapters[index + 1] : null;

  /** One page on (1) or back (-1); past either end of the chapter, the next chapter or the previous one's last page. */
  const turn = useCallback(
    (direction: 1 | -1) => {
      if (chapter.status !== "ready") return;
      const target = pageIndex + direction;
      if (target >= 0 && target < pages.length) {
        navigate(`/library/books/${bookId}/chapters/${chapterId}?page=${target + 1}`, { replace: true, state: carried });
      } else if (direction > 0 && nextChapter) {
        navigate(`/library/books/${bookId}/chapters/${nextChapter.id}`, { state: carried, replace: onItsOwn });
      } else if (direction < 0 && previousChapter) {
        navigate(`/library/books/${bookId}/chapters/${previousChapter.id}?page=last`, { state: carried, replace: onItsOwn });
      }
    },
    [chapter.status, pageIndex, pages.length, navigate, bookId, chapterId, nextChapter, previousChapter, carried, onItsOwn],
  );

  /** A #slug jumps to its heading; a new chapter starts at the top; a turned page shows from its top. */
  const shownChapter = useRef<string | null>(null);
  useEffect(() => {
    // Wait for the book too: until it loads, the page (and the heading to jump to) is not on screen.
    if (chapter.status !== "ready" || book.status !== "ready") return;
    const target = slug ? document.getElementById(sectionAnchorId(slug)) : null;
    if (target) {
      target.scrollIntoView({ block: "start" });
    } else if (shownChapter.current !== chapter.data.id) {
      window.scrollTo({ top: 0 });
    } else if (pageRef.current && pageRef.current.getBoundingClientRect().top < 0) {
      pageRef.current.scrollIntoView({ block: "start" });
    }
    shownChapter.current = chapter.data.id;
  }, [chapter, book.status, slug, pageIndex]);

  // Remember the page, so opening the book again comes back here.
  useEffect(() => {
    if (chapter.status === "ready" && pages.length > 0) {
      saveReadingPosition(bookId, { chapterId: chapter.data.id, page: pageIndex + 1 });
    }
  }, [bookId, chapter, pages.length, pageIndex]);

  // Arrow keys turn pages, unless typing or a dialog (contents, a card's details) is open.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (document.querySelector('[role="dialog"]')) return;
      event.preventDefault();
      turn(event.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [turn]);

  const swipe = useSwipe(turn);

  const openSearchResult = useCallback(
    (result: RuleSearchResult) => {
      navigate(`/library/books/${result.bookId ?? bookId}/chapters/${result.chapterId}#${result.slug}`, { state: carried, replace: onItsOwn });
    },
    [navigate, bookId, carried, onItsOwn],
  );

  const openHeading = useCallback(
    (section: RuleSection) => {
      setContentsOpen(false);
      // Already at this heading's address: the page is shown, so only scroll back to it.
      if (slug === section.slug) document.getElementById(sectionAnchorId(section.slug))?.scrollIntoView({ block: "start" });
      else navigate(`/library/books/${bookId}/chapters/${chapterId}#${section.slug}`, { replace: true, state: carried });
    },
    [navigate, bookId, chapterId, slug, carried],
  );

  const bar = origin ? <ReaderBar origin={origin} title={book.status === "ready" ? book.data.title : null} onLeave={leave} /> : null;

  if (book.status === "loading") {
    return (
      <div className="space-y-5">
        {bar}
        <LoadingPanel message="Loading book…" />
      </div>
    );
  }
  if (book.status === "error") {
    return (
      <div className="space-y-5">
        {bar}
        <ErrorPanel message={book.message} onRetry={retry} />
      </div>
    );
  }

  if (!chapterId) {
    if (chapters.length === 0) {
      return (
        <div className="space-y-5">
          {bar ?? <BackToLibrary />}
          <NoContent message="This book has no chapters yet" hint="Import its chapters with the rules importer." />
        </div>
      );
    }
    // Back where the reader left off, if that chapter is still in the book.
    const saved = loadReadingPosition(bookId);
    const resume = saved && chapters.some((entry) => entry.id === saved.chapterId) ? saved : null;
    return (
      <Navigate
        to={resume ? `/library/books/${bookId}/chapters/${resume.chapterId}?page=${resume.page}` : `/library/books/${bookId}/chapters/${chapters[0].id}`}
        replace
        state={carried}
      />
    );
  }

  const summary = index >= 0 ? chapters[index] : null;
  const page = pages[pageIndex] ?? null;
  const pageSlugs = new Set(page ? page.pieces.filter((piece) => !piece.continued).map((piece) => piece.section.slug) : []);

  const contents = (
    <RuleContents
      book={book.data}
      currentChapterId={chapterId}
      headings={headings}
      pageSlugs={pageSlugs}
      onOpenHeading={openHeading}
      onNavigate={() => setContentsOpen(false)}
      linkState={carried}
      replaceLinks={onItsOwn}
    />
  );

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-3 border-b border-slate-200 pb-3">
        {bar ?? <BackToLibrary />}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-violet-600">{book.data.title}</p>
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl">
              {summary ? `${summary.sortOrder}. ${summary.title}` : chapter.status === "ready" ? chapter.data.title : "Chapter"}
            </h2>
          </div>
          <div className="flex gap-2">
            {chapter.status === "ready" && page && (
              <ReadAloudButton
                title={pages.length > 1 ? `${chapter.data.title}, page ${pageIndex + 1}` : chapter.data.title}
                target={() => document.getElementById("chapter-text")}
                className="[&_button]:rounded-xl [&_button]:shadow-sm"
              />
            )}
            <button
              type="button"
              onClick={() => setContentsOpen(true)}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-surface px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 md:hidden"
            >
              <ListTree size={16} /> Contents
            </button>
          </div>
        </div>
        <RuleSearch bookId={bookId} onSelect={openSearchResult} />
      </header>

      <div className="grid gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="hidden md:block">
          <div className={`sticky ${onItsOwn ? "top-20 max-h-[calc(100dvh-6rem)]" : "top-4 max-h-[calc(100dvh-2rem)]"} overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-3 shadow-sm`}>
            <p className="mb-2 px-2 text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-slate-500">Contents</p>
            {contents}
          </div>
        </aside>

        <section
          ref={pageRef}
          aria-label="Chapter"
          className={`min-w-0 ${onItsOwn ? "scroll-mt-20" : "scroll-mt-4"} rounded-2xl border border-slate-200 bg-surface shadow-sm`}
          {...swipe}
        >
          <div className="p-4 md:p-6">
            {chapter.status === "loading" && <LoadingPanel message="Loading chapter…" />}
            {chapter.status === "error" && <ErrorPanel message={chapter.message} onRetry={retry} />}
            {chapter.status === "ready" &&
              (page ? (
                <PageBody key={`${chapter.data.id}-${pageIndex}`} chapter={chapter.data} page={page} onOpenEntity={setSelection} />
              ) : (
                <NoContent message="This chapter is empty" />
              ))}
          </div>

          <PageNav
            pageIndex={pageIndex}
            pageCount={chapter.status === "ready" ? pages.length : 0}
            previousChapter={previousChapter?.title ?? null}
            nextChapter={nextChapter?.title ?? null}
            onTurn={turn}
          />
        </section>
      </div>

      {contentsOpen && <ContentsSheet onClose={() => setContentsOpen(false)}>{contents}</ContentsSheet>}
      <RuleEntityDetails selection={selection} onClose={closeDetails} />
    </div>
  );
}

/** Touch handlers that turn the page on a sideways swipe (not one that scrolls a wide table, or selects text). */
function useSwipe(onSwipe: (direction: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);

  const onTouchStart = useCallback((event: TouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    start.current =
      event.touches.length === 1 && !scrollsSideways(event.target, event.currentTarget) ? { x: touch.clientX, y: touch.clientY } : null;
  }, []);

  const onTouchEnd = useCallback(
    (event: TouchEvent<HTMLElement>) => {
      const from = start.current;
      start.current = null;
      if (!from || window.getSelection()?.toString()) return;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
    },
    [onSwipe],
  );

  const onTouchCancel = useCallback(() => {
    start.current = null;
  }, []);

  return { onTouchStart, onTouchEnd, onTouchCancel };
}

/** A sideways swipe of at least this many pixels turns the page. */
const SWIPE_DISTANCE = 60;

/** True when the touch is on something that scrolls sideways itself (a wide table), up to the page. */
function scrollsSideways(target: EventTarget, page: Element): boolean {
  for (let element = target instanceof Element ? target : null; element && element !== page; element = element.parentElement) {
    if (element.scrollWidth > element.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(element).overflowX)) return true;
  }
  return false;
}

/** One page of a chapter: its sections (or parts of them) in reading order, each under its heading (anchored by slug). */
function PageBody({ chapter, page, onOpenEntity }: { chapter: RuleChapter; page: RulePage; onOpenEntity: (selection: RuleEntitySelection) => void }) {
  return (
    <article id="chapter-text">
      {page.pieces.map((piece, position) => {
        const { section } = piece;
        const level = Math.min(Math.max(section.level, 1), 6);
        // The page title is the <h2>, so section headings start at <h3>.
        const Heading = `h${Math.min(level + 2, 6)}` as "h3" | "h4" | "h5" | "h6";
        return (
          <section
            key={`${section.id}-${piece.continued ? "continued" : "start"}`}
            id={piece.continued ? undefined : sectionAnchorId(section.slug)}
            className="scroll-mt-24"
          >
            {piece.continued ? (
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{section.title} · continued</p>
            ) : (
              <Heading className={`${HEADING_CLASSES[level]} ${position === 0 ? "mt-0" : level <= 2 ? "mt-8" : "mt-6"} mb-2`}>
                {section.title}
              </Heading>
            )}
            {piece.body && <RuleMarkdown body={piece.body} chapter={chapter} onOpenEntity={onOpenEntity} />}
          </section>
        );
      })}
    </article>
  );
}

/**
 * Turns pages: Previous / Next (the chapter before or after at either end), "Page 3 of 12", and a progress bar.
 * It stays at the bottom of the screen while a long page scrolls.
 */
function PageNav({
  pageIndex,
  pageCount,
  previousChapter,
  nextChapter,
  onTurn,
}: {
  pageIndex: number;
  /** 0 while the chapter loads. */
  pageCount: number;
  previousChapter: string | null;
  nextChapter: string | null;
  onTurn: (direction: 1 | -1) => void;
}) {
  const atStart = pageIndex <= 0;
  const atEnd = pageIndex >= pageCount - 1;
  const previousLabel = !atStart ? "Previous" : previousChapter;
  const nextLabel = !atEnd ? "Next" : nextChapter;
  const buttonClass =
    "flex min-w-0 max-w-[40%] items-center gap-1 rounded-xl px-2.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:invisible";

  return (
    <nav
      aria-label="Pages"
      className="sticky bottom-0 z-10 rounded-b-2xl border-t border-slate-200 bg-surface px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 md:px-4"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onTurn(-1)}
          disabled={pageCount === 0 || !previousLabel}
          aria-label={!atStart ? "Previous page" : previousChapter ? `Previous chapter: ${previousChapter}` : "Previous page"}
          className={buttonClass}
        >
          <ChevronLeft size={18} className="shrink-0" />
          <span className="truncate">{previousLabel}</span>
        </button>
        {pageCount > 0 && (
          <div className="min-w-0 flex-1 text-center" aria-live="polite">
            <span className="text-xs font-medium tabular-nums text-slate-500">
              Page {pageIndex + 1} of {pageCount}
            </span>
            <div className="mx-auto mt-1 h-1 max-w-32 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
              <div className="h-full rounded-full bg-violet-500 transition-[width]" style={{ width: `${((pageIndex + 1) / pageCount) * 100}%` }} />
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={() => onTurn(1)}
          disabled={pageCount === 0 || !nextLabel}
          aria-label={!atEnd ? "Next page" : nextChapter ? `Next chapter: ${nextChapter}` : "Next page"}
          className={`${buttonClass} justify-end`}
        >
          <span className="truncate">{nextLabel}</span>
          <ChevronRight size={18} className="shrink-0" />
        </button>
      </div>
    </nav>
  );
}

function BackToLibrary() {
  return (
    <Link to="/library" className="flex w-fit items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-800">
      <ArrowLeft size={16} /> Library
    </Link>
  );
}

/**
 * Top bar of the reader when it is open on its own (from the compendium, a campaign, ...), in place of the app's
 * navigation: back to that page, the book's title, and the bug report button the app bar would have had.
 */
function ReaderBar({ origin, title, onLeave }: { origin: ReaderOrigin; title: string | null; onLeave: () => void }) {
  return (
    <div className="sticky top-0 z-30 -mx-4 -mt-5 flex items-center gap-2 bg-header px-3 py-2.5 text-white sm:-mx-6 sm:-mt-6 lg:mx-0 lg:mt-0 lg:rounded-2xl">
      <button
        type="button"
        onClick={onLeave}
        className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-semibold hover:bg-white/10"
      >
        <ArrowLeft size={17} /> {originLabel(origin)}
      </button>
      <div className="min-w-0 flex-1 truncate text-sm font-semibold text-white/80">{title}</div>
      <ReportBugButton />
    </div>
  );
}

function LoadingPanel({ message }: { message: string }) {
  return (
    <div className="flex min-h-[180px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
      <div className="flex items-center gap-2">
        <Spinner className="h-5 w-5" />
        <span>{message}</span>
      </div>
    </div>
  );
}

function ErrorPanel({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
      <p>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-lg border border-red-300 bg-surface px-3 py-1.5 font-medium hover:bg-red-100"
      >
        Try again
      </button>
    </div>
  );
}

/** Bottom sheet holding the contents on phones; fixed height like the compendium sheets. */
function ContentsSheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const unlockScroll = lockBodyScroll();
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      unlockScroll();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Contents"
        className="h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl border border-slate-200 bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" />
        <p className="mb-2 px-2 text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-slate-500">Contents</p>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export default RuleBookReader;
