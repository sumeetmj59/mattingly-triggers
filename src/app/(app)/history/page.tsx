"use client";

import { useMemo, useState } from "react";
import { EmptyTab } from "@/components/finding";
import { Avatar } from "@/components/ui";
import { SOURCES } from "@/lib/sources";
import { useStore } from "@/lib/store";
import { fmtDayAndDate, fmtTime, lagShort, plural } from "@/lib/format";
import type { ScanRun } from "@/lib/types";

/**
 * SCAN HISTORY.
 *
 * Every run, newest first, with who ran it.
 *
 * The name matters more than the row. The first question anybody asks about a
 * morning's list is who ran it and when, because that is the difference between
 * "the tool missed it" and "nobody scanned on Tuesday". A history without a name
 * against each run cannot answer that, which is why the store stamps the signed
 * in initials rather than leaving it to the API route, which has no session.
 *
 * Thirty runs are kept. That is a month, which is longer than anybody looks
 * back, and it keeps the whole store inside a localStorage quota until Supabase
 * takes over.
 */

function duration(run: ScanRun): string {
  return lagShort(run.startedAt, run.finishedAt);
}

export default function HistoryPage() {
  const { runs } = useStore();
  const [openId, setOpenId] = useState<string | null>(null);

  /* Newest first. The store appends, so the display order is the reverse. */
  const ordered = useMemo(() => [...runs].reverse(), [runs]);

  const totals = useMemo(() => {
    let read = 0;
    let confirmed = 0;
    for (const r of runs) {
      read += r.results.reduce((a, x) => a + x.scanned, 0);
      confirmed += r.confirmedCount ?? 0;
    }
    return { read, confirmed };
  }, [runs]);

  return (
    <>
      <div className="mb-8 flex items-end justify-between gap-8">
        <div className="max-w-2xl">
          <div className="t-label mb-2" style={{ color: "var(--color-olive)" }}>
            Scan history
          </div>
          <h1 className="t-40 font-semibold" style={{ letterSpacing: "-0.015em" }}>
            {runs.length === 0
              ? "No runs yet"
              : `${plural(runs.length, "run", "runs")} kept`}
          </h1>
          <p className="t-15 mt-2" style={{ color: "var(--color-muted)" }}>
            Every scan, newest first, with the person who ran it. Thirty runs are
            kept, which is about a month.
          </p>
        </div>

        {runs.length > 0 && (
          <div className="flex shrink-0 gap-8 text-right">
            <div>
              <div className="t-28 num font-semibold">{totals.read}</div>
              <div className="t-label mt-1" style={{ color: "var(--color-muted)" }}>
                Items read
              </div>
            </div>
            <div>
              <div
                className="t-28 num font-semibold"
                style={{ color: "var(--color-olive)" }}
              >
                {totals.confirmed}
              </div>
              <div className="t-label mt-1" style={{ color: "var(--color-muted)" }}>
                Confirmed
              </div>
            </div>
          </div>
        )}
      </div>

      {runs.length === 0 ? (
        <EmptyTab
          title="Nothing has been scanned on this machine"
          note="The history fills as runs happen. Each row records the date, the time, who pressed the button, what every source returned and how long it took."
          cta={{ href: "/scanner", label: "Run the first scan" }}
        />
      ) : (
        <div className="grid gap-2">
          {ordered.map((run, i) => {
            const read = run.results.reduce((a, x) => a + x.scanned, 0);
            const open = openId === run.id;
            const failed = run.results.filter((r) => r.ok === false).length;

            return (
              <div
                key={run.id}
                className="a-in rounded-[8px] border"
                style={{
                  borderColor: open ? "var(--color-muted)" : "var(--color-line)",
                  background: "#fff",
                  animationDelay: `${Math.min(i, 12) * 28}ms`,
                }}
              >
                <button
                  onClick={() => setOpenId(open ? null : run.id)}
                  className="flex w-full items-center gap-5 px-4 py-3.5 text-left"
                >
                  <Avatar
                    initials={
                      run.ranBy === "Schedule" ? "6am" : (run.ranBy ?? "??")
                    }
                    size={30}
                    tone={run.ranBy === "Schedule" ? "line" : "olive"}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="t-15 font-semibold">
                      {fmtDayAndDate(run.finishedAt)} at{" "}
                      {fmtTime(run.finishedAt)}
                    </div>
                    <div
                      className="t-11 mt-1"
                      style={{ color: "var(--color-faint)" }}
                    >
                      {run.ranBy === "Schedule"
                        ? "Run by the schedule"
                        : `Run by ${run.ranBy ?? "somebody who was not signed in"}`}
                      {" · "}
                      took {duration(run)}
                      {failed > 0 && (
                        <>
                          {" · "}
                          <span style={{ color: "var(--color-brick)" }}>
                            {plural(failed, "source", "sources")} answered badly
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right tabular-nums">
                    <div className="t-13 num font-semibold">{read}</div>
                    <div className="t-11" style={{ color: "var(--color-faint)" }}>
                      read
                    </div>
                  </div>

                  <div
                    className="shrink-0 text-right tabular-nums"
                    style={{ minWidth: 74 }}
                  >
                    <div
                      className="t-13 num font-semibold"
                      style={{ color: "var(--color-olive)" }}
                    >
                      {run.confirmedCount ?? 0}
                    </div>
                    <div className="t-11" style={{ color: "var(--color-faint)" }}>
                      confirmed
                    </div>
                  </div>

                  <span
                    className="t-11 shrink-0"
                    style={{ color: "var(--color-faint)" }}
                  >
                    {open ? "Close" : "Detail"}
                  </span>
                </button>

                {open && (
                  <div
                    className="a-fade border-t px-4 py-4"
                    style={{
                      borderColor: "var(--color-hair)",
                      background: "var(--color-paper)",
                    }}
                  >
                    <div className="grid gap-x-8 gap-y-2 sm:grid-cols-2">
                      {SOURCES.map((meta) => {
                        const r = run.results.find((x) => x.id === meta.id);
                        return (
                          <div
                            key={meta.id}
                            className="flex items-center gap-3 border-b py-2 last:border-0"
                            style={{ borderColor: "var(--color-hair)" }}
                          >
                            <span
                              className="inline-block shrink-0 rounded-full"
                              style={{
                                width: 5,
                                height: 5,
                                background:
                                  r?.live === true
                                    ? meta.accent
                                    : "var(--color-line)",
                              }}
                              aria-hidden
                            />
                            <span className="t-13 min-w-0 flex-1 truncate">
                              {meta.name}
                            </span>
                            <span
                              className="t-11 num shrink-0 tabular-nums"
                              style={{ color: "var(--color-muted)" }}
                            >
                              {r ? `${r.scanned} read, ${r.matched} kept` : "not run"}
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    {run.rejected && (
                      <p
                        className="t-11 mt-4"
                        style={{ color: "var(--color-faint)" }}
                      >
                        Cut on this run: {run.rejected.counts.industry} outside
                        our industries, {run.rejected.counts.place} outside the
                        states we sell into, {run.rejected.counts.held} held
                        back.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
