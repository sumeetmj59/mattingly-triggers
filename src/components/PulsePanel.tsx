"use client";

import { useEffect, useState } from "react";
import { fmtDateTime } from "@/lib/format";

/**
 * PROOF THAT IT IS READING LIVE.
 *
 * The hardest question to answer in a demo, and the one Sumeet was right to
 * keep pushing on: how does anybody know this is going out to the registers
 * today rather than replaying something it read once.
 *
 * Counts cannot answer it. Two runs an hour apart both returning 860 items is
 * exactly what a cache would do. Identity answers it. This panel reads all six
 * sources raw, before any filter, and shows the newest thing each one has
 * published along with a fingerprint of the exact set of items that came back.
 *
 * How to use it in front of somebody: open it, point at the dates. Run it again
 * tomorrow and point at the fingerprints that moved. Thirty seconds apart they
 * will be identical, which is correct, because the ACCC does not publish twice
 * a minute. Four days apart they will all have changed.
 */

interface Latest {
  title: string;
  publishedAt: string;
  url: string;
}

interface Source {
  id: string;
  name: string;
  host: string;
  ok: boolean;
  live: boolean;
  note: string | null;
  read: number;
  newest: string | null;
  fingerprint: string;
  latest: Latest[];
}

interface Pulse {
  at: string;
  totalRead: number;
  fingerprint: string;
  sources: Source[];
}

export function PulsePanel({ onClose }: { onClose: () => void }) {
  const [pulse, setPulse] = useState<Pulse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  useEffect(() => {
    let live = true;
    fetch("/api/pulse")
      .then((r) => r.json())
      .then((d: Pulse) => live && setPulse(d))
      .catch(() => live && setError("The registers could not be reached."));
    return () => {
      live = false;
    };
  }, []);

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ background: "rgba(0,0,0,0.55)" }}
      onClick={onClose}
    >
      <aside
        className="a-pop scroll h-full w-full max-w-[760px] overflow-y-auto p-10"
        style={{
          background: "#121816",
          borderLeft: "1px solid rgba(255,255,255,0.12)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-6">
          <div>
            <div
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: "0.26em",
                textTransform: "uppercase",
                color: "var(--color-gold)",
              }}
            >
              Live check
            </div>
            <h2
              className="mt-3 font-bold"
              style={{ fontSize: 28, letterSpacing: "-0.02em", color: "#fff" }}
            >
              What the registers are showing right now
            </h2>
            <p
              className="mt-3"
              style={{ fontSize: 13, lineHeight: 1.6, color: "rgba(255,255,255,0.55)" }}
            >
              Read fresh, this second, before any filter touches it. The
              fingerprint is the exact set of items each register returned. Run
              it again tomorrow and the ones that published will have moved.
            </p>
          </div>
          <button
            onClick={onClose}
            className="pill"
            style={{ borderColor: "rgba(255,255,255,0.28)", color: "rgba(255,255,255,0.7)" }}
          >
            Close
          </button>
        </div>

        {error && (
          <p className="mt-8" style={{ fontSize: 13, color: "#e0795a" }}>
            {error}
          </p>
        )}

        {!pulse && !error && (
          <p className="mt-8" style={{ fontSize: 13, color: "rgba(255,255,255,0.45)" }}>
            Reading all six now. This takes about ten seconds.
          </p>
        )}

        {pulse && (
          <>
            <p className="mt-7" style={{ fontSize: 12, color: "rgba(255,255,255,0.45)" }}>
              Read at {fmtDateTime(pulse.at)} ·{" "}
              {pulse.totalRead.toLocaleString()} items · fingerprint{" "}
              <span className="counter" style={{ color: "var(--color-gold)" }}>
                {pulse.fingerprint}
              </span>
            </p>

            <div className="mt-7 flex flex-col gap-4">
              {pulse.sources.map((s) => {
                const fresh = s.newest?.slice(0, 10) === today;
                return (
                  <div
                    key={s.id}
                    className="rounded-[12px] p-6"
                    style={{
                      background: "#151b19",
                      border: "1px solid rgba(255,255,255,0.1)",
                    }}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <span style={{ fontSize: 15, fontWeight: 700, color: "#fff" }}>
                        {s.name}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          letterSpacing: "0.08em",
                          textTransform: "uppercase",
                          color: !s.ok
                            ? "rgba(255,255,255,0.35)"
                            : fresh
                              ? "#8fbf7a"
                              : "var(--color-gold)",
                        }}
                      >
                        {!s.ok
                          ? "not reading"
                          : fresh
                            ? "published today"
                            : s.newest
                              ? `newest ${s.newest.slice(0, 10)}`
                              : "nothing"}
                      </span>
                    </div>

                    <div
                      className="mt-1"
                      style={{ fontSize: 11, color: "rgba(255,255,255,0.4)" }}
                    >
                      {s.host} · {s.read.toLocaleString()} items · fingerprint{" "}
                      <span className="counter">{s.fingerprint}</span>
                    </div>

                    {s.note && !s.ok && (
                      <p
                        className="mt-3"
                        style={{ fontSize: 12, color: "rgba(255,255,255,0.45)" }}
                      >
                        {s.note}
                      </p>
                    )}

                    {s.latest.length > 0 && (
                      <div className="mt-4 flex flex-col gap-2">
                        {s.latest.map((l) => (
                          <a
                            key={l.url}
                            href={l.url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex gap-3"
                          >
                            <span
                              className="counter shrink-0"
                              style={{ fontSize: 11, color: "var(--color-gold)" }}
                            >
                              {l.publishedAt.slice(0, 10)}
                            </span>
                            <span
                              style={{
                                fontSize: 13,
                                lineHeight: 1.5,
                                color: "rgba(255,255,255,0.82)",
                              }}
                            >
                              {l.title}
                            </span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </aside>
    </div>
  );
}
