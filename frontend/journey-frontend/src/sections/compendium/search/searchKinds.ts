import { createElement } from "react";
import type { ComponentType, ReactNode } from "react";
import { filterCreatures } from "@/apis/creatureApi";
import type { CreatureFilterRequest } from "@/apis/creatureApi";
import { filterItems } from "@/apis/itemApi";
import type { ItemFilterRequest } from "@/apis/itemApi";
import { filterJobs } from "@/apis/jobApi";
import type { JobFilterRequest } from "@/apis/jobApi";
import { filterPowers } from "@/apis/powerApi";
import type { PowerFilterRequest } from "@/apis/powerApi";
import { filterRaces } from "@/apis/raceApi";
import type { RaceFilterRequest } from "@/apis/raceApi";
import { filterTraits } from "@/apis/traitApi";
import type { TraitFilterRequest } from "@/apis/traitApi";
import type { Creature } from "@/models/Creature";
import type { Item } from "@/models/Item";
import type { Job } from "@/models/Job";
import type { Power } from "@/models/Power";
import type { Race } from "@/models/Race";
import type { RuleEntityType } from "@/models/Rules";
import type { Trait } from "@/models/Trait";
import { CreatureCard } from "../components/creatures/CreatureCard";
import { CreatureDetailsModal } from "../components/creatures/CreatureDetailsModal";
import { CreatureFilter } from "../components/filters/CreatureFilter";
import { ItemFilter } from "../components/filters/ItemFilter";
import { JobFilter } from "../components/filters/JobFilter";
import { PowerFilter } from "../components/filters/PowerFilter";
import { RaceFilter } from "../components/filters/RaceFilter";
import { TraitFilter } from "../components/filters/TraitFilter";
import { ItemCard } from "../components/items/ItemCard";
import { ItemDetailsModal } from "../components/items/ItemDetailsModal";
import { JobCard } from "../components/jobs/JobCard";
import { JobDetailsModal } from "../components/jobs/JobDetailsModal";
import { PowerCard } from "../components/powers/PowerCard";
import { PowerDetailsModal } from "../components/powers/PowerDetailsModal";
import { RaceCard } from "../components/races/RaceCard";
import { RaceDetailsModal } from "../components/races/RaceDetailsModal";
import { TraitCard } from "../components/traits/TraitCard";
import { TraitDetailsModal } from "../components/traits/TraitDetailsModal";
import type { ContentPage } from "./useContentPages";

export type SearchKind = "traits" | "powers" | "items" | "creatures" | "races" | "jobs";

/** Everything one content type's search needs: its filter, how it is fetched, and its card and details. */
export interface SearchKindConfig<T extends { id: string }, R> {
  label: string;
  singular: string;
  /** Its type in content links ([Name](creature:<id>)). */
  linkType: RuleEntityType;
  nameOf: (entity: T) => string;
  /** The filter with nothing set (the filters send null for that). */
  empty: R;
  fetch: (request: R, page: number, size: number) => Promise<ContentPage<T>>;
  Filter: ComponentType<{ onApply?: (request: R | null) => void; initialFilters?: R | null }>;
  card: (entity: T, onOpen: (entity: T) => void) => ReactNode;
  details: (entity: T, onClose: () => void) => ReactNode;
}

const traits: SearchKindConfig<Trait, TraitFilterRequest> = {
  label: "Traits",
  singular: "trait",
  linkType: "trait",
  nameOf: (t) => t.traitName,
  empty: {
    categories: [], matchAll: false, page: 0, size: 20, lvl: null, lvlOperator: "lte", purchaseCost: null, purchaseOperator: "lte",
    tpCost: null, tpOperator: "lte", mpCost: null, mpOperator: "lte", epCost: null, epOperator: "lte", name: null,
  },
  fetch: filterTraits,
  Filter: TraitFilter,
  card: (t, onOpen) => createElement(TraitCard, { trait: t, onViewDetails: onOpen }),
  details: (t, onClose) => createElement(TraitDetailsModal, { trait: t, isOpen: true, onClose }),
};

