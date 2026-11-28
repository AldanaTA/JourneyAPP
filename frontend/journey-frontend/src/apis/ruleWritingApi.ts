import { authorizedFetch, errorMessage } from "../auth/session";
import type { RuleBook, RuleChapter } from "../models/Rules";

/**
 * Writing rule books and chapters for one content source. The same operations exist for a campaign (its
 * storytellers) and for an official source like Core or Calthora (admins); {@link RulesScope.base} picks which.
 */
export interface RulesScope {
  /** The content source whose rules these are. */
  sourceId: string;
  /** Its name, as chapters report it (contentSourceName), to tell its own chapters from included ones. */
  sourceName: string;
  /** API path for this source's rules: /campaigns/<id>/rules or /rules/sources/<id>. */
  base: string;
}

export const campaignRulesScope = (campaignId: string, campaignName: string): RulesScope => ({
  sourceId: campaignId,
  sourceName: campaignName,
  base: `/campaigns/${encodeURIComponent(campaignId)}/rules`,
});

export const officialRulesScope = (sourceId: string, sourceName: string): RulesScope => ({
  sourceId,
  sourceName,
  base: `/rules/sources/${encodeURIComponent(sourceId)}`,
});

async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await authorizedFetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(await errorMessage(response));
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const listBooks = (s: RulesScope) => request<RuleBook[]>(`${s.base}/books`);
export const createBook = (s: RulesScope, title: string, description: string) =>
  request<RuleBook>(`${s.base}/books`, "POST", { title, description });
export const updateBook = (s: RulesScope, bookId: string, body: { title?: string; description?: string }) =>
  request<RuleBook>(`${s.base}/books/${bookId}`, "PATCH", body);
export const deleteBook = (s: RulesScope, bookId: string) => request<void>(`${s.base}/books/${bookId}`, "DELETE");
export const addChapter = (s: RulesScope, bookId: string, body: { title?: string; chapter_id?: string }) =>
  request<RuleBook>(`${s.base}/books/${bookId}/chapters`, "POST", body);
export const removeChapter = (s: RulesScope, bookId: string, chapterId: string) =>
  request<RuleBook>(`${s.base}/books/${bookId}/chapters/${chapterId}`, "DELETE");
export const reorderChapters = (s: RulesScope, bookId: string, chapterIds: string[]) =>
  request<RuleBook>(`${s.base}/books/${bookId}/chapter-order`, "PUT", { chapter_ids: chapterIds });
export const saveChapter = (
  s: RulesScope,
  chapterId: string,
  body: { title?: string; description?: string; sections: { id?: string; title: string; level: number; body: string }[] },
) => request<RuleChapter>(`${s.base}/chapters/${chapterId}`, "PUT", body);
