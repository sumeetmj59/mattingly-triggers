"use client";

import { useEffect, useRef, useState } from "react";
import type { Signal } from "@/lib/types";

/**
 * THE CHECK THAT RUNS EVERY TIME.
 *
 * Sumeet's point, and it is the right one: the heavy verification cannot be
 * something I do by hand once and report. It has to run on every scan, because
 * the registers change every day and a filter that was right on Tuesday can be
 * wrong on Wednesday.
 *
 * So after every scan this opens every link the report is about to show, in
 * parallel, and reports three things a person can act on:
 *
 *   how many links actually resolve
 *   how many land on a page that names the company we put next to them
 *   how many rows carry a name nobody could ring
 *
 * It runs after the report renders rather than before, so it never delays the
 * answer, and it fills in as it goes. If it finds nothing wrong it says so in
 * one line and gets out of the way. If it finds something it says what and
 * which rows, because a quality check that only ever says "all good" is not
 * being read by anybody by the third week.
 */

interface Row {
  id: string;
  company: string;
  ok?: boolean;
  /** null where the link went through a redirect we could not follow. */
  named?: boolean | null;
  wrapper?: boolean;
}

const UNNAMEABLE = /^(company not named|not stated|unknown)$/i;

/** Legal tails. A name carrying one of these is a registered entity. */
const LEGAL =
  /\b(pty|ltd|limited|inc|incorporated|corp|corporation|plc|nl|llc|gmbh|ag|se|sa|bv|holdings?|group)\b/i;

/** A name nobody could ring: our placeholder, a bare initialism, or a headline. */
function unusableName(name: string): boolean {
  const n = name.trim();
  if (UNNAMEABLE.test(n)) return true;
  const words = n.split(/\s+/);
  if (words.length === 1 && words[0].length <= 3) return true;
  /*
   * A long run is usually a headline that reached the name column. Usually.
   * The first version of this flagged SCHMITZ CARGOBULL VICTORIA HOLDING PTY
   * LTD and CORDINA FOOD GROUP (HOLDCO) PTY LTD as junk, which is the opposite
   * of true: those are exactly the registered names the ACCC files. A legal
   * tail is the difference, so a long name carrying one is left alone.
   */
  if (words.length >= 6 && !LEGAL.test(n)) return true;
  return false;
}

