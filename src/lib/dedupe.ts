import type { Signal, SourceId } from "./types";

/**
 * ONE DEAL, ONE ROW.
 *
 * The Cleanaway takeover arrived three times on 22 October: once as "Australia
 * Cleanaway" at $6.5bn, once as "EQT" at $9.3bn, and once as "Company not
 * named" at $6.5bn. Three mastheads, three headlines, one transaction. The
 * existing dedupe keyed on url plus headline, so it only ever caught the same
 * story republished verbatim, which is the one case that barely happens.
 *
 * This collapses by the story instead of by the string. Two findings are the
 * same story when they describe the same kind of event, close together in time,
 * and are tied together by either the figure or a company name they share.
 *
 * Deliberately conservative. A false merge hides a real deal, which is worse
 * than a duplicate, so the tests are narrow: the amounts must match exactly,
 * names must share a distinctive word rather than a generic one, and nothing
 * merges across more than ten days or across event types. The merged row keeps
 * the best name available and records what it absorbed, so a partner can see
 * the deal was reported three times rather than wondering where two rows went.
 */

const WINDOW_DAYS = 10;

/** Words too generic to tie two companies together. */
const GENERIC = new Set([
  "australia","australian","group","holdings","holding","limited","ltd","pty",
  "company","corporation","corp","the","and","for","inc","plc","international",
  "national","global","industries","industry","services","service","solutions",
  "partners","capital","investments","management","trustee","unnamed","named",
  "not","waste","recycling","logistics","freight","packaging","manufacturing",
  "construction","transport","building","products","group's",
]);

/** Distinctive words in a name, the ones that actually identify a business. */
function tokens(signal: Signal): string[] {
  const raw = `${signal.company} ${signal.counterparty ?? ""}`.toLowerCase();
  if (/company not named/.test(signal.company.toLowerCase()) && !signal.counterparty) {
    return [];
  }
  return [
    ...new Set(
      raw
        .replace(/[^a-z0-9 ]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !GENERIC.has(w)),
    ),
  ];
}

/** Registers outrank reporting, because a filing is a fact and a headline is not. */
const RANK: Record<SourceId, number> = {
  accc: 5,
  asic: 4,
  asx: 3,
  planning: 2,
  trade: 1,
  news: 0,
};

function namedProperly(s: Signal): boolean {
  const n = s.company.trim();
  if (/company not named/i.test(n)) return false;
  const words = n.split(/\s+/);
  return !(words.length === 1 && words[0].length <= 3);
}

/**
 * The row to keep out of a cluster. A filing beats an article, a real name
 * beats a placeholder, and where both are equal the fuller record wins.
 */
function best(a: Signal, b: Signal): Signal {
  if (RANK[a.source] !== RANK[b.source]) {
    return RANK[a.source] > RANK[b.source] ? a : b;
  }
  const an = namedProperly(a);
  const bn = namedProperly(b);
  if (an !== bn) return an ? a : b;

  /*
   * The most recent report wins, not the largest figure.
   *
   * The first version preferred the bigger number, which printed the Cleanaway
   * deal at $9.3bn when the agreed price reported two days later was $6.5bn.
   * The larger figure was an earlier bid. On a story that moves, the latest
   * account supersedes the earlier one, and quoting a superseded number to a
   * partner is worse than quoting a smaller one.
   */
  const at = Date.parse(a.publishedAt);
  const bt = Date.parse(b.publishedAt);
  if (at !== bt) return at > bt ? a : b;

  /* Same day, so prefer the one that actually carries a figure. */
  return (a.value ?? -1) >= (b.value ?? -1) ? a : b;
}

/** Registers that file against a single named legal entity. */
const FILES_ONE_ENTITY = new Set<SourceId>(["asx", "accc"]);

function sameStory(a: Signal, b: Signal): boolean {
  const gap = Math.abs(Date.parse(a.publishedAt) - Date.parse(b.publishedAt));
  if (!Number.isFinite(gap)) return false;

  /*
   * ONE COMPANY, ONE ROW, ON THE REGISTERS.
   *
   * The exchange files several announcements against the same entity on the
   * same day, so IGO Limited and American Tungsten both arrived twice in one
   * morning. Those are two filings and one company, and a person triaging does
   * not want the same name twice. Register sourced rows for the same company
   * inside two days collapse regardless of event type, which the rules below
   * will not do because they require the types to match.
   */
  if (
    FILES_ONE_ENTITY.has(a.source) &&
    a.source === b.source &&
    gap <= 2 * 86_400_000 &&
    a.company.trim().toLowerCase() === b.company.trim().toLowerCase()
  ) {
    return true;
  }

  if (a.type !== b.type) return false;
  if (gap > WINDOW_DAYS * 86_400_000) return false;

  /* The figure. Two waste deals reported at exactly $6.5bn in the same week
     are one deal. An exact match on the printed figure, not on the raw number,
     because two sources rounding differently is how a false merge happens. */
  if (a.valueDisplay && b.valueDisplay && a.valueDisplay === b.valueDisplay) {
    return true;
  }

  /* A shared distinctive name. Cleanaway appears in both the Cleanaway row and
     the EQT row, because the EQT headline names its target. */
  const at = tokens(a);
  const bt = tokens(b);
  return at.some((t) => bt.includes(t));
}

export interface Collapsed {
  signals: Signal[];
  /** How many rows were folded away, for the run note. */
  merged: number;
}

export function collapseStories(input: Signal[]): Collapsed {
  const clusters: Signal[][] = [];

  for (const s of input) {
    const hit = clusters.find((c) => c.some((m) => sameStory(m, s)));
    if (hit) hit.push(s);
    else clusters.push([s]);
  }

  const signals = clusters.map((c) => {
    if (c.length === 1) return c[0];
    const keep = c.reduce(best);
    const others = c.filter((s) => s !== keep);
    return {
      ...keep,
      /* Say so on the row rather than silently swallowing two sources. Being
         reported three times is itself a signal about how big a deal is. */
      alsoReportedBy: others.map((s) => s.source),
      alsoReportedCount: others.length,
    } as Signal;
  });

  return { signals, merged: input.length - signals.length };
}
