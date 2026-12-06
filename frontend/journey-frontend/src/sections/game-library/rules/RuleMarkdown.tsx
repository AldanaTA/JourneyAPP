import { memo, useCallback } from "react";
import { Markdown } from "@/components/markdown/Markdown";
import type { RuleChapter, RuleEntityType } from "../../../models/Rules";
import { resolveEntity } from "./ruleLinks";
import type { RuleEntitySelection } from "./ruleLinks";

interface RuleMarkdownProps {
  /** A section body (Markdown with entity and asset links). */
  body: string;
  chapter: RuleChapter;
  onOpenEntity: (selection: RuleEntitySelection) => void;
}

/**
 * Renders one rules section body with the shared markdown, taking link targets and images from the chapter
 * (the server sends everything a chapter links to with it).
 */
export const RuleMarkdown = memo(function RuleMarkdown({ body, chapter, onOpenEntity }: RuleMarkdownProps) {
  const resolve = useCallback((type: RuleEntityType, id: string) => resolveEntity(chapter, type, id), [chapter]);
  return <Markdown body={body} variant="reader" resolve={resolve} assets={chapter.assets} onOpenEntity={onOpenEntity} />;
});
