/** A book of content (the core rules, a published book, or a campaign's homebrew), from /content-sources. */
export interface ContentSource {
  id: string;
  name: string;
  description: string;
  kind: "core" | "book" | "campaign";
}
