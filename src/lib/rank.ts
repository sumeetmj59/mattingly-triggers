import { ANZSIC_BANDS, anzsicBand } from "./taxonomy";
import { NOW_ISO } from "./format";
import type { Signal, SignalType } from "./types";

/**
 * THE RANKING.
 *
 * Every finding gets a number out of a hundred and the number has to be
 * defensible out loud, because the first thing a partner will do is disagree
 * with the order. So there is no weighting model, no similarity score and
 * nothing learned. There are six additive tests, each one worth a stated number
 * of points, and every point a company scores comes back as a sentence you can
 * read to them.
 *
 * The test is not "how big is this company". We cannot know that. The test is
 * "how confident are we that something happened, at a company we sell to, near
 * enough to drive to, recently enough that nobody has called them yet".
 *
 * That is a ranking of certainty and timing, not of value, and it is the only
 * honest one available from public registers.
 */

/* ==========================================================================
   THE SIX INDUSTRIES
   ========================================================================== */

export interface Industry {
  key: string;
  label: string;
  /** What sits in here, for the group header. */
  note: string;
  accent: string;
}

/**
 * Five of the six come straight out of the ANZSIC bands, so the grouping on
 * screen and the filter in the scanner are the same classification, not two
 * lists that agree today and drift by Christmas.
 *
 * The sixth exists because the trade press does not publish codes. Anything
 * matched on a keyword lands there and is labelled as such, rather than being
 * quietly filed into manufacturing on the strength of a word in a headline.
 */
export const INDUSTRIES: Industry[] = [
  {
    key: "manufacturing",
    label: "Manufacturing",
    note: "ANZSIC subdivisions 11 to 25, the whole of Division C",
    accent: "var(--color-olive)",
  },
  {
    key: "waste and recycling",
    label: "Waste and recycling",
    note: "ANZSIC subdivision 29, collection, treatment and disposal",
    accent: "var(--color-moss)",
  },
  {
    key: "construction",
    label: "Construction",
    note: "ANZSIC subdivisions 30 to 32, building and civil",
    accent: "var(--color-orange)",
  },
  {
    key: "industrial and building wholesale",
    label: "Industrial and building wholesale",
    note: "ANZSIC subdivisions 33 to 35",
    accent: "var(--color-gold)",
  },
  {
    key: "transport, logistics and warehousing",
    label: "Transport, logistics and warehousing",
    note: "ANZSIC subdivisions 46 to 53",
    accent: "var(--color-bronze)",
  },
  {
    key: "other industrial",
    label: "Other industrial",
    note: "Matched on the words in the article. No register published a code for these, so the classification is ours rather than the Commonwealth's",
    accent: "var(--color-muted)",
  },
];

export const INDUSTRY_BY_KEY: Record<string, Industry> = INDUSTRIES.reduce(
  (acc, i) => {
    acc[i.key] = i;
    return acc;
  },
  {} as Record<string, Industry>,
);

/**
 * Which of the six a finding belongs in. Codes decide it when the source
 * published any, because a code is the Commonwealth's classification of the
 * company and a keyword is our reading of a headline.
 */
export function industryOf(s: Signal): Industry {
  if (s.anzsic?.length) {
    const band = anzsicBand(s.anzsic);
    if (band) {
      const found = INDUSTRY_BY_KEY[band.label];
      if (found) return found;
    }
  }
  return INDUSTRY_BY_KEY["other industrial"];
}

/** For the page that explains the grouping. */
export function bandFor(key: string) {
  return ANZSIC_BANDS.find((b) => b.label === key) ?? null;
}

/* ==========================================================================
   THE SCORE
   ========================================================================== */

/**
 * What each kind of event is worth.
 *
 * An ownership change is the strongest signal a public register produces. A
 * hundred days of integration work follows it, the new owner has no loyalty to
 * the incumbent advisers, and the date it happened is a matter of record.
 *
 * Distress is nearly as strong and more urgent, but a company in administration
 * has an administrator choosing the advisers, so the window is narrower and
 * sometimes already shut.
 *
 * Expansion and leadership are real and softer. Somebody has to have a reason
 * to pick up the phone beyond the fact that a thing was announced.
 */
const TYPE_POINTS: Record<SignalType, number> = {
  DEAL: 34,
  PRESSURE: 30,
  GROWTH: 22,
  PEOPLE: 18,
};

const TYPE_WHY: Record<SignalType, string> = {
  DEAL: "Ownership changed, which is the strongest event a register publishes",
  PRESSURE: "Under financial strain, so cost and cash work is already live",
  GROWTH: "Adding capacity, so the systems behind it are about to be stretched",
  PEOPLE: "New decision maker, who did not choose the incumbent advisers",
};

/** Days between two dates, floored, never negative. */
function daysBetween(a: string, b: string): number {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.max(0, Math.floor(ms / 86_400_000));
}

