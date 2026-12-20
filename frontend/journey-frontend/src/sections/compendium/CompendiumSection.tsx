import { CompendiumBrowser } from "./search/CompendiumBrowser";

/** The compendium page: every rule and piece of content, a tab per type with its search and filters. */
function CompendiumSection() {
  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-2 border-b border-slate-200 pb-3">
        <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-violet-600">Reference</p>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-3xl">Compendium</h2>
      </header>
      <CompendiumBrowser layout="page" rememberAs="journey.compendium" />
    </div>
  );
}

export default CompendiumSection;