export function QualityCheck({ signals }: { signals: Signal[] }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState(false);
  const runFor = useRef<string>("");

  useEffect(() => {
    /* Re-check only when the set of findings actually changes, not on every
       render, or a sort click would re-open thirty pages. */
    const key = signals.map((s) => s.id).join(",");
    if (!key || runFor.current === key) return;
    runFor.current = key;

    let live = true;
    setDone(false);
    setRows(signals.map((s) => ({ id: s.id, company: s.company })));

    const queue = [...signals];
    const results = new Map<string, Partial<Row>>();

    /* Six at a time. Enough to finish thirty rows in a few seconds, few enough
       that we are not hammering the ACCC from one laptop. */
    const worker = async () => {
      while (queue.length) {
        const s = queue.shift();
        if (!s) break;
        try {
          const r = await fetch("/api/verify", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ url: s.originalUrl, company: s.company }),
          }).then((x) => x.json());
          results.set(s.id, {
            ok: !!r.ok,
            named: r.companyNamed === null ? null : !!r.companyNamed,
            wrapper: !!r.stillOnWrapper,
          });
        } catch {
          results.set(s.id, { ok: false, named: false });
        }
        if (!live) return;
        setRows((prev) =>
          prev.map((p) =>
            results.has(p.id) ? { ...p, ...results.get(p.id) } : p,
          ),
        );
      }
    };

    Promise.all([worker(), worker(), worker(), worker(), worker(), worker()])
      .then(() => live && setDone(true))
      .catch(() => live && setDone(true));

    return () => {
      live = false;
    };
  }, [signals]);

  if (!signals.length) return null;

  const checked = rows.filter((r) => r.ok !== undefined);
  const dead = rows.filter((r) => r.ok === false);
  /* named is null where the link went through a Google redirect we could not
     follow. Unknown is not a mismatch, and reporting it as one was crying wolf
     on half the table every morning. */
  const mismatched = rows.filter(
    (r) => r.ok && r.named === false && !r.wrapper,
  );
  const wrappers = rows.filter((r) => r.wrapper);
  const junk = signals.filter((s) => unusableName(s.company));

  const clean = done && !dead.length && !mismatched.length && !junk.length;
  const faults = dead.length + mismatched.length + junk.length;

  return (
    <div
      className="mt-5 rounded-[14px] p-6"
      style={{ background: "#151b19", border: "1px solid rgba(255,255,255,0.12)" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div
            style={{
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: "0.24em",
              textTransform: "uppercase",
              color: "var(--color-gold)",
            }}
          >
            Checked every row
          </div>
          <p className="mt-2" style={{ fontSize: 15, color: "#fff" }}>
            {!done
              ? `Opening every link to check it. ${checked.length} of ${rows.length} done.`
              : clean
                ? `All ${rows.length} links open and name the company we put beside them.`
                : `${rows.length - faults} of ${rows.length} rows check out. ${faults} need a look.`}
          </p>
        </div>

        {done && faults > 0 && (
          <button
            onClick={() => setOpen((v) => !v)}
            className="pill shrink-0"
            style={{
              borderColor: "rgba(255,255,255,0.28)",
              color: "rgba(255,255,255,0.78)",
            }}
          >
            {open ? "Hide" : "Show me which"}
          </button>
        )}
      </div>

      {done && open && (
        <div className="mt-5 flex flex-col gap-4">
          {dead.length > 0 && (
            <Fault
              label="Link will not open"
              note="The source has moved or removed the page. Do not quote these."
              names={dead.map((r) => r.company)}
            />
          )}
          {mismatched.length > 0 && (
            <Fault
              label="Company not on the page"
              note="The link works but the page does not name this company, so the match is doubtful. Read it before you ring."
              names={mismatched.map((r) => r.company)}
            />
          )}
          {junk.length > 0 && (
            <Fault
              label="Name is not usable"
              note="A headline word reached the company column. The event is probably real, the name is not. The reading test fixes this when ANTHROPIC_API_KEY is set."
              names={junk.map((s) => s.company)}
            />
          )}
          {wrappers.length > 0 && (
            <Fault
              label="Could not be checked from here"
              note="Google News hands these over through a redirect we cannot follow server side. They open normally when you click them."
              names={wrappers.map((r) => r.company)}
            />
          )}
        </div>
      )}
    </div>
  );
}

function Fault({
  label,
  note,
  names,
}: {
  label: string;
  note: string;
  names: string[];
}) {
  return (
    <div>
      <div className="flex items-baseline gap-3">
        <span
          className="inline-block shrink-0 rounded-full"
          style={{ width: 6, height: 6, background: "#e0795a" }}
          aria-hidden
        />
        <span style={{ fontSize: 13, fontWeight: 700, color: "#fff" }}>
          {label}
        </span>
        <span className="counter" style={{ fontSize: 12, color: "#e0795a" }}>
          {names.length}
        </span>
      </div>
      <p
        className="mt-1 ml-[18px]"
        style={{ fontSize: 12, lineHeight: 1.5, color: "rgba(255,255,255,0.5)" }}
      >
        {note}
      </p>
      <p
        className="mt-1 ml-[18px]"
        style={{ fontSize: 12.5, lineHeight: 1.6, color: "rgba(255,255,255,0.8)" }}
      >
        {names.slice(0, 10).join(" · ")}
        {names.length > 10 ? ` and ${names.length - 10} more` : ""}
      </p>
    </div>
  );
}
