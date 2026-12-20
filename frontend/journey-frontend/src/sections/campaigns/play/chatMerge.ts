import type { ChatMessage } from "@/apis/campaignApi";

/** Oldest first, like the chat shows them (the API orders by time, then id). */
function compareMessages(a: ChatMessage, b: ChatMessage): number {
  const byTime = Date.parse(a.createdAt) - Date.parse(b.createdAt);
  if (byTime !== 0) return byTime;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Merges the latest page of messages (newest first, as the API sends it) into what the chat already shows, after
 * the first load or after the live stream reconnected (it ends when the access token expires, e.g. after a while
 * without activity):
 * - the page's messages replace the shown copies (they may have been edited meanwhile);
 * - shown messages older than the page (loaded with "older") stay, and so do live ones newer than the page;
 * - a shown message within the page's span that the page lacks was deleted while the stream was down, so it goes.
 * Everything stays in time order: before, messages that had dropped out of the latest page were put after it, so old
 * messages showed up again at the bottom of the chat.
 *
 * Returns the messages, oldest first, and the cursor for loading older ones (still the shown oldest's, if the chat had
 * loaded further back than this page).
 */
export function mergeLatestPage(
  shown: ChatMessage[],
  shownNextBefore: string | null,
  page: { messages: ChatMessage[]; nextBefore: string | null },
): { messages: ChatMessage[]; nextBefore: string | null } {
  const fresh = [...page.messages].sort(compareMessages);
  if (fresh.length === 0) {
    // The chat has no messages (any shown were deleted while the stream was down).
    return { messages: [], nextBefore: null };
  }
  const freshIds = new Set(fresh.map((m) => m.id));
  const oldest = fresh[0];
  const newest = fresh[fresh.length - 1];
  // Without a cursor the page holds every message up to its newest, so nothing shown before it is older.
  const pageReachesStart = page.nextBefore === null;

  let keptOlder = false;
  const kept = shown.filter((m) => {
    if (freshIds.has(m.id)) return false;
    if (compareMessages(m, newest) > 0) return true; // arrived live after the page was read
    if (!pageReachesStart && compareMessages(m, oldest) < 0) {
      keptOlder = true; // loaded with "older"
      return true;
    }
    return false; // within the page's span but not in it: deleted
  });

  return {
    messages: [...kept, ...fresh].sort(compareMessages),
    nextBefore: keptOlder ? shownNextBefore : page.nextBefore,
  };
}
