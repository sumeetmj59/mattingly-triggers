"use client";

import { useMemo } from "react";
import { Panel, PanelHead, PageHead, Stat } from "@/components/ui";
import { BUILD_ORDER, QUERIES, SOURCE_BY_ID, SOURCES } from "@/lib/sources";
import { useStore } from "@/lib/store";
import { fmtClock, fmtTime, plural } from "@/lib/format";

/**
 * SOURCES.
 *
 * The six places we read, what each one gives us, and whether the terms allow
 * us to use it commercially. LinkedIn is not on this list and never will be.
 * It blocks bots, and scraping it puts the Sales Navigator seat at risk, so
 * Sales Navigator stays a manual tool used by a person.
 *
 * The build order is shown because it is a decision, not an accident. ACCC and
 * the trade feeds go first: both are free, both are clean, and between them
 * they cover the two signal types with the shortest windows.
 */
export default function SourcesPage() {
  const { signals, settings, lastRun } = useStore();

  const held = useMemo(() => {
    const m: Record<string, number> = {};
    for (const s of signals) m[s.source] = (m[s.source] ?? 0) + 1;
    return m;
  }, [signals]);

  const totalVolume = SOURCES.reduce((a, s) => a + s.volume, 0);

  return (
    <>
      <PageHead
        eyebrow="What we read"
        title="Six sources"
        lead="Two are live. Four are not built yet and read nothing."
        right={
          <Panel className="flex divide-x">
            <Stat
              value={totalVolume}
              label="Items per scan"
              sub="Across all six"
            />
            <Stat
              value={fmtClock(settings.scanHour, settings.scanMinute)}
              label="Runs daily"
              accent="var(--color-olive)"
              sub={lastRun ? `Last at ${fmtTime(lastRun.finishedAt)}` : "Not run yet"}
            />
          </Panel>
        }
      />

      {/* ------------------------------------------------------ the six */}
      <div className="mb-6 flex flex-col gap-3">
        {BUILD_ORDER.map((id, i) => {
          const s = SOURCE_BY_ID[id];
          const result = lastRun?.results.find((r) => r.id === id);
          return (
            <Panel key={id} className="overflow-hidden">
              <div className="grid gap-6 p-5 lg:grid-cols-[minmax(280px,1fr)_minmax(280px,1.2fr)_auto]">
                {/* identity */}
                <div>
                  <div className="flex items-center gap-2.5">
                    <span
                      className="t-11 num inline-flex items-center justify-center rounded-full font-semibold"
                      style={{
                        width: 20,
                        height: 20,
                        border: "1px solid var(--color-line)",
                        color: "var(--color-muted)",
                      }}
                    >
                      {i + 1}
                    </span>
                    <span
                      className="inline-block rounded-full"
                      style={{ width: 7, height: 7, background: s.accent }}
                      aria-hidden
                    />
                    <span className="t-15 font-semibold">{s.name}</span>
                  </div>
                  <div
                    className="t-11 num mt-1.5 ml-[30px]"
                    style={{ color: "var(--color-faint)" }}
                  >
                    {s.host}
                  </div>
                  <p
                    className="t-13 mt-3 ml-[30px]"
                    style={{ color: "var(--color-muted)", lineHeight: 1.55 }}
                  >
                    {s.what}
                  </p>
                </div>

                {/* queries */}
                <div>
                  <div
                    className="t-label mb-2"
                    style={{ color: "var(--color-muted)" }}
                  >
                    Registered queries
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {QUERIES[id].map((q) => (
                      <div key={q} className="flex items-start gap-2">
                        <span
                          className="mt-[6px] inline-block shrink-0 rounded-full"
                          style={{
                            width: 4,
                            height: 4,
                            background: "var(--color-line)",
                          }}
                          aria-hidden
                        />
                        <span
                          className="t-11"
                          style={{ color: "var(--color-muted)" }}
                        >
                          {q}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* numbers and status */}
                <div className="flex flex-col items-end justify-between gap-4">
                  <div className="flex items-start gap-6 text-right">
                    <div>
                      <div className="t-20 num font-semibold">{s.volume}</div>
                      <div
                        className="t-label mt-1"
                        style={{ color: "var(--color-muted)" }}
                      >
                        Read
                      </div>
                    </div>
                    <div>
                      <div
                        className="t-20 num font-semibold"
                        style={{ color: "var(--color-gold)" }}
                      >
                        {result?.matched ?? 0}
                      </div>
                      <div
                        className="t-label mt-1"
                        style={{ color: "var(--color-muted)" }}
                      >
                        Kept today
                      </div>
                    </div>
                    <div>
                      <div className="t-20 num font-semibold">
                        {held[id] ?? 0}
                      </div>
                      <div
                        className="t-label mt-1"
                        style={{ color: "var(--color-muted)" }}
                      >
                        Held
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <span
                      className="t-11 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1"
                      style={{
                        color:
                          s.legal === "Clear"
                            ? "var(--color-olive)"
                            : "var(--color-bronze)",
                        border: `1px solid ${
                          s.legal === "Clear"
                            ? "var(--color-moss)"
                            : "var(--color-gold)"
                        }`,
                        fontWeight: 600,
                      }}
                    >
                      {s.legal === "Clear"
                        ? "Terms clear"
                        : "Terms open with Andrew Maxwell, 31 August 2026"}
                    </span>
                    <span
                      className="t-11 inline-flex items-center gap-1.5"
                      style={{ color: "var(--color-faint)" }}
                    >
                      <span
                        className="inline-block rounded-full"
                        style={{
                          width: 5,
                          height: 5,
                          background: s.live
                            ? "var(--color-moss)"
                            : "var(--color-faint)",
                        }}
                        aria-hidden
                      />
                      {s.live
                        ? "Live adapter connected"
                        : "Sample adapter, live wiring pending"}
                    </span>
                  </div>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>

      {/* ------------------------------------------------- the reading test */}
      <Panel className="mb-6">
        <PanelHead
          title="The reading test"
          note="Sits after the six sources and before the feed, and reads what the word tests kept"
        />
        <div className="px-5 py-4">
          {!lastRun?.reading ? (
            <p className="t-13" style={{ color: "var(--color-muted)" }}>
              No scan has run since this was added, so there is nothing to report
              yet. Run one from the scanner and this fills in.
            </p>
          ) : !lastRun.reading.ran ? (
            <div
              className="rounded-[8px] px-4 py-3.5"
              style={{
                background: "var(--color-warm)",
                border: "1px solid var(--color-warmline)",
              }}
            >
              <div
                className="t-13 font-semibold"
                style={{ color: "var(--color-warmtext)" }}
              >
                Not switched on
              </div>
              <p
                className="t-13 mt-1.5"
                style={{ color: "var(--color-warmtext)", lineHeight: 1.6, maxWidth: "78ch" }}
              >
                The last scan was decided by the three word tests on their own,
                which is how the tool worked before this existed and is a
                perfectly usable morning. Setting ANTHROPIC_API_KEY turns it on.
                It costs roughly a dollar a month at this volume and there is a
                hard cap in the code, so a runaway scan cannot spend more than a
                few cents.
              </p>
            </div>
          ) : (
            <>
              <div
                className="grid grid-cols-4 rounded-[10px] border"
                style={{ borderColor: "var(--color-line)" }}
              >
                <Stat
                  value={lastRun.reading.sent}
                  label="Handed to it"
                  sub="after the three word tests"
                />
                <Stat
                  value={lastRun.reading.answered}
                  label="Read in full"
                  sub="fewer means a partial read"
                  accent="var(--color-olive)"
                />
                <Stat
                  value={lastRun.reading.dropped}
                  label="Thrown out"
                  sub="the word tests had kept these"
                  accent="var(--color-brick)"
                />
                <Stat
                  value={lastRun.reading.softened}
                  label="Softened"
                  sub="real enough to mention, not yet happened"
                />
              </div>
              <p
                className="t-11 mt-3"
                style={{ color: "var(--color-faint)", lineHeight: 1.6, maxWidth: "78ch" }}
              >
                {lastRun.reading.note}. Thrown out is the number that says
                whether this is earning its keep, and every one of them is listed
                with its reason on the Looking for page under Read and rejected.
              </p>
            </>
          )}
        </div>
      </Panel>

      {/* --------------------------------------------------- the exclusion */}
      <Panel className="mb-6">
        <PanelHead
          title="Deliberately excluded"
          note="Left off the list for a reason, not by oversight"
        />
        <div className="px-5 py-4">
          <div className="t-15 font-semibold">LinkedIn and Sales Navigator</div>
          <p
            className="t-13 mt-2"
            style={{ color: "var(--color-muted)", lineHeight: 1.6, maxWidth: "78ch" }}
          >
            LinkedIn blocks automated access and enforces it. Scraping it would
            put the Sales Navigator seat at risk, and that seat is worth more to
            Mattingly than anything an automated read of it would return. Sales
            Navigator stays exactly what it is today: a manual research tool
            used by a person after Triggers has already told them which company
            to look at.
          </p>
        </div>
      </Panel>

      {/* ----------------------------------------------------- build order */}
      <Panel>
        <PanelHead
          title="Build order"
          note="Which adapter gets wired to a live feed first, and why"
        />
        <div className="px-5 py-4">
          <p
            className="t-13"
            style={{ color: "var(--color-muted)", lineHeight: 1.6, maxWidth: "78ch" }}
          >
            ACCC first. It is a free email alert, it names both the acquirer and
            the target, and it publishes inside one business day. The trade
            feeds second, because four of the seven run on the same platform so
            one parser covers them. Google News last, because it is the noisiest
            of the six and the commercial use question is still open with
            Andrew Maxwell. Google Alerts on a Mattingly account is the safer
            route if that answer comes back no.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {BUILD_ORDER.map((id, i) => (
              <span key={id} className="flex items-center gap-2">
                <span
                  className="t-11 rounded-full px-2.5 py-1 font-semibold"
                  style={{
                    background: i < 2 ? "var(--color-tint)" : "transparent",
                    border: "1px solid var(--color-line)",
                    color:
                      i < 2 ? "var(--color-dark)" : "var(--color-muted)",
                  }}
                >
                  {i + 1}. {SOURCE_BY_ID[id].name}
                </span>
              </span>
            ))}
          </div>
          <p className="t-11 mt-4" style={{ color: "var(--color-faint)" }}>
            {plural(SOURCES.filter((s) => s.live).length, "source is", "sources are")}{" "}
            reading live today. The rest run on sample data behind the same
            adapter interface, so switching one over is a change to a single
            function and nothing above it has to move.
          </p>
        </div>
      </Panel>
    </>
  );
}
