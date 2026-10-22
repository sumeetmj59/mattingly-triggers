import type { Freshness, Signal } from "./types";

/**
 * FORMATTING RULES
 *
 * Every date shown to a person is a real calendar date, written out.
 * Never "this week", never "recently", never a bare relative phrase on its own.
 * Relative phrasing is allowed only as a companion to the real date.
 *
 * House style forbids the dash character in user visible text, so ranges and
 * separators use words or a comma. This file is the only place dates are
 * turned into strings, which keeps that rule enforceable in one spot.
 */

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const DAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

/**
 * The oldest an item may be and still be shown to anybody.
 *
 * It lives here rather than in scan.ts because the browser needs it too. The
 * scan applies it to what it reads; the store applies it to what it is already
 * holding. Only doing the first is what left a 2021 article in the feed after
 * the ceiling was supposedly in: the filter cleaned every new scan and never
 * touched the eighteen findings already sitting in localStorage from August.
 */
export const MAX_AGE_DAYS = 60;

/**
 * WHICH VERSION OF THE RULES JUDGED THIS FINDING.
 *
 * Bianca found Glassons, a clothing retailer, sitting in the table under
 * Warehousing. The filter was not the problem: a scan run that same minute did
 * not produce it, because the retail veto added the day before throws it out.
 * The problem was that tightening a rule only governs the next scan. Everything
 * already in the browser had been judged under the old rules and was never
 * looked at again, so a finding the tool would now refuse to produce was still
 * on screen a week later.
 *
 * Every signal is stamped with the version of the rules that passed it. The
 * store drops anything stamped with an older one. The cost is that a rule
 * change empties the table until the next scan, which takes ten seconds, and
 * that is a far smaller cost than a retailer sitting in front of a partner.
 *
 * BUMP THIS whenever the filters change in a way that would alter what gets
 * kept. The history so far:
 *   1  the original keyword and code filters
 *   2  sixty day age ceiling, retail and mining hard vetoes that override an
 *      ANZSIC code, published value and ATO size reads
 *   3  Australia wide geography as the deck actually says, known operators by
 *      name so Cleanaway reads as waste, and unconfirmed items shown rather
 *      than held back on a busy day
 */
export const FILTER_VERSION = 3;

