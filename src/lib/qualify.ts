import { daysBetween } from "./format";
import type { Signal } from "./types";

/**
 * IS THIS WORTH INTERRUPTING SOMEBODY FOR.
 *
 * The bar for the scanner is "worth a look". The bar here is much higher,
 * because an alert costs attention whether or not it is any good, and a
 * channel that cries wolf twice gets muted and never read again.
 *
 * Maxy's requirement was blunt and correct: nothing fake, nothing wrong,
 * nothing repeated. So this is deliberately strict, and the honest consequence
 * is quiet weeks. An alert nobody doubts is worth more than a steady trickle
 * nobody trusts, and a week with nothing in it is a true statement about the
 * registers rather than a failure of the tool.
 *
 * Six tests, all required. Each one exists because its absence produced a row
 * we would have been embarrassed to send.
 */

/** Nothing older than this is ever alerted on, whatever else is true of it. */
const MAX_AGE_DAYS = 10;

/** Names that mean we never actually identified anybody. */
const NOT_A_NAME = /^(company not named|not stated|unknown|n\/?a)$/i;

const LEGAL =
  /\b(pty|ltd|limited|inc|incorporated|corp|corporation|plc|nl|llc|gmbh|group|holdings?)\b/i;

export interface Verdict {
  worth: boolean;
  /** Why not, in words a person can read. Kept for the run log. */
  because?: string;
  /** Higher is more urgent. Used only to order, never shown as a score. */
  rank: number;
}

/**
 * A usable company name. Not our placeholder, not a bare initialism, and not a
 * headline that reached the name column.
 */
function nameIsReal(name: string): boolean {
  const n = name.trim();
  if (!n || NOT_A_NAME.test(n)) return false;
  const words = n.split(/\s+/);
  if (words.length === 1 && words[0].length <= 3) return false;
  if (words.length >= 6 && !LEGAL.test(n)) return false;
  return true;
}

/**
 * How urgent, for ordering only.
 *
 * Distress outranks everything, because an administrator moves in days and the
 * window closes. A deal with a published figure outranks one without, because
 * the figure is what makes the call concrete. Recency breaks ties.
 */
function rankOf(s: Signal, ageDays: number): number {
  let n = 0;
  if (s.type === "PRESSURE") n += 40;
  if (s.type === "DEAL") n += 30;
  if (s.type === "GROWTH") n += 20;
  if (s.type === "PEOPLE") n += 15;

  if (s.value) n += Math.min(25, Math.log10(s.value) * 3);
  if (s.size?.band === "in band") n += 20;
  if (s.companyBasis === "register") n += 10;
  if (s.source === "accc" || s.source === "asic") n += 8;

  /* Today is worth more than last Tuesday, and the drop is steep. */
  n += Math.max(0, 15 - ageDays * 2);
  return n;
}

export function worthAlerting(s: Signal, now: string): Verdict {
  const fail = (because: string): Verdict => ({ worth: false, because, rank: 0 });

  /* 1. READ IN FULL, NOT MATCHED ON A WORD.
     reasonBasis is "reading" only where the model read the article body and
     agreed. Everything else is a keyword guess, and a keyword guess is not
     something to put in front of a partner unprompted. */
  if (s.reasonBasis !== "reading") {
    return fail("Not read in full, only matched on keywords");
  }

  /* 2. AN EVENT ACTUALLY HAPPENED.
     Unconfirmed means Google gave us a headline and no body. Fine in a table
     a person is browsing. Not fine in an alert. */
  if (s.confidence !== "confirmed") {
    return fail("Headline only, the event is not confirmed from full text");
  }

  /* 3. SOMEBODY TO RING. */
  if (!nameIsReal(s.company)) {
    return fail(`No usable company name, we have "${s.company}"`);
  }

  /* 4. IT IS RECENT.
     Ten days, not the sixty the table allows. By the time a deal is a fortnight
     old the advisers have been chosen. */
  const age = daysBetween(s.publishedAt, now);
  if (age > MAX_AGE_DAYS) {
    return fail(`Published ${age} days ago, past the ${MAX_AGE_DAYS} day alert window`);
  }

  /* 5. IT IS IN AUSTRALIA.
     The scan already requires a locality, but a blank one would slip through
     the table unnoticed and must never slip into an alert. */
  if (!s.location || /not stated/i.test(s.location)) {
    return fail("No Australian locality named");
  }

  /* 6. THE LINK IS SOUND.
     Checked separately by the caller against the live page, because an alert
     whose link is dead is worse than no alert. */

  return { worth: true, rank: rankOf(s, age) };
}

/** Strongest first. Used for the weekly three. */
export function byUrgency(a: Signal, b: Signal, now: string): number {
  return worthAlerting(b, now).rank - worthAlerting(a, now).rank;
}
