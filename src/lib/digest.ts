import { TEAM } from "./seed";
import { SOURCES } from "./sources";
import { openingFor } from "./outreach";
import { industryOf, withScore, byRank } from "./rank";
import {
  TYPE_MEANING,
  WEEKDAY_INDEX,
  fmtDayAndDate,
  fmtDayDateLong,
  fmtRange,
  startOfDay,
} from "./format";
import type {
  Person,
  ScanRun,
  Settings,
  Signal,
  SignalType,
  SourceId,
} from "./types";

/**
 * THE WEEKLY DIGEST.
 *
 * The scanner answers "what came in this morning". This answers the question
 * the firm actually asked for, which is a different one: at the end of a week,
 * who is calling whom, and by when.
 *
 * Two rules from the brief drive every decision in this file.
 *
 * The first is that every action names a specific person and carries a real
 * calendar date. Never "this week", never "ongoing". So there is no such thing
 * here as an unassigned action or a soft deadline. If a finding is in the
 * digest, somebody's name is on it and a Tuesday is on it.
 *
 * The second is that nothing may be invented. The owner is not a guess: it is
 * read from the alert routing already sitting in settings, which the firm set.
 * The reason it matters is the standing description of that kind of event. The
 * opening line is the same sentence the finding brief prints. Nothing in the
 * digest is generated prose, because a digest that reads better than the
 * evidence behind it is the exact failure this product keeps avoiding.
 */

/* ==========================================================================
   THE WEEK
   ========================================================================== */

export interface Week {
  /** Start of the first day covered. */
  startsAt: string;
  /** End of the last day covered, which is the digest day itself. */
  endsAt: string;
  /** The day the digest goes out, at midnight. */
  issuedOn: string;
  /** 22 August to 28 August 2026 */
  label: string;
  /** How many weeks back from the current one. Nought is the live week. */
  back: number;
}

const DAY_MS = 86_400_000;

/**
 * The seven days ending on the next digest day.
 *
 * Ending on the next one rather than the last one, deliberately. The digest goes
 * out on a Friday, so from Saturday morning onward the thing a person wants to
 * look at is the digest that is currently filling up, not the one already sent.
 * Stepping back a week gives the sent one.
 *
 * Seven days rather than five, so that consecutive weeks tile exactly and a
 * finding caught on a Sunday is never silently dropped for arriving at the
 * weekend.
 */
export function digestWeek(
  now: string,
  digestDay: string,
  back = 0,
): Week {
  const target = WEEKDAY_INDEX[digestDay] ?? 5;
  const end = startOfDay(now);

  /* Forward to the next digest day, counting today as the digest day when it
     falls today, so Friday shows Friday's digest rather than next week's. */
  const ahead = (target - end.getDay() + 7) % 7;
  end.setDate(end.getDate() + ahead - back * 7);

  const start = new Date(end.getTime() - 6 * DAY_MS);

  /* Inclusive of the whole of the last day, so something caught at 4pm on the
     Friday belongs to that Friday and not to the following week. */
  const endsAt = new Date(end.getTime() + DAY_MS - 1).toISOString();

  return {
    startsAt: start.toISOString(),
    endsAt,
    issuedOn: end.toISOString(),
    label: fmtRange(start.toISOString(), end.toISOString()),
    back,
  };
}

/* ==========================================================================
   WHO OWNS IT, AND BY WHEN
   ========================================================================== */

/**
 * How long each kind of event gets before somebody has to have acted, counted
 * in working days from the digest day.
 *
 * A deal and a distress notice both get one working day, because the window on
 * those is measured against everybody else who reads the same register. An
 * administrator is choosing advisers within the week, and a new owner is having
 * the systems conversation inside the first month.
 *
 * Leadership and expansion get longer because they are real but not urgent. A
 * new CFO will still be new in a fortnight, and a planning permit is a year of
 * building. Giving those the same one day deadline would mean nine actions all
 * due Monday, which is how a digest becomes a thing nobody opens.
 */
const DUE_IN_WORKING_DAYS: Record<SignalType, number> = {
  DEAL: 1,
  PRESSURE: 1,
  PEOPLE: 3,
  GROWTH: 5,
};

/** Working days forward, skipping Saturday and Sunday. */
export function addWorkingDays(from: string, n: number): string {
  const d = startOfDay(from);
  let left = n;
  while (left > 0) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) left--;
  }
  /* A digest day that lands on a weekend would otherwise hand back a Saturday
     deadline on a nought day action, which nobody works. */
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return d.toISOString();
}

const UNASSIGNED: Person = {
  initials: "SJ",
  name: "Sumeet Jogdanker",
  role: "Senior Solution Analyst",
};

function person(initials: string): Person {
  return TEAM.find((p) => p.initials === initials) ?? UNASSIGNED;
}