/** 23 Aug 2026 */
export function fmtDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** 23 August 2026 */
export function fmtDateLong(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

/** Sunday 23 August */
export function fmtDayAndDate(iso: string): string {
  const d = new Date(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`;
}

/**
 * Sunday 23 August 2026.
 *
 * The form every action item uses. The year is carried because an action with a
 * person's name against it outlives the week it was written in, and "Friday 28
 * August" on a page somebody opens in March is a date nobody can act on.
 */
export function fmtDayDateLong(iso: string): string {
  const d = new Date(iso);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`;
}

/**
 * 22 August to 28 August 2026.
 *
 * The word rather than the character, because house style forbids the dash and
 * a date range is the first place one usually gets in. The year is stated once
 * when both ends share it, and twice when they do not.
 */
export function fmtRange(aIso: string, bIso: string): string {
  const a = new Date(aIso);
  const b = new Date(bIso);
  const left = `${a.getDate()} ${MONTHS_LONG[a.getMonth()]}`;
  const right = `${b.getDate()} ${MONTHS_LONG[b.getMonth()]} ${b.getFullYear()}`;
  if (a.getFullYear() === b.getFullYear()) return `${left} to ${right}`;
  return `${left} ${a.getFullYear()} to ${right}`;
}

/** Which weekday a settings value names. Monday is 1, to match Date.getDay. */
export const WEEKDAY_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

/** 5:41am */
export function fmtTime(iso: string): string {
  const d = new Date(iso);
  let h = d.getHours();
  const m = d.getMinutes();
  const suffix = h >= 12 ? "pm" : "am";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${String(m).padStart(2, "0")}${suffix}`;
}

/** 23 Aug 2026, 5:41am */
export function fmtDateTime(iso: string): string {
  return `${fmtDate(iso)}, ${fmtTime(iso)}`;
}

/** Turns a scan hour and minute from settings into 6:00am */
export function fmtClock(hour: number, minute: number): string {
  let h = hour;
  const suffix = h >= 12 ? "pm" : "am";
  h = h % 12;
  if (h === 0) h = 12;
  return `${h}:${String(minute).padStart(2, "0")}${suffix}`;
}

/** Stable day bucket used to group the archive. Not shown to a person. */
export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export function startOfDay(iso: string): Date {
  const d = new Date(iso);
  d.setHours(0, 0, 0, 0);
  return d;
}

/** Whole days between two instants, counted by calendar day. */
export function daysBetween(aIso: string, bIso: string): number {
  const a = startOfDay(aIso).getTime();
  const b = startOfDay(bIso).getTime();
  return Math.round((b - a) / 86_400_000);
}

/**
 * THE LAG.
 *
 * The gap between when the source published and when our scan caught it.
 * This is the single number that proves the tool is worth running, so it is
 * written in the smallest honest unit rather than rounded up to days.
 */
export function lag(publishedAt: string, foundAt: string): string {
  const ms = new Date(foundAt).getTime() - new Date(publishedAt).getTime();
  if (ms < 0) return "same moment";

  const mins = Math.round(ms / 60_000);
  if (mins < 1) return "under a minute";
  if (mins < 60) return `${mins} ${mins === 1 ? "minute" : "minutes"}`;

  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} ${hours === 1 ? "hour" : "hours"}`;

  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? "day" : "days"}`;
}

/** Compact form for a dense table cell. 4h, 2d, 41m */
export function lagShort(publishedAt: string, foundAt: string): string {
  const ms = new Date(foundAt).getTime() - new Date(publishedAt).getTime();
  if (ms < 0) return "0m";
  const mins = Math.round(ms / 60_000);
  if (mins < 60) return `${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/**
 * FRESHNESS, NOT SCORING.
 *
 * Sumeet's rule stands: nothing in this product ranks a company by a number.
 * Freshness is a statement about the clock, not a judgement about the target.
 * Fresh means the window is open. Cold means someone else has probably called.
 */
export function freshness(foundAt: string, now: string): Freshness {
  const d = daysBetween(foundAt, now);
  if (d <= 2) return "Fresh";
  if (d <= 7) return "Aging";
  return "Cold";
}

export const FRESHNESS_COLOR: Record<Freshness, string> = {
  Fresh: "var(--color-olive)",
  Aging: "var(--color-gold)",
  Cold: "var(--color-faint)",
};

/**
 * Two findings are at the same company only when both of them name one.
 *
 * Findings that name nobody all carry the same placeholder, and matching on that
 * would stack a Kirkwood supermarket against a Bendigo warehouse and call it a
 * pattern at one company, which is the exact false confidence this product is
 * supposed to avoid.
 */
function sameCompany(a: Signal, b: Signal): boolean {
  if (a.companyBasis === "none" || b.companyBasis === "none") return false;
  return a.company.toLowerCase() === b.company.toLowerCase();
}

/**
 * How many other signals we hold on the same company inside 30 days.
 * A count of facts, never a score. Two facts on one company in a month is a
 * pattern worth a call. Three is a conversation the company is already having.
 */
export function stackedCount(signal: Signal, all: Signal[]): number {
  return all.filter(
    (s) =>
      sameCompany(s, signal) &&
      s.id !== signal.id &&
      Math.abs(daysBetween(s.foundAt, signal.foundAt)) <= 30 &&
      s.standing !== "ignored",
  ).length;
}

export function stackedSiblings(signal: Signal, all: Signal[]): Signal[] {
  return all
    .filter(
      (s) =>
        sameCompany(s, signal) &&
        s.id !== signal.id &&
        Math.abs(daysBetween(s.foundAt, signal.foundAt)) <= 30 &&
        s.standing !== "ignored",
    )
    .sort(
      (a, b) => new Date(b.foundAt).getTime() - new Date(a.foundAt).getTime(),
    );
}

export const TYPE_LABEL: Record<Signal["type"], string> = {
  DEAL: "Deal",
  PEOPLE: "People",
  GROWTH: "Growth",
  PRESSURE: "Pressure",
};

export const TYPE_COLOR: Record<Signal["type"], string> = {
  DEAL: "var(--color-orange)",
  PEOPLE: "var(--color-gold)",
  GROWTH: "var(--color-olive)",
  PRESSURE: "var(--color-brick)",
};

export const TYPE_MEANING: Record<Signal["type"], string> = {
  DEAL: "Ownership is changing. A hundred days of integration work follows.",
  PEOPLE: "A new decision maker arrived. They are buying a first win.",
  GROWTH: "Capacity is being added. Systems and process lag the concrete.",
  PRESSURE: "The balance sheet is under strain. Cost and cash work is live.",
};

/**
 * The four decisions, in the words used on the buttons and the tabs, so a
 * label never has to be invented twice and drift.
 */
export const STANDING_LABEL: Record<Signal["standing"], string> = {
  unseen: "Not filed",
  favourite: "Favourite",
  could: "Could reach",
  ignored: "Ignored",
};

export const STANDING_COLOR: Record<Signal["standing"], string> = {
  unseen: "var(--color-faint)",
  favourite: "var(--color-orange)",
  could: "var(--color-gold)",
  ignored: "var(--color-faint)",
};

/**
 * Now.
 *
 * This was a hardcoded date while the app ran on written content, which was
 * correct then and is wrong now. Every finding comes from a register with a
 * real publication date, so freshness has to be measured against the actual
 * clock or the ranking lies about how early we are.
 */
export const NOW_ISO = new Date().toISOString();

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
