import { NOW_ISO } from "./format";
import { byRank } from "./rank";
import type { Signal, SignalType, SourceId } from "./types";

/**
 * THE FILTERS.
 *
 * The scanner reads six sources and shows what survived, and once four of the
 * six went live that list stopped being something a person could hold in their
 * head. Bianca's question was the practical one: can I see only the ones that
 * happened this week, and can I put the strongest at the top.
 *
 * So the state lives here rather than in the page, for two reasons. The first is
 * that favourites, could reach and ignored will want the same control, and a
 * filter bar that behaves differently on two tabs is worse than no filter bar.
 * The second is that filtering is a claim about what is being hidden, and a
 * claim like that belongs somewhere it can be read and tested rather than
 * scattered through a component.
 *
 * Nothing here removes a finding permanently. Every control is a view, the
 * counts on screen always say how many were hidden, and clearing is one click.
 */

/* ==========================================================================
   SORT
   ========================================================================== */

export type SortKey = "match" | "newest" | "oldest" | "company";

export interface SortOption {
  key: SortKey;
  label: string;
  /** What this order is for, shown under the option. */
  note: string;
}

/**
 * Four orders and no more.
 *
 * Strongest match is the default because it is the only one that encodes a
 * judgement. The other three are for the times somebody is looking for a
 * particular thing rather than working the list top to bottom: what came in
 * overnight, what has been sitting there too long, and where is that company
 * whose name I half remember.
 */
export const SORTS: SortOption[] = [
  {
    key: "match",
    label: "Strongest match",
    note: "The ranking score, highest first",
  },
  {
    key: "newest",
    label: "Newest published",
    note: "What the sources published most recently",
  },
  {
    key: "oldest",
    label: "Oldest published",
    note: "What has been waiting longest",
  },
  {
    key: "company",
    label: "Company A to Z",
    note: "Alphabetical, for finding one you remember",
  },
];

/* ==========================================================================
   AGE
   ========================================================================== */

export type AgeKey = "any" | "today" | "week" | "month";

export interface AgeOption {
  key: AgeKey;
  label: string;
  /** Days back from now. Nought means today, and Infinity means no limit. */
  days: number;
}

export const AGES: AgeOption[] = [
  { key: "any", label: "Any date", days: Infinity },
  { key: "today", label: "Today", days: 1 },
  { key: "week", label: "Last 7 days", days: 7 },
  { key: "month", label: "Last 30 days", days: 30 },
];

/* ==========================================================================
   THE STATE
   ========================================================================== */

export interface FilterState {
  sort: SortKey;
  age: AgeKey;
  /** Empty means every source. A source is only excluded by being left out. */
  sources: SourceId[];
  /** Empty means every kind of event. */
  types: SignalType[];
  /** Free text over the company name, the headline and the location. */
  query: string;
}

export const NO_FILTERS: FilterState = {
  sort: "match",
  age: "any",
  sources: [],
  types: [],
  query: "",
};

/**
 * How many controls are doing something.
 *
 * Sort is excluded on purpose. Sorting hides nothing, so counting it would put
 * a badge on the button the moment somebody chose an order, and a badge that is
 * always on says nothing at all.
 */
export function activeCount(f: FilterState): number {
  let n = 0;
  if (f.age !== "any") n++;
  if (f.sources.length) n++;
  if (f.types.length) n++;
  if (f.query.trim()) n++;
  return n;
}

/* ==========================================================================
   APPLYING THEM
   ========================================================================== */

function daysOld(iso: string, now: string): number {
  const ms = new Date(now).getTime() - new Date(iso).getTime();
  return Math.max(0, ms / 86_400_000);
}

/** Everything the filters keep, in the chosen order. */
export function applyFilters(
  signals: Signal[],
  f: FilterState,
  now: string = NOW_ISO,
): Signal[] {
  const cutoff = AGES.find((a) => a.key === f.age)?.days ?? Infinity;
  const q = f.query.trim().toLowerCase();

  const kept = signals.filter((s) => {
    if (f.sources.length && !f.sources.includes(s.source)) return false;
    if (f.types.length && !f.types.includes(s.type)) return false;
    if (cutoff !== Infinity && daysOld(s.publishedAt, now) > cutoff) {
      return false;
    }
    if (q) {
      /* The headline is searched as well as the company, because half the point
         of the box is finding the one about the Bendigo foundry when nobody can
         remember what the foundry is called. */
      const hay =
        `${s.company} ${s.headline} ${s.location} ${s.subCategory ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return kept.sort(comparatorFor(f.sort));
}

/**
 * The comparator on its own, so the industry grouping can reuse it without
 * re-running the filter over each group.
 */
export function comparatorFor(sort: SortKey): (a: Signal, b: Signal) => number {
  switch (sort) {
    case "newest":
      return (a, b) =>
        Date.parse(b.publishedAt) - Date.parse(a.publishedAt) ||
        (b.score ?? 0) - (a.score ?? 0);
    case "oldest":
      return (a, b) =>
        Date.parse(a.publishedAt) - Date.parse(b.publishedAt) ||
        (b.score ?? 0) - (a.score ?? 0);
    case "company":
      return (a, b) =>
        a.company.localeCompare(b.company) ||
        (b.score ?? 0) - (a.score ?? 0);
    default:
      return byRank;
  }
}
