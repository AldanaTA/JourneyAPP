import { useEffect, useState } from "react";
import { getContentSources } from "@/apis/contentSourceApi";
import { useCampaign } from "./campaignStore";

/**
 * The content sources a campaign plays with: its own content, the core rules, and the books it allows. Null
 * while the list of sources loads.
 */
export function useCampaignSourceIds(): string[] | null {
  const campaign = useCampaign();
  const [sourceIds, setSourceIds] = useState<string[] | null>(null);
  useEffect(() => {
    getContentSources()
      .then((all) => setSourceIds([campaign.id, ...all.filter((s) => s.kind === "core").map((s) => s.id), ...campaign.allowedSources.map((s) => s.id)]))
      .catch(() => setSourceIds([campaign.id]));
  }, [campaign.id, campaign.allowedSources]);
  return sourceIds;
}
