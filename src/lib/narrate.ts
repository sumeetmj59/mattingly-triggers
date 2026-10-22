import { BUILD_ORDER, QUERIES, SOURCE_BY_ID, TRADE_FEEDS } from "./sources";
import { PLANNING_AREAS } from "./planning";
import { TYPE_LABEL } from "./format";
import type { ScanRun, SourceId } from "./types";

/**
 * WHAT THE SCAN SAYS WHILE IT RUNS.
 *
 * The console has to be readable. That is the whole requirement, and it is at
 * odds with the fetch, which comes back in five to nine seconds. So the two are
 * decoupled: the network runs at network speed and the narration runs at
 * reading speed, and the report is held until the narration has finished
 * saying what was found.
 *
 * The honesty rule for this file: every line is either a fact from sources.ts
 * about where we look, or a number the run actually returned, or the name of a
 * company the run actually found. There is no filler, no invented company, and
 * no fake progress. A scan that looked busy and said nothing true would be the
 * most expensive thing we could put in front of a partner.
 *
 * Two halves. The opening is built before the fetch lands, from the registered
 * query sets, so there is something real to read from the first instant. The
 * closing is built from the run itself.
 */

export type LineKind = "stage" | "probe" | "ok" | "cut" | "hit" | "wait";

export interface Line {
  kind: LineKind;
  /** Which register this line belongs to. Lights that node on the dish. */
  src?: SourceId;
  /** Left hand column. Short, fixed width, so the log reads as a column. */
  tag: string;
  text: string;
  /** How long to hold before the next line. Milliseconds. */
  hold: number;
  /**
   * The number this line is reporting, so the counters on the left move with
   * the log rather than jumping to a total the moment the fetch lands. The
   * counters are then always the sum of what is on screen, which is the only
   * version a person can check.
   */
  n?: number;
}

/** Reading pace. Slow enough to follow, short enough not to be a wait. */
const PACE = {
  stage: 820,
  probe: 620,
  ok: 540,
  cut: 760,
  hit: 430,
  wait: 900,
} as const;

function line(kind: LineKind, tag: string, text: string, src?: SourceId): Line {
  return { kind, tag, text, src, hold: PACE[kind] };
}

const TAG: Record<SourceId, string> = {
  accc: "ACCC",
  asic: "ASIC",
  asx: "ASX",
  planning: "PLAN",
  trade: "TRADE",
  news: "NEWS",
};

/**
 * The opening. Six registers, named one at a time, each followed by what we
 * actually ask it. Roughly eleven seconds, which is long enough that the fetch
 * has almost always landed by the end of it.
 */
export function openingLines(): Line[] {
  const out: Line[] = [];
  out.push(line("stage", "RUN", "Opening the Australian public record"));

  for (const id of BUILD_ORDER) {
    const meta = SOURCE_BY_ID[id];
    out.push(line("stage", TAG[id], `${meta.name}  ·  ${meta.host}`, id));

    const qs = QUERIES[id] ?? [];
    for (const q of qs.slice(0, 2)) {
      out.push(line("probe", TAG[id], `asking   ${q}`, id));
    }

    /* A couple of registers can say something more specific than a query
       label, so they do. These are the actual feeds and areas being read. */
    if (id === "trade") {
      const host = (u: string) => {
        try {
          return new URL(u).hostname.replace(/^www\./, "");
        } catch {
          return u;
        }
      };
      out.push(
        line("probe", TAG[id], `reading  ${TRADE_FEEDS.map(host).slice(0, 3).join(", ")}`, id),
      );
    }
    if (id === "planning") {
      out.push(
        line("probe", TAG[id], `reading  ${PLANNING_AREAS.length} council areas`, id),
      );
    }
  }

  return out;
}

/** Held while the network is still out, so the log never stalls in silence. */
export function waitingLine(n: number): Line {
  const says = [
    "still reading, the registers answer at their own pace",
    "waiting on the slowest register",
    "holding for the last answer",
  ];
  return line("wait", "RUN", says[n % says.length]);
}

/**
 * The closing, built from the run. What each register returned, what was cut
 * and why, then the companies themselves, one at a time.
 */
export function closingLines(run: ScanRun): Line[] {
  const out: Line[] = [];

  out.push(line("stage", "RUN", "Registers answered"));
  for (const r of run.results) {
    const meta = SOURCE_BY_ID[r.id];
    out.push({
      ...line(
        "ok",
        TAG[r.id],
        r.live === false
          ? `not wired  ${r.note ?? ""}`.trim()
          : `${r.scanned.toLocaleString()} read, ${r.matched.toLocaleString()} matched  ·  ${meta.host}`,
        r.id,
      ),
      n: r.scanned,
    });
  }

  const cuts = run.rejected?.counts;
  if (cuts) {
    out.push(line("stage", "RUN", "Putting it through the filters"));
    const cutLine = (n: number, why: string) => ({
      ...line("cut", "CUT", `${n.toLocaleString()} ${why}`),
      n,
    });
    if (cuts.stale)
      out.push(cutLine(cuts.stale, "too old, past the sixty day ceiling"));
    if (cuts.industry)
      out.push(
        cutLine(
          cuts.industry,
          "outside manufacturing, packaging, waste, logistics and building supplies",
        ),
      );
    if (cuts.place)
      out.push(cutLine(cuts.place, "with no Australian locality named"));
    if (cuts.reading)
      out.push(cutLine(cuts.reading, "read in full and thrown out anyway"));
    if (cuts.held)
      out.push(cutLine(cuts.held, "right industry, nothing had happened"));
  }

  const signals = run.signals ?? [];
  if (signals.length) {
    out.push(line("stage", "RUN", "What is left"));
    /* Capped, because a hundred names at reading pace is a minute of staring.
       The table underneath carries every one of them. */
    for (const s of signals.slice(0, 20)) {
      const money = s.valueDisplay ? `  ·  ${s.valueDisplay}` : "";
      out.push(
        line(
          "hit",
          TAG[s.source],
          `${s.company}  ·  ${TYPE_LABEL[s.type]}${money}`,
          s.source,
        ),
      );
    }
    if (signals.length > 20) {
      out.push(line("ok", "RUN", `and ${signals.length - 20} more below`));
    }
  }

  out.push(line("stage", "RUN", "Done"));
  return out;
}
