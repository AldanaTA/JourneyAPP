import { Spinner } from "@/components/ui/spinner";
import { CompendiumBrowser } from "../../compendium/search/CompendiumBrowser";
import { useCampaignSourceIds } from "../useCampaignSourceIds";

/**
 * The compendium during play, for storytellers (a play window) and players (the pull-out): the campaign's own
 * content, the core rules, and its allowed books, with the same tabs, search, and filters as the compendium.
 */
export default function SearchTool() {
  const sourceIds = useCampaignSourceIds();
  if (!sourceIds) {
    return (
      <div className="flex justify-center py-8 text-slate-400">
        <Spinner className="h-5 w-5" />
      </div>
    );
  }
  return <CompendiumBrowser sourceIds={sourceIds} initial="Creatures" />;
}