const powers: SearchKindConfig<Power, PowerFilterRequest> = {
  label: "Powers",
  singular: "power",
  linkType: "power",
  nameOf: (p) => p.name,
  empty: {
    type: null, categories: [], matchAll: false, page: 0, size: 20, tpCost: null, tpOperator: "lte", hpCost: null, hpOperator: "lte",
    mpCost: null, mpOperator: "lte", epCost: null, epOperator: "lte", name: null,
  },
  fetch: filterPowers,
  Filter: PowerFilter,
  card: (p, onOpen) => createElement(PowerCard, { power: p, onViewDetails: onOpen }),
  details: (p, onClose) => createElement(PowerDetailsModal, { power: p, isOpen: true, onClose }),
};

const items: SearchKindConfig<Item, ItemFilterRequest> = {
  label: "Items",
  singular: "item",
  linkType: "item",
  nameOf: (i) => i.name,
  empty: { itemTypes: [], rarities: [], magicOnly: false, attunementOnly: false, weaponTypes: [], damageTypes: [], page: 0, size: 20, name: null },
  fetch: filterItems,
  Filter: ItemFilter,
  card: (i, onOpen) => createElement(ItemCard, { item: i, onViewDetails: onOpen }),
  details: (i, onClose) => createElement(ItemDetailsModal, { item: i, isOpen: true, onClose }),
};

const creatures: SearchKindConfig<Creature, CreatureFilterRequest> = {
  label: "Creatures",
  singular: "creature",
  linkType: "creature",
  nameOf: (c) => c.name,
  empty: { creatureTypes: [], minThreatLvl: null, maxThreatLvl: null, sizes: [], weakTo: [], resistantTo: [], immuneTo: [], page: 0, size: 20, name: null },
  fetch: filterCreatures,
  Filter: CreatureFilter,
  card: (c, onOpen) => createElement(CreatureCard, { creature: c, onViewDetails: onOpen }),
  details: (c, onClose) => createElement(CreatureDetailsModal, { creature: c, isOpen: true, onClose }),
};

const races: SearchKindConfig<Race, RaceFilterRequest> = {
  label: "Races",
  singular: "race",
  linkType: "race",
  nameOf: (r) => r.raceName,
  empty: { sizes: [], movement: null, movementOperator: "lte", page: 0, size: 20, name: null, traitName: null },
  fetch: filterRaces,
  Filter: RaceFilter,
  card: (r, onOpen) => createElement(RaceCard, { race: r, onViewDetails: onOpen }),
  details: (r, onClose) => createElement(RaceDetailsModal, { race: r, isOpen: true, onClose }),
};

const jobs: SearchKindConfig<Job, JobFilterRequest> = {
  label: "Jobs",
  singular: "job",
  linkType: "job",
  nameOf: (j) => j.jobName,
  empty: { categories: [], matchAll: false, primaryOnly: false, page: 0, size: 20, name: null, traitName: null },
  fetch: filterJobs,
  Filter: JobFilter,
  card: (j, onOpen) => createElement(JobCard, { job: j, onViewDetails: onOpen }),
  details: (j, onClose) => createElement(JobDetailsModal, { job: j, isOpen: true, onClose }),
};

/** The content types, in the order the compendium shows them. */
export const SEARCH_KINDS = { races, powers, traits, jobs, items, creatures } as const;
export const SEARCH_KIND_ORDER: SearchKind[] = ["races", "powers", "traits", "jobs", "items", "creatures"];

/** The request a content type's filter sends, by type. */
export interface SearchRequests {
  traits: TraitFilterRequest;
  powers: PowerFilterRequest;
  items: ItemFilterRequest;
  creatures: CreatureFilterRequest;
  races: RaceFilterRequest;
  jobs: JobFilterRequest;
}
export interface SearchEntities {
  traits: Trait;
  powers: Power;
  items: Item;
  creatures: Creature;
  races: Race;
  jobs: Job;
}