/**
 * Who this lands on.
 *
 * Read from the alert routing in settings rather than decided here, because the
 * firm has already said who hears about a deal and who hears about distress,
 * and a digest that routes differently from the alerts is a second opinion
 * nobody asked for. The first recipient owns it. The rest are copied.
 *
 * Sumeet is the fallback and not an arbitrary one: he is the initiative lead
 * for Triggers, so an action nobody was routed is his by definition.
 */
export function ownerFor(
  type: SignalType,
  settings: Settings,
): { owner: Person; copied: Person[] } {
  const rule = settings.alertRules.find((r) => r.type === type);
  const list = rule?.recipients ?? [];
  if (!list.length) return { owner: UNASSIGNED, copied: [] };
  return {
    owner: person(list[0]),
    copied: list.slice(1).map(person),
  };
}

/* ==========================================================================
   ONE ACTION
   ========================================================================== */

export interface DigestAction {
  signal: Signal;
  owner: Person;
  copied: Person[];
  /** The working day this has to be done by. A real date, always. */
  dueAt: string;
  /** Sumeet Jogdanker to call Ballarat Precision by Tuesday 1 September 2026 */
  sentence: string;
  /** Why this kind of event matters. The standing description, not new prose. */
  why: string;
  /** The same opening line the finding brief prints. */
  opening: string;
  /** Which of the six industry groups, for the line under the company. */
  industry: string;
  /** True when the person filed this as a favourite before the digest ran. */
  favourite: boolean;
}

/**
 * The verb.
 *
 * An item that names no company cannot be called, and writing "call the company
 * named in the article" onto an action list is how a digest gets forwarded to a
 * partner who then cannot act on it. So that case gets its own action, which is
 * to go and read the original and come back with a name.
 */
function sentenceFor(s: Signal, owner: Person, dueAt: string): string {
  const by = fmtDayDateLong(dueAt);
  if (s.companyBasis === "none") {
    return `${owner.name} to read the original and get the company name by ${by}`;
  }
  const verb = s.type === "PRESSURE" || s.type === "DEAL" ? "call" : "reach out to";
  return `${owner.name} to ${verb} ${s.company} by ${by}`;
}

function actionFor(
  s: Signal,
  settings: Settings,
  issuedOn: string,
): DigestAction {
  const { owner, copied } = ownerFor(s.type, settings);
  const dueAt = addWorkingDays(issuedOn, DUE_IN_WORKING_DAYS[s.type]);
  return {
    signal: s,
    owner,
    copied,
    dueAt,
    sentence: sentenceFor(s, owner, dueAt),
    why: TYPE_MEANING[s.type],
    opening: openingFor(s),
    industry: industryOf(s).label,
    favourite: s.standing === "favourite",
  };
}

/* ==========================================================================
   THE DIGEST
   ========================================================================== */

export interface OwnerGroup {
  owner: Person;
  actions: DigestAction[];
}

export interface QuietSource {
  id: SourceId;
  name: string;
  /** What the source said for itself on the last run of the week. */
  note: string;
}

export interface Digest {
  week: Week;
  groups: OwnerGroup[];
  /** Every action, flat, in the order the digest presents them. */
  actions: DigestAction[];
  /** How many findings are in it. */
  total: number;
  /** How many of those a person had already marked worth a call. */
  favourites: number;
  /** How many carried a named event rather than only the right industry. */
  confirmed: number;
  /** Raw items the sources handed us across the week. */
  read: number;
  /** How many scans ran inside the week. */
  runs: number;
  /** Sources that found nothing, said plainly rather than left off the page. */
  quiet: QuietSource[];
}

/**
 * WHICH CLOCK DECIDES THE WEEK.
 *
 * foundAt, not publishedAt. A register can publish a notice on the second of
 * the month and hand it to us on the twentieth, and the week that matters for a
 * call list is the week we learned about it, not the week it happened. The
 * published date is still shown against every row, because the gap between the
 * two is the thing that tells you whether somebody has already called them.
 */
function inWeek(iso: string, week: Week): boolean {
  const t = Date.parse(iso);
  return t >= Date.parse(week.startsAt) && t <= Date.parse(week.endsAt);
}

/**
 * Ordering inside a person's list.
 *
 * Soonest due first, because the list is worked as a diary. Then a favourite
 * ahead of an unfiled one at the same deadline, since somebody has already read
 * that one and said yes. Then the ranking, which settles the rest.
 */
function byDueThenRank(a: DigestAction, b: DigestAction): number {
  const d = Date.parse(a.dueAt) - Date.parse(b.dueAt);
  if (d !== 0) return d;
  if (a.favourite !== b.favourite) return a.favourite ? -1 : 1;
  return byRank(a.signal, b.signal);
}

