import { useEffect, useMemo, useState } from "react";
import { getItem } from "@/apis/itemApi";
import { getJob } from "@/apis/jobApi";
import { getPower } from "@/apis/powerApi";
import { getRace } from "@/apis/raceApi";
import { getTrait } from "@/apis/traitApi";
import { getCreature } from "@/apis/creatureApi";
import type { RuleEntityType } from "@/models/Rules";
import type { RuleEntityRef } from "@/sections/game-library/rules/ruleLinks";

const LINK = /\]\((trait|power|item|race|job|creature):([0-9a-f-]{36})\)/gi;

const FETCHERS: Record<RuleEntityType, (id: string) => Promise<unknown>> = {
  trait: getTrait,
  power: getPower,
  item: getItem,
  race: getRace,
  job: getJob,
  creature: getCreature,
};

/** Loaded entities for the whole page, by "type:id"; null when it does not exist or cannot be read. */
const cache = new Map<string, unknown>();
const pending = new Map<string, Promise<void>>();

function load(type: RuleEntityType, id: string): Promise<void> {
  const key = `${type}:${id}`;
  let promise = pending.get(key);
  if (!promise) {
    promise = FETCHERS[type](id)
      .then((entity) => void cache.set(key, entity))
      .catch(() => void cache.set(key, null));
    pending.set(key, promise);
  }
  return promise;
}

/** Loads one link target (once per page load): its entity, or null when it does not exist or cannot be read. */
export async function loadLinkedEntity(type: RuleEntityType, id: string): Promise<RuleEntityRef> {
  const key = `${type}:${id.toLowerCase()}`;
  if (!cache.has(key)) await load(type, id.toLowerCase());
  return { type, id, entity: cache.get(key) ?? null } as RuleEntityRef;
}

/** Looks up a link target; undefined while it is still loading. */
export type EntityResolver = (type: RuleEntityType, id: string) => RuleEntityRef | undefined;

/**
 * Loads what a markdown body links to ([Name](creature:id) and the like), so notes and previews can show the
 * same cards and details as the rules reader. Each entity is fetched once per page load.
 */
export function useLinkedEntities(body: string, enabled = true): EntityResolver {
  const targets = useMemo(() => {
    if (!enabled) return [];
    const found = new Map<string, [RuleEntityType, string]>();
    for (const match of body.matchAll(LINK)) {
      const type = match[1].toLowerCase() as RuleEntityType;
      const id = match[2].toLowerCase();
      found.set(`${type}:${id}`, [type, id]);
    }
    return [...found.values()];
  }, [body, enabled]);
  const missingKey = targets.filter(([type, id]) => !cache.has(`${type}:${id}`)).map((t) => t.join(":")).join(",");
  const [, setLoaded] = useState(0);

  useEffect(() => {
    if (!missingKey) return;
    let cancelled = false;
    const missing = missingKey.split(",").map((key) => key.split(":") as [RuleEntityType, string]);
    void Promise.all(missing.map(([type, id]) => load(type, id))).then(() => !cancelled && setLoaded((n) => n + 1));
    return () => {
      cancelled = true;
    };
  }, [missingKey]);

  return (type, id) => {
    const key = `${type}:${id}`;
    if (!cache.has(key)) return undefined;
    return { type, id, entity: cache.get(key) ?? null } as RuleEntityRef;
  };
}
