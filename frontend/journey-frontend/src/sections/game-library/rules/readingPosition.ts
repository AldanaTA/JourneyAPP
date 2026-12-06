/** Where the reader was last in each book (this browser only), so opening the book again goes back there. */
export interface ReadingPosition {
  chapterId: string;
  /** Page number, from 1. */
  page: number;
}

function storageKey(bookId: string) {
  return `journey:rules-position:${bookId}`;
}

export function loadReadingPosition(bookId: string): ReadingPosition | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey(bookId)) ?? "null") as Partial<ReadingPosition> | null;
    if (saved && typeof saved.chapterId === "string" && typeof saved.page === "number" && saved.page >= 1) {
      return { chapterId: saved.chapterId, page: Math.floor(saved.page) };
    }
  } catch {
    // Unreadable or blocked storage: start at the beginning.
  }
  return null;
}

export function saveReadingPosition(bookId: string, position: ReadingPosition) {
  try {
    window.localStorage.setItem(storageKey(bookId), JSON.stringify(position));
  } catch {
    // Storage full or blocked: the position is just not remembered.
  }
}
