/**
 * Where the rules reader was opened from (the compendium, a campaign, the admin page, ...), so its back link returns
 * there instead of to the library. It travels in the router's location state: links into the reader set it, and the
 * reader passes it on when it moves between pages and chapters.
 */
export interface ReaderOrigin {
  /** Path, search, and hash of the page to go back to. */
  path: string;
}

interface OriginState {
  readerOrigin: ReaderOrigin;
}

/** Router state for a link into the reader from the page at {@code location}. */
export function readerLinkState(location: { pathname: string; search: string; hash: string }): OriginState {
  return { readerOrigin: { path: location.pathname + location.search + location.hash } };
}

/** The origin carried by a location's state, if any. */
export function readerOrigin(state: unknown): ReaderOrigin | null {
  if (state === null || typeof state !== "object" || !("readerOrigin" in state)) return null;
  const origin = (state as OriginState).readerOrigin;
  return origin && typeof origin.path === "string" && origin.path.startsWith("/") ? origin : null;
}

/** What the back link says for an origin, from the section of the app it is in. */
export function originLabel(origin: ReaderOrigin): string {
  const section = origin.path.split(/[/?#]/)[1];
  if (section === "compendium") return "Compendium";
  if (section === "characters") return "Character";
  if (section === "campaigns") return "Campaign";
  if (section === "admin") return "Admin";
  return "Back";
}
