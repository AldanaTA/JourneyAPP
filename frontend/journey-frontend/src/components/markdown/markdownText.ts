/**
 * The words of a markdown text without its markup, for one-line previews (a note's first lines in a list):
 * "## Met the **duke**" reads "Met the duke", and a content link reads as its name.
 */
export function plainText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+\s*:?-*:?\s*$/gm, "")
    .replace(/\|/g, " ")
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])[*_](\S(?:.*?\S)?)[*_](?=[^\w*]|$)/g, "$1$2")
    .replace(/\\([\\`*_{}[\]()#+\-.!|~>])/g, "$1")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Tidies what the editor writes so text that is opened and saved again stays as it was: no blank lines from the
 * empty line the editor keeps at the end, and no escapes that plain readers of the text would see ("&gt;" for
 * ">", "snake\\_case"). Each change reads the same in markdown.
 */
export function cleanMarkdown(markdown: string): string {
  return markdown
    .replace(/^\n+/, "")
    .replace(/\s+$/, "")
    .replace(/(\S[^\n]*?)&gt;/g, (_, before: string) => `${before}>`)
    .replace(/&lt;(?![A-Za-z/!?])/g, "<")
    .replace(/&amp;(?!#?\w+;)/g, "&")
    .replace(/(\w)\\_(?=\w)/g, "$1_");
}
