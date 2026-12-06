import { CompendiumBrowser } from "@/sections/compendium/search/CompendiumBrowser";
import { useSearchSourceIds } from "./referenceStore";
import { Modal } from "./ui";

/**
 * Look things up while building a character (e.g. the creatures an Animal Companion can be): the compendium,
 * limited to the core rules and the character's chosen sources.
 */
export default function LookupModal({ onClose }: { onClose: () => void }) {
  const sourceIds = useSearchSourceIds();
  return (
    <Modal title="Look up" subtitle="Rules, races, powers, traits, jobs, items, and creatures" onClose={onClose} wide tall>
      <CompendiumBrowser sourceIds={sourceIds} />
    </Modal>
  );
}
