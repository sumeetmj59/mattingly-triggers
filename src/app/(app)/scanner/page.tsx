"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useStore } from "@/lib/store";
import { SOURCES } from "@/lib/sources";
import { ScanConsole } from "@/components/ScanConsole";
import { SummaryDrawer } from "@/components/SummaryDrawer";
import { PulsePanel } from "@/components/PulsePanel";
import { QualityCheck } from "@/components/QualityCheck";
import { shortIncome } from "@/lib/size";
import {
  closingLines,
  openingLines,
  waitingLine,
  type Line,
} from "@/lib/narrate";
import {
  daysBetween,
  fmtDate,
  NOW_ISO,
  TYPE_COLOR,
  TYPE_LABEL,
} from "@/lib/format";
import type { ScanRun, Signal, SourceId } from "@/lib/types";

/**
 * THE SCANNER. ONE PAGE, THREE STATES.
 *
 * Ready, reading, report. You sign in and land on ready. You press the button
 * and watch it read. It finishes and the report is underneath, on the same
 * page, in the same colours. There is nowhere else to go and nothing else on
 * the screen, because this is what the tool is for.
 *
 * The one engineering decision worth stating: the narration and the network are
 * deliberately not tied together. The fetch comes back in five to nine seconds
 * and a person cannot read six registers worth of work in five seconds. So the
 * scan starts the fetch immediately, narrates the opening at reading pace from
 * the registered query sets, and holds the report until it has finished saying
 * what came back. Skip is always there for the second time you watch it.
 *
 * What it is not: a fake progress bar. Every number on screen is from the run,
 * every query named is the query in sources.ts, every company named was found.
 */

type Phase = "ready" | "reading" | "report";

const SOURCE_LABEL: Record<SourceId, string> = {
  accc: "ACCC",
  asic: "ASIC",
  asx: "ASX",
  planning: "Planning",
  trade: "Trade press",
  news: "News",
};