export interface Scored {
  score: number;
  reasons: string[];
}

/**
 * Six tests, each adding points, capped at a hundred.
 *
 * The cap matters. Without it a confirmed acquisition of a coded manufacturer
 * in a named Victorian suburb published this morning scores a hundred and
 * eleven, and a number above a hundred makes the whole scale look invented.
 */
export function scoreOf(s: Signal, now: string = NOW_ISO): Scored {
  const reasons: string[] = [];
  let score = 0;

  /* 1. Did something actually happen. The single biggest question. */
  if (s.confidence === "confirmed") {
    score += 30;
    reasons.push("An event was named, not just the right industry");
  } else {
    reasons.push("Right industry, but no event named yet");
  }

  /* 2. What kind of event. */
  score += TYPE_POINTS[s.type];
  reasons.push(TYPE_WHY[s.type]);

  /* 3. Who classified the industry, the Commonwealth or us. */
  if (s.subCategoryBasis === "code") {
    score += 14;
    reasons.push(
      `Classified by the register as ${s.subCategory}, not guessed from the wording`,
    );
  } else if (s.subCategory) {
    score += 5;
    reasons.push(`Read as ${s.subCategory} from the wording of the article`);
  }

  /* 4. How specific the place is. A named industrial suburb is worth more than
        a state, because it tells you whether it is a morning's drive. */
  const loc = (s.location ?? "").toLowerCase();
  const stateOnly =
    loc === "victoria" ||
    loc === "nsw" ||
    loc === "new south wales" ||
    loc === "queensland" ||
    loc === "qld";
  if (loc && loc !== "location not stated" && !stateOnly) {
    score += 12;
    reasons.push(`${s.location} is named, so you know the drive`);
  } else if (stateOnly) {
    score += 5;
    reasons.push("State named, but no town or suburb");
  } else {
    reasons.push("No locality named anywhere in the source");
  }

  /* 5. How fresh. Nobody has called them yet is the whole advantage, and it
        decays fast. Zero to two days is the window worth having. */
  const age = daysBetween(s.publishedAt, now);
  if (age <= 2) {
    score += 15;
    reasons.push(
      age === 0 ? "Published today" : `Published ${age} days ago, still early`,
    );
  } else if (age <= 7) {
    score += 8;
    reasons.push(`Published ${age} days ago, within the week`);
  } else if (age <= 30) {
    score += 3;
    reasons.push(`Published ${age} days ago`);
  } else {
    reasons.push(`Published ${age} days ago, likely already worked`);
  }

  /* 6. Whether we can show them the evidence. A call opens better when you can
        quote the sentence, and some sources give us a headline and nothing. */
  if (s.evidence && s.evidence.length > 40) {
    score += 5;
    reasons.push("We hold the source wording, so the call has an opening line");
  }

  return { score: Math.min(100, score), reasons };
}

/** Attaches the score, so a component never computes one itself. */
export function withScore(s: Signal): Signal {
  const { score, reasons } = scoreOf(s);
  return { ...s, score, scoreReasons: reasons };
}

/**
 * The order the list is shown in. Score first, then the newest, then the
 * company name, so the sort is stable and two identical scores do not swap
 * places between renders and make the page look unstable.
 */
export function byRank(a: Signal, b: Signal): number {
  const d = (b.score ?? 0) - (a.score ?? 0);
  if (d !== 0) return d;
  const t = new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime();
  if (t !== 0) return t;
  return a.company.localeCompare(b.company);
}

/** The word next to the number, so a score is readable without doing maths. */
export function band(score: number): { label: string; color: string } {
  if (score >= 75) return { label: "Call today", color: "var(--color-orange)" };
  if (score >= 55) return { label: "Call this week", color: "var(--color-olive)" };
  if (score >= 35) return { label: "Worth a look", color: "var(--color-gold)" };
  return { label: "Background", color: "var(--color-faint)" };
}

export interface IndustryGroup {
  industry: Industry;
  items: Signal[];
}

/**
 * The six groups, scored and sorted, with empty ones kept.
 *
 * Keeping the empty groups is deliberate. A morning where waste and recycling
 * found nothing is information, and a page that silently drops the heading
 * makes a quiet sector look like a sector we do not cover.
 */
export function groupByIndustry(
  signals: Signal[],
  /* The order inside each group. Defaults to the ranking, and is passed in
     when the person has chosen a different one on the filter bar. The grouping
     and the ordering are separate decisions and this keeps them that way. */
  order: (a: Signal, b: Signal) => number = byRank,
): IndustryGroup[] {
  const scored = signals.map(withScore);
  return INDUSTRIES.map((industry) => ({
    industry,
    items: scored
      .filter((s) => industryOf(s).key === industry.key)
      .sort(order),
  }));
}