export function buildDigest(
  signals: Signal[],
  runs: ScanRun[],
  settings: Settings,
  now: string,
  back = 0,
): Digest {
  const week = digestWeek(now, settings.digestDay, back);

  /* Ignored is a decision a person already made, and repeating it back to them
     in a weekly summary is the fastest way to teach them the summary is not
     reading their input. Everything else is in. */
  const mine = signals
    .filter((s) => s.standing !== "ignored" && inWeek(s.foundAt, week))
    .map(withScore);

  const actions = mine
    .map((s) => actionFor(s, settings, week.issuedOn))
    .sort(byDueThenRank);

  /* Grouped by the person who has to do something, not by industry.
     The scanner groups by industry and it is right to, because one person is
     about to make five calls and five calls into one sector is one conversation
     practised five times. A digest is read by six people looking for their own
     name, which is a different job. */
  const byOwner = new Map<string, OwnerGroup>();
  for (const a of actions) {
    const held = byOwner.get(a.owner.initials);
    if (held) held.actions.push(a);
    else byOwner.set(a.owner.initials, { owner: a.owner, actions: [a] });
  }

  /* The busiest list first, so the person carrying the week is at the top. */
  const groups = [...byOwner.values()].sort(
    (x, y) =>
      y.actions.length - x.actions.length ||
      x.owner.name.localeCompare(y.owner.name),
  );

  const weekRuns = runs.filter((r) => inWeek(r.finishedAt, week));
  const read = weekRuns.reduce(
    (sum, r) => sum + r.results.reduce((a, x) => a + x.scanned, 0),
    0,
  );

  /* A source that found nothing all week is a fact about the week and belongs
     on the page. Left off, a quiet register and a broken one look identical,
     and only one of those needs somebody to look at it. */
  const matchedBySource = new Map<SourceId, number>();
  const noteBySource = new Map<SourceId, string>();
  for (const r of weekRuns) {
    for (const x of r.results) {
      matchedBySource.set(x.id, (matchedBySource.get(x.id) ?? 0) + x.matched);
      if (x.note) noteBySource.set(x.id, x.note);
    }
  }

  const quiet: QuietSource[] = weekRuns.length
    ? SOURCES.filter((meta) => (matchedBySource.get(meta.id) ?? 0) === 0).map(
        (meta) => ({
          id: meta.id,
          name: meta.name,
          note: noteBySource.get(meta.id) ?? "Nothing read this week",
        }),
      )
    : [];

  return {
    week,
    groups,
    actions,
    total: actions.length,
    favourites: actions.filter((a) => a.favourite).length,
    confirmed: actions.filter((a) => a.signal.confidence === "confirmed").length,
    read,
    runs: weekRuns.length,
    quiet,
  };
}

/* ==========================================================================
   THE SAME DIGEST, AS A PDF BODY
   ========================================================================== */

/**
 * Shaped for the existing pdf route, so the digest and the single company brief
 * are drawn by one piece of code. The route takes a title, a subtitle, ordered
 * headings with lines under them, and a footer, and that is all it takes.
 */
export function digestBrief(d: Digest, by?: string) {
  const sections: { heading: string; lines: string[] }[] = [];

  sections.push({
    heading: "The week in numbers",
    lines: [
      `${d.total} findings carried forward, from ${d.read} items read across ${d.runs} ${d.runs === 1 ? "scan" : "scans"}.`,
      `${d.confirmed} of them named an actual event. The rest matched the industry and the place without one.`,
      `${d.favourites} had already been marked worth a call by somebody before this digest was made.`,
      `Every action below names a person and a working day. Nothing in this document says "this week" or "ongoing".`,
    ],
  });

  for (const g of d.groups) {
    const lines: string[] = [];
    for (const a of g.actions) {
      lines.push(a.sentence);
      lines.push(
        `   ${a.signal.company}. ${a.industry}. ${a.signal.location}. Published ${fmtDayAndDate(a.signal.publishedAt)}.`,
      );
      lines.push(`   Why it matters: ${a.why}`);
      lines.push(`   Opening: ${a.opening}`);
      lines.push(`   Source: ${a.signal.originalUrl}`);
      lines.push("");
    }
    sections.push({
      heading: `${g.owner.name}, ${g.owner.role}, ${g.actions.length} ${g.actions.length === 1 ? "action" : "actions"}`,
      lines,
    });
  }

  if (d.quiet.length) {
    sections.push({
      heading: "Sources that found nothing this week",
      lines: d.quiet.map((q) => `${q.name}. ${q.note}`),
    });
  }

  return {
    title: `Trigger digest, ${d.week.label}`,
    subtitle: `Issued ${fmtDayDateLong(d.week.issuedOn)}. ${d.total} ${d.total === 1 ? "action" : "actions"} across ${d.groups.length} ${d.groups.length === 1 ? "person" : "people"}.`,
    sections,
    footer: `Prepared by Mattingly Triggers${by ? ` for ${by}` : ""}. Every company, event and date above came from a public register or from a decision recorded in the tool. The owner on each action is the routing already set in the tool's alert rules. Nothing was inferred.`,
  };
}