function agoLabel(iso: string, now: string): string {
  const d = daysBetween(iso, now);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

/**
 * HOW FAR BACK YOU ARE LOOKING.
 *
 * Signing in no longer drops you into an old report, so the previous results
 * have to live somewhere. They live here, as windows rather than as a list of
 * runs, because nobody wants to pick between four scans from last Tuesday. They
 * want everything the tool has found this week.
 */
const WINDOWS = [
  { key: 1, label: "Today" },
  { key: 2, label: "Yesterday" },
  { key: 7, label: "Last 7 days" },
  { key: 15, label: "Last 15 days" },
  { key: 30, label: "Last 30 days" },
] as const;

export default function ScannerPage() {
  const { signals, lastRun, recordRun, mergeSignals, setStanding } = useStore();

  const [phase, setPhase] = useState<Phase>("ready");
  const [lines, setLines] = useState<Line[]>([]);
  const [counts, setCounts] = useState({ read: 0, kept: 0, cut: 0 });
  const [error, setError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  /*
   * Newest first by default, not biggest.
   *
   * Sorting by value meant the largest deal of the last two months sat at the
   * top of every morning until it aged out, and the thing that happened
   * yesterday was below the fold. The question this tool answers is what has
   * just happened. Biggest first is still one click away.
   */
  const [sort, setSort] = useState<"value" | "newest" | "company">("newest");
  /**
   * Null means this report is the scan that just ran. A number means somebody
   * opened a window of earlier results, and the heading has to say so rather
   * than claiming the tool just found them.
   */
  const [window_, setWindow] = useState<number | null>(null);
  /** Which finding has its summary panel open. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [pulseOpen, setPulseOpen] = useState(false);

  /* The narration queue, and the run as soon as it lands. Refs rather than
     state because the ticker reads them on every beat and must not restart. */
  const queue = useRef<Line[]>([]);
  const landed = useRef<ScanRun | null>(null);
  const closed = useRef(false);
  const timer = useRef<number | null>(null);
  const waits = useRef(0);

  /*
   * No report on arrival, ever.
   *
   * This used to open straight onto the last report if one was held, which made
   * the first thing you saw after signing in a page of findings you had not
   * asked for and could not date. Signing in means you are about to scan.
   * Earlier results are a deliberate click, below the button.
   */

  /**
   * The store's functions, held in a ref.
   *
   * This is the fix for a scan that reached the end, wrote its run to the
   * store, and then sat on the reading screen forever with an empty table.
   * The ticker schedules itself with setTimeout, so each beat runs inside the
   * closure it was created in. finish lived in a useCallback whose identity
   * changed every time the store value changed, which it does on every scan, so
   * the chain could end up calling one generation of finish while the screen
   * was rendered by another. Through a ref there is only ever one.
   */
  const api = useRef({ mergeSignals, recordRun });
  api.current = { mergeSignals, recordRun };

  /* What was already held when a scan starts, so new can be told from seen. */
  const heldRef = useRef(signals);
  heldRef.current = signals;

  /**
   * WHAT CHANGED THIS MORNING.
   *
   * The report used to answer the same way whether the scan had turned up six
   * new acquisitions or had read nine hundred items and found nothing it had
   * not shown you yesterday. Those are completely different mornings and the
   * screen has to say which one it is, including naming the registers that gave
   * us nothing, because a quiet ACCC is information and a silent ACCC is a bug.
   */
  const [change, setChange] = useState<{
    fresh: number;
    lines: { id: SourceId; text: string; good: boolean }[];
  } | null>(null);

  const stop = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const finish = useCallback(() => {
    stop();
    const run = landed.current;
    if (run) {
      /* Work out what is new before merging, because after the merge every
         finding looks equally held and the difference is gone. */
      const held = new Set(heldRef.current.map((s) => s.id));
      const found = run.signals ?? [];
      const fresh = found.filter((s) => !held.has(s.id));

      const lines = SOURCES.map((meta) => {
        const r = run.results.find((x) => x.id === meta.id);
        const mine = found.filter((s) => s.source === meta.id).length;
        const mineFresh = fresh.filter((s) => s.source === meta.id).length;

        if (!r || r.live === false) {
          return {
            id: meta.id,
            good: false,
            text: `${meta.name} is not reading yet. ${r?.note ?? ""}`.trim(),
          };
        }
        if (r.scanned === 0) {
          return {
            id: meta.id,
            good: false,
            text: `${meta.name} answered but published nothing this morning.`,
          };
        }
        if (mineFresh > 0) {
          return {
            id: meta.id,
            good: true,
            text: `${meta.name} published ${r.scanned.toLocaleString()} items and ${mineFresh} of them are new to you.`,
          };
        }
        return {
          id: meta.id,
          good: false,
          text: `${meta.name} published ${r.scanned.toLocaleString()} items and nothing in them was new${mine > 0 ? `, the ${mine} from here you have already seen` : ""}.`,
        };
      });

      setChange({ fresh: fresh.length, lines });
      api.current.mergeSignals(found);
      api.current.recordRun(run);
    }
    setPhase("report");
  }, [stop]);

  /**
   * The deadline.
   *
   * Whatever else happens, the reading screen ends. A register that never
   * answers, a fetch that hangs, a bug in the queue: none of them may leave
   * somebody looking at a spinning dish during a demo. Ninety seconds is far
   * past the longest honest run, so reaching it means something is wrong, and
   * the right thing to do when something is wrong is show what we have.
   */
  const deadline = useRef<number | null>(null);

  /** One beat. Takes the next line, moves the counters, schedules the next. */
  const beat = useCallback(() => {
    if (deadline.current && Date.now() > deadline.current) {
      finish();
      return;
    }
    const next = queue.current.shift();

    if (!next) {
      /* Opening is spent. Either the run has landed and the closing can be
         queued, or we are still waiting and say so rather than freezing. */
      if (landed.current && !closed.current) {
        closed.current = true;
        queue.current.push(...closingLines(landed.current));
        timer.current = window.setTimeout(beat, 300);
        return;
      }
      if (landed.current && closed.current) {
        finish();
        return;
      }
      const w = waitingLine(waits.current++);
      setLines((prev) => [...prev, w]);
      timer.current = window.setTimeout(beat, w.hold);
      return;
    }

    setLines((prev) => [...prev, next]);
    setCounts((c) => ({
      read: c.read + (next.kind === "ok" ? (next.n ?? 0) : 0),
      kept: c.kept + (next.kind === "hit" ? 1 : 0),
      cut: c.cut + (next.kind === "cut" ? (next.n ?? 0) : 0),
    }));

    timer.current = window.setTimeout(beat, next.hold);
  }, [finish]);

  function scan() {
    if (phase === "reading") return;
    setError(null);
    setLines([]);
    setCounts({ read: 0, kept: 0, cut: 0 });
    setWindow(null);
    queue.current = openingLines();
    landed.current = null;
    closed.current = false;
    waits.current = 0;
    deadline.current = Date.now() + 90_000;
    setPhase("reading");

    /* The network, at network speed. */
    fetch("/api/scan", { method: "POST" })
      .then((r) => r.json())
      .then((data: { ok: boolean; run?: ScanRun; error?: string }) => {
        if (!data.ok || !data.run) {
          setError(data.error ?? "The scan did not complete");
          stop();
          setPhase("ready");
          return;
        }
        landed.current = data.run;
      })
      .catch(() => {
        setError("Could not reach the scanner");
        stop();
        setPhase("ready");
      });

    /* The narration, at reading speed. */
    stop();
    timer.current = window.setTimeout(beat, 260);
  }

  /* ----------------------------------------------------------- the report */

  /**
   * Removed companies stay in the store and stay visible, struck through, for
   * the rest of the session. Vanishing a row the instant somebody presses
   * Remove gives them no way to tell whether they hit the right one, and the
   * next scan clears them out anyway.
   */
  /**
   * THE REPORT IS THIS SCAN, NOT EVERYTHING WE HAVE EVER HELD.
   *
   * This is the fault behind "Cleanaway is still sitting on top after thirty
   * days". The report was the union of every finding in the browser, and the
   * store keeps them for sixty days, so a $6.5bn deal from October was still
   * being ranked above everything the scan found this morning. Press scan, see
   * last month: that is not a scanner, it is an archive with a button on it.
   *
   * The report now shows what the run returned. Looking further back is a
   * deliberate click on one of the earlier result windows, which is where that
   * behaviour belonged all along.
   */
  const open = useMemo(() => {
    const fromRun = lastRun?.signals?.length
      ? new Set(lastRun.signals.map((s) => s.id))
      : null;
    if (!fromRun) return signals;
    /* Read from the store rather than from the run, so a company you filed
       keeps its standing instead of reverting on every scan. */
    return signals.filter((s) => fromRun.has(s.id));
  }, [signals, lastRun]);

  /** Everything found inside a window, by our clock rather than the source's. */
  const inWindow = useCallback(
    (days: number) =>
      signals.filter((s) => daysBetween(s.foundAt, NOW_ISO) < days),
    [signals],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = window_ === null ? open : inWindow(window_);
    if (q) {
      list = list.filter((s) =>
        `${s.company} ${s.subCategory ?? s.sector} ${s.location} ${s.headline}`
          .toLowerCase()
          .includes(q),
      );
    }
    const out = [...list];
    if (sort === "company") out.sort((a, b) => a.company.localeCompare(b.company));
    else if (sort === "newest")
      out.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
    else
      out.sort((a, b) => {
        const av = a.value ?? -1;
        const bv = b.value ?? -1;
        if (av !== bv) return bv - av;
        return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
      });
    return out;
  }, [open, inWindow, window_, query, sort]);

  const activeSrc =
    lines.length > 0 ? (lines[lines.length - 1].src ?? null) : null;
  const totalRead = lastRun?.results.reduce((n, r) => n + r.scanned, 0) ?? 0;

  /* ================================================================ render */

  const openSignal = openId ? rows.find((s) => s.id === openId) : null;

  return (
    <main className="console relative min-h-[calc(100vh-69px)] overflow-hidden">
      {phase === "reading" && <div className="scanline" aria-hidden />}

      {openSignal && (
        <SummaryDrawer signal={openSignal} onClose={() => setOpenId(null)} />
      )}
      {pulseOpen && <PulsePanel onClose={() => setPulseOpen(false)} />}

      <div className="relative z-10 mx-auto w-full max-w-[1480px] px-10 py-14">
        {/* ------------------------------------------------------- READY */}
        {phase === "ready" && (
          <div className="a-rise flex min-h-[62vh] flex-col items-center justify-center text-center">
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.34em",
                color: "var(--color-gold)",
              }}
            >
              SIX REGISTERS · ONE READ
            </div>

            <h1
              className="mt-6 font-bold"
              style={{
                fontSize: 64,
                lineHeight: 1.02,
                letterSpacing: "-0.02em",
                color: "#fff",
              }}
            >
              Nothing read yet today
            </h1>

            <button
              onClick={scan}
              className="radar enter relative mt-12"
              style={{ padding: "22px 58px", fontSize: 14, minWidth: 260 }}
            >
              SCAN NOW
            </button>

            {error && (
              <p
                className="a-fade mt-6 font-semibold"
                style={{ fontSize: 13, color: "#e0795a" }}
              >
                {error}
              </p>
            )}

            {/* ------------------------------------------- earlier results */}
            {signals.length > 0 && (
              <div className="mt-16">
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: "0.26em",
                    color: "rgba(255,255,255,0.34)",
                  }}
                >
                  OR OPEN EARLIER RESULTS
                </div>
                <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                  {WINDOWS.map((w) => {
                    const n = inWindow(w.key).length;
                    return (
                      <button
                        key={w.key}
                        onClick={() => {
                          setWindow(w.key);
                          setPhase("report");
                        }}
                        disabled={n === 0}
                        className="rounded-[999px] px-5 py-2.5 font-semibold transition-all"
                        style={{
                          fontSize: 12,
                          background: "transparent",
                          color:
                            n === 0
                              ? "rgba(255,255,255,0.22)"
                              : "rgba(255,255,255,0.8)",
                          border: `1px solid rgba(255,255,255,${n === 0 ? 0.1 : 0.26})`,
                          cursor: n === 0 ? "default" : "pointer",
                        }}
                      >
                        {w.label}
                        <span
                          className="counter ml-2"
                          style={{
                            color:
                              n === 0
                                ? "rgba(255,255,255,0.22)"
                                : "var(--color-gold)",
                          }}
                        >
                          {n}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-16 flex flex-wrap justify-center gap-x-9 gap-y-3">
              {SOURCES.map((s) => (
                <div key={s.id} className="flex items-center gap-2">
                  <span
                    className={`inline-block rounded-full ${s.live ? "dot-live" : ""}`}
                    style={{
                      width: 5,
                      height: 5,
                      background: s.live
                        ? "var(--color-gold)"
                        : "rgba(255,255,255,0.22)",
                    }}
                    aria-hidden
                  />
                  <span
                    style={{
                      fontSize: 11,
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      color: s.live
                        ? "rgba(255,255,255,0.72)"
                        : "rgba(255,255,255,0.3)",
                    }}
                  >
                    {s.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ----------------------------------------------------- READING */}
        {phase === "reading" && (
          <div className="a-fade">
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.34em",
                color: "var(--color-gold)",
              }}
            >
              READING
            </div>
            <h1
              className="mt-4 mb-11 font-bold"
              style={{ fontSize: 42, letterSpacing: "-0.02em", color: "#fff" }}
            >
              Going through the Australian public record
            </h1>

            <ScanConsole
              lines={lines}
              active={activeSrc}
              read={counts.read}
              kept={counts.kept}
              cut={counts.cut}
              onSkip={finish}
            />
          </div>
        )}

        {/* ------------------------------------------------------ REPORT */}
        {phase === "report" && (
          <div className="a-rise">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <div>
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: "0.34em",
                    color: "var(--color-gold)",
                  }}
                >
                  {window_ === null ? "REPORT" : "EARLIER RESULTS"}
                </div>
                <h1
                  className="mt-4 font-bold"
                  style={{
                    fontSize: 56,
                    letterSpacing: "-0.02em",
                    color: "#fff",
                  }}
                >
                  {/* Articles, not companies. Bianca's point, and she is right:
                      a row is one thing a register or a publisher put out. Two
                      filings about the same business are two articles and one
                      company, and calling them two companies overstates the
                      morning. */}
                  <span className="counter" style={{ color: "var(--color-gold)" }}>
                    {rows.length}
                  </span>{" "}
                  {rows.length === 1 ? "article" : "articles"} found
                </h1>
                <p
                  className="mt-4"
                  style={{ fontSize: 14, color: "rgba(255,255,255,0.6)" }}
                >
                  {window_ === null
                    ? `Read ${totalRead.toLocaleString()} items. Kept these.`
                    : `Everything found in the ${
                        WINDOWS.find((w) => w.key === window_)?.label.toLowerCase() ??
                        "window"
                      }.`}
                </p>
              </div>

              <div className="flex gap-3">
                {window_ !== null && (
                  <button
                    onClick={() => {
                      setWindow(null);
                      setPhase("ready");
                    }}
                    className="pill"
                    style={{
                      borderColor: "rgba(255,255,255,0.28)",
                      color: "rgba(255,255,255,0.75)",
                    }}
                  >
                    Back
                  </button>
                )}
                <button onClick={scan} className="enter" style={{ minWidth: 180 }}>
                  SCAN AGAIN
                </button>
              </div>
            </div>

            {/* ------------------------------------------- what changed */}
            {window_ === null && change && (
              <div
                className="mt-10 rounded-[14px] p-7"
                style={{
                  background: "#151b19",
                  border: "1px solid rgba(255,255,255,0.12)",
                }}
              >
                <div
                  style={{
                    fontSize: 10,
                    fontWeight: 700,
                    letterSpacing: "0.24em",
                    textTransform: "uppercase",
                    color: "var(--color-gold)",
                  }}
                >
                  What changed since your last scan
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                  <p className="font-bold" style={{ fontSize: 20, color: "#fff" }}>
                    {change.fresh === 0
                      ? "Nothing new this morning. Everything below you have seen before."
                      : `${change.fresh} new since you last looked.`}
                  </p>
                  {/* The answer to "how do I know it is really live". Opens the
                      raw register state, before any filter, with dates on it. */}
                  <button
                    onClick={() => setPulseOpen(true)}
                    className="pill shrink-0"
                    style={{
                      borderColor: "rgba(255,255,255,0.28)",
                      color: "rgba(255,255,255,0.78)",
                    }}
                  >
                    Prove it is reading live
                  </button>
                </div>

                <div className="mt-5 grid gap-x-10 gap-y-2 lg:grid-cols-2">
                  {change.lines.map((l) => (
                    <div key={l.id} className="flex items-start gap-3">
                      <span
                        className="mt-1.5 inline-block shrink-0 rounded-full"
                        style={{
                          width: 6,
                          height: 6,
                          background: l.good ? "#8fbf7a" : "rgba(255,255,255,0.28)",
                        }}
                        aria-hidden
                      />
                      <span
                        style={{
                          fontSize: 13,
                          lineHeight: 1.6,
                          color: l.good
                            ? "rgba(255,255,255,0.86)"
                            : "rgba(255,255,255,0.5)",
                        }}
                      >
                        {l.text}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Runs itself on every scan. See QualityCheck for why it is not
                something anybody has to remember to do. */}
            <QualityCheck signals={rows} />

            {/* controls */}
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search a company, an industry or a suburb"
                className="field flex-1"
                style={{ minWidth: 300 }}
              />
              {(
                [
                  ["value", "Biggest first"],
                  ["newest", "Newest first"],
                  ["company", "A to Z"],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setSort(k)}
                  className="rounded-[999px] px-5 py-3 font-semibold transition-all"
                  style={{
                    fontSize: 12,
                    background:
                      sort === k ? "var(--color-gold)" : "transparent",
                    color: sort === k ? "#101820" : "rgba(255,255,255,0.7)",
                    border:
                      sort === k
                        ? "1px solid var(--color-gold)"
                        : "1px solid rgba(255,255,255,0.22)",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              className="mt-7 overflow-hidden rounded-[14px]"
              style={{
                /* Opaque. See the note on table.tbl.tbl-dark in globals.css:
                   a translucent panel picks up the page glow and the right
                   hand columns go black. */
                background: "#151b19",
                border: "1px solid rgba(255,255,255,0.12)",
                boxShadow: "0 24px 60px rgba(0,0,0,0.38)",
              }}
            >
              <table className="tbl tbl-dark">
                <thead>
                  <tr>
                    <th style={{ width: "28%" }}>Company</th>
                    <th style={{ width: "15%" }}>Industry</th>
                    <th style={{ width: "13%" }}>Size</th>
                    <th style={{ width: "11%" }}>Value published</th>
                    <th style={{ width: "14%" }}>Released</th>
                    <th style={{ width: "7%" }}>Where</th>
                    <th style={{ width: "12%" }} />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s, i) => (
                    <Row
                      key={s.id}
                      s={s}
                      index={i}
                      onFavourite={() =>
                        setStanding(
                          s.id,
                          s.standing === "favourite" ? "unseen" : "favourite",
                        )
                      }
                      onRemove={() =>
                        setStanding(
                          s.id,
                          s.standing === "ignored" ? "unseen" : "ignored",
                        )
                      }
                      onSummary={() => setOpenId(s.id)}
                    />
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-16 text-center">
                        <span style={{ fontSize: 14, color: "#fff" }}>
                          Nothing matches that search.
                        </span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <p
              className="mt-4"
              style={{ fontSize: 11, color: "rgba(255,255,255,0.42)" }}
            >
              Value published is the figure the source itself named. An empty
              cell means the register did not state one. Nothing here is
              estimated.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

/* ------------------------------------------------------------------- size */

/**
 * The size cell.
 *
 * Three states and they must not be confusable. A figure means the ATO
 * published one for that exact entity. Too big means it published one above
 * $500m. Not published means there is no entry, which for most of our band is
 * the normal answer rather than a gap, because the file starts at $100m.
 */
function SizeCell({ s }: { s: Signal }) {
  const size = s.size;

  if (!size || size.band === "unknown") {
    return (
      <span
        style={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}
        title="The ATO transparency file starts at $100m of total income. No entry means under that, or not an Australian taxpayer."
      >
        Not published
      </span>
    );
  }

  const tooBig = size.band === "too big";
  return (
    <span
      title={`${size.matchedName ?? s.company}. ATO total income ${size.year}, matched by ${size.basis}.`}
    >
      <span
        className="counter"
        style={{
          fontSize: 14,
          color: tooBig ? "#e0795a" : "#8fbf7a",
        }}
      >
        {size.income ? shortIncome(size.income) : ""}
      </span>
      <span
        className="mt-0.5 block"
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
          color: tooBig ? "#e0795a" : "rgba(255,255,255,0.45)",
        }}
      >
        {tooBig ? "Too big" : "In band"}
      </span>
    </span>
  );
}

/* -------------------------------------------------------------------- a row */

function Row({
  s,
  index,
  onFavourite,
  onRemove,
  onSummary,
}: {
  s: Signal;
  index: number;
  onFavourite: () => void;
  onRemove: () => void;
  onSummary: () => void;
}) {
  const fav = s.standing === "favourite";
  const removed = s.standing === "ignored";

  /* A removed row stays on screen, dimmed and struck through, until the next
     scan. Vanishing it on the click leaves no way to tell whether the right
     one was hit, and no way back. */
  const dim = removed ? 0.34 : 1;

  return (
    <tr
      className="a-in edge"
      style={
        {
          animationDelay: `${Math.min(index, 18) * 20}ms`,
          "--edge": removed ? "rgba(255,255,255,0.18)" : TYPE_COLOR[s.type],
          opacity: dim,
        } as React.CSSProperties
      }
    >
      {/*
        Company, and clicking it opens the source.

        It used to open our own brief, which is a summary of a page the person
        is going to want to read anyway. The first question on seeing a company
        is what actually happened, and the answer to that lives on the ACCC
        filing or the article, not in our paraphrase of it. The brief is still
        one click away at the end of the row.
      */}
      <td>
        <a
          href={s.originalUrl}
          target="_blank"
          rel="noreferrer"
          className="block"
          title={`Open the ${SOURCE_LABEL[s.source]} page for ${s.company}`}
        >
          <span
            style={{
              fontSize: 15,
              fontWeight: 700,
              color: "#fff",
              textDecoration: removed ? "line-through" : "none",
            }}
          >
            {s.company}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <span
              className="rounded-[999px] px-2 py-0.5 font-bold"
              style={{
                fontSize: 9,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                background: TYPE_COLOR[s.type],
                color: "#fff",
              }}
            >
              {TYPE_LABEL[s.type]}
            </span>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,0.45)" }}>
              {s.location}
              {s.counterparty ? ` · with ${s.counterparty}` : ""}
            </span>
            {/* Three mastheads on one deal is a fact about the deal, so the
                merge is shown rather than hidden. */}
            {!!s.alsoReportedCount && (
              <span
                title="The same story was carried by other sources and folded into this row."
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: "0.08em",
                  color: "var(--color-gold)",
                  border: "1px solid rgba(190,156,64,0.4)",
                  borderRadius: 999,
                  padding: "1px 7px",
                }}
              >
                REPORTED {s.alsoReportedCount + 1} TIMES
              </span>
            )}
            {/* Headline only. Shown rather than hidden, but never dressed up
                as a filing we read in full. */}
            {s.confidence === "unconfirmed" && !removed && (
              <span
                title="Google News gave us a headline and no article body, so the event is not confirmed from full text. Open the source before you ring."
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  color: "rgba(255,255,255,0.4)",
                  border: "1px solid rgba(255,255,255,0.18)",
                  borderRadius: 999,
                  padding: "1px 7px",
                }}
              >
                HEADLINE ONLY
              </span>
            )}
            {removed && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  letterSpacing: "0.1em",
                  color: "#e0795a",
                }}
              >
                REMOVED
              </span>
            )}
          </span>
        </a>
      </td>

      <td>
        <span style={{ fontSize: 13, color: "rgba(255,255,255,0.86)" }}>
          {s.subCategory ?? s.sector}
        </span>
      </td>

      {/* size, against filter one */}
      <td>
        <SizeCell s={s} />
      </td>

      <td>
        {s.valueDisplay ? (
          <span
            className="counter"
            style={{ fontSize: 15, color: "var(--color-gold)" }}
            title={s.valueQuote}
          >
            {s.valueDisplay}
          </span>
        ) : (
          <span style={{ fontSize: 12, color: "rgba(255,255,255,0.3)" }}>
            Not stated
          </span>
        )}
      </td>

      {/* Released. One column, the date and the age together, because the two
          were never read apart. Found was its own column and nobody needed it:
          the scan runs every morning, so found is almost always today. */}
      <td>
        <span style={{ fontSize: 13, color: "rgba(255,255,255,0.88)" }}>
          {fmtDate(s.publishedAt)}
        </span>
        <span
          className="mt-0.5 block"
          style={{ fontSize: 11, color: "rgba(255,255,255,0.45)" }}
        >
          {agoLabel(s.publishedAt, NOW_ISO)}
        </span>
      </td>

      <td>
        <a
          href={s.originalUrl}
          target="_blank"
          rel="noreferrer"
          style={{
            fontSize: 13,
            fontWeight: 600,
            color: "var(--color-orange)",
            textDecoration: "underline",
            textUnderlineOffset: 3,
          }}
        >
          {SOURCE_LABEL[s.source]}
        </a>
      </td>

      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
        <button
          onClick={onSummary}
          className="mr-2 rounded-[999px] px-3 py-1.5 font-bold transition-all"
          style={{
            fontSize: 11,
            color: "rgba(255,255,255,0.72)",
            background: "transparent",
            border: "1px solid rgba(255,255,255,0.22)",
          }}
        >
          Summary
        </button>
        <button
          onClick={onFavourite}
          className="rounded-[999px] px-3 py-1.5 font-bold transition-all"
          style={{
            fontSize: 11,
            background: fav ? "var(--color-gold)" : "transparent",
            color: fav ? "#101820" : "rgba(255,255,255,0.75)",
            border: fav
              ? "1px solid var(--color-gold)"
              : "1px solid rgba(255,255,255,0.24)",
          }}
        >
          {fav ? "Saved" : "Save"}
        </button>
        <button
          onClick={onRemove}
          className="ml-2 rounded-[999px] px-3 py-1.5 font-bold transition-all"
          style={{
            fontSize: 11,
            background: "transparent",
            color: removed ? "#e0795a" : "rgba(255,255,255,0.45)",
            border: `1px solid rgba(255,255,255,${removed ? 0.1 : 0.16})`,
          }}
        >
          {removed ? "Undo" : "Remove"}
        </button>
      </td>
    </tr>
  );
}
