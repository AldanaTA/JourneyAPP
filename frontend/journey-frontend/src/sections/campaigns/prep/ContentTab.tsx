import { lazy, Suspense, useMemo, useState } from "react";
import { ContentSearch } from "../../compendium/search/ContentSearch";
import { Fab } from "../../characters/editor/ui";
import type { ContentTabKind } from "./contentKinds";
import { KINDS } from "./contentKinds";

const FORMS = {
  traits: lazy(() => import("../forms/TraitForm")),
  powers: lazy(() => import("../forms/PowerForm")),
  items: lazy(() => import("../forms/ItemForm")),
  creatures: lazy(() => import("../forms/CreatureForm")),
  races: lazy(() => import("../forms/RaceForm")),
  jobs: lazy(() => import("../forms/JobForm")),
};

interface Entry {
  id: string;
}

/**
 * One kind of a content source's own content (a campaign's, or an official source's for admins): the same search,
 * filters, and cards as the compendium, limited to this source; tapping a card edits it, and + makes more.
 */
export default function ContentTab({
  kind,
  sourceId,
  eyebrow,
  emptyText,
  fabClassName = "bottom-24",
}: {
  kind: ContentTabKind;
  sourceId: string;
  eyebrow: string;
  /** Shown when the source has none of this kind yet. */
  emptyText: (label: string) => string;
  fabClassName?: string;
}) {
  const config = KINDS[kind];
  const Form = FORMS[kind];
  const [editing, setEditing] = useState<Entry | "new" | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const sourceIds = useMemo(() => [sourceId], [sourceId]);

  const done = () => {
    setEditing(null);
    setReloadKey((k) => k + 1);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-end justify-between">
        <div>
          <p className="text-[0.6875rem] font-bold uppercase tracking-[0.18em] text-violet-600">{eyebrow}</p>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{config.label}</h2>
        </div>
      </div>
      <ContentSearch
        key={kind}
        kind={kind}
        sourceIds={sourceIds}
        onOpen={(entity) => setEditing(entity)}
        reloadKey={reloadKey}
        emptyText={emptyText(config.label.toLowerCase())}
      />

      <Fab label={`New ${config.singular}`} onClick={() => setEditing("new")} className={fabClassName} />
      <Suspense fallback={null}>
        {editing && (
          <Form
            sourceId={sourceId}
            initial={editing === "new" ? null : (editing as never)}
            onDone={done}
            onClose={() => setEditing(null)}
          />
        )}
      </Suspense>
    </div>
  );
}
