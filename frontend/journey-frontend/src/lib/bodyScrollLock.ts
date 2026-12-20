/**
 * Stops the page behind an open dialog or sheet from scrolling. Every open overlay holds its own lock, and the page
 * scrolls again only when the last one is released, whatever order they close in. Each overlay used to save and put
 * back body.style.overflow itself; when two overlapped (a rule section, then a card opened inside it) they could put
 * back each other's "hidden", leaving the next page unable to scroll.
 */
let holders = 0;
let savedOverflow = "";

/** Locks page scrolling; returns the release (safe to call more than once). */
export function lockBodyScroll(): () => void {
  if (holders === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
  }
  holders++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holders--;
    if (holders === 0) document.body.style.overflow = savedOverflow;
  };
}
