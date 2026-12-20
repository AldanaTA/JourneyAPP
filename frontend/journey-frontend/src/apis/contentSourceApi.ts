import type { ContentSource } from "../models/ContentSource";
import { apiRequest } from "./request";

/** The content sources (core rules, books, campaigns) the user can see. */
export function getContentSources(): Promise<ContentSource[]> {
  return apiRequest("/content-sources");
}
