import { useEffect, useState } from "react";
import { getContentSources } from "@/apis/contentSourceApi";

/**
 * The sources content in {@code sourceId} may link to or copy from: its own and every official source (core and
 * books), never another campaign's (the API refuses those links). Null while the list loads.
 */
export function useLinkableSourceIds(sourceId: string): string[] | null {
  const [sourceIds, setSourceIds] = useState<string[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    getContentSources()
      .then((sources) => !cancelled && setSourceIds([...new Set([sourceId, ...sources.filter((s) => s.kind !== "campaign").map((s) => s.id)])]))
      .catch(() => !cancelled && setSourceIds([sourceId]));
    return () => {
      cancelled = true;
    };
  }, [sourceId]);
  return sourceIds;
}
