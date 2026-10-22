"use client";

import { useEffect, useRef } from "react";
import { BUILD_ORDER, SOURCE_BY_ID } from "@/lib/sources";
import type { Line } from "@/lib/narrate";
import type { SourceId } from "@/lib/types";

/**
 * THE CONSOLE.
 *
 * Two halves. On the left a dish with the six registers around it and a sweep
 * arm, so you can see the scan travelling rather than read that it is. On the
 * right the log, in monospace, one line at a time.
 *
 * The dish is not decoration pretending to be data. The lit node is the
 * register the current line belongs to, so the arm lands where the reading is
 * actually happening.
 */

const COLOUR: Record<SourceId, string> = {
  accc: "#be9c40",
  asic: "#d96c28",
  asx: "#7c8452",
  planning: "#8e7126",
  trade: "#5c6132",
  news: "#c9bd8a",
};

const KIND_COLOUR: Record<Line["kind"], string> = {
  stage: "#ffffff",
  probe: "rgba(255,255,255,0.46)",
  ok: "rgba(255,255,255,0.72)",
  cut: "rgba(224,121,90,0.82)",
  hit: "#be9c40",
  wait: "rgba(255,255,255,0.38)",
};

export function ScanConsole({
  lines,
  active,
  read,
  kept,
  cut,
  onSkip,
}: {
  lines: Line[];
  active: SourceId | null;
  read: number;
  kept: number;
  cut: number;
  onSkip: () => void;
}) {
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [lines.length]);

  return (
    <div className="grid gap-12 lg:grid-cols-[300px_1fr]">
      {/* ------------------------------------------------------------ dish */}
      <div>
        <svg viewBox="0 0 240 240" width="100%" style={{ maxWidth: 300 }}>
          <defs>
            <linearGradient id="arm" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#be9c40" stopOpacity="0" />
              <stop offset="1" stopColor="#be9c40" stopOpacity="0.9" />
            </linearGradient>
          </defs>

          {[108, 80, 52].map((r) => (
            <circle
              key={r}
              cx="120"
              cy="120"
              r={r}
              fill="none"
              stroke="rgba(255,255,255,0.10)"
            />
          ))}

          <g className="dish-arm">
            <line
              x1="120"
              y1="120"
              x2="228"
              y2="120"
              stroke="url(#arm)"
              strokeWidth="2"
            />
          </g>

          {BUILD_ORDER.map((id, i) => {
            const a = (i / BUILD_ORDER.length) * Math.PI * 2 - Math.PI / 2;
            const x = 120 + Math.cos(a) * 94;
            const y = 120 + Math.sin(a) * 94;
            const on = active === id;
            return (
              <g key={id}>
                {on && (
                  <circle
                    className="node-hit"
                    cx={x}
                    cy={y}
                    r="4"
                    fill="none"
                    stroke={COLOUR[id]}
                    strokeWidth="1.4"
                  />
                )}
                <circle
                  cx={x}
                  cy={y}
                  r={on ? 5 : 3}
                  fill={on ? COLOUR[id] : "rgba(255,255,255,0.26)"}
                />
                <text
                  x={x}
                  y={y + (y < 120 ? -13 : 20)}
                  textAnchor="middle"
                  fontSize="8.5"
                  fontWeight="700"
                  letterSpacing="1.4"
                  fill={on ? "#fff" : "rgba(255,255,255,0.4)"}
                >
                  {SOURCE_BY_ID[id].name.split(" ")[0].toUpperCase()}
                </text>
              </g>
            );
          })}

          <circle cx="120" cy="120" r="3" fill="#fff" opacity="0.8" />
        </svg>

        {/* counters */}
        <div className="mt-10 flex flex-col gap-6">
          <Counter label="Items read" value={read} tone="#ffffff" />
          <Counter label="Kept" value={kept} tone="#be9c40" />
          <Counter label="Cut" value={cut} tone="rgba(255,255,255,0.4)" />
        </div>
      </div>

      {/* ------------------------------------------------------------- log */}
      <div>
        <div
          className="log scroll rounded-[12px] px-7 py-6"
          style={{
            background: "#111715",
            border: "1px solid rgba(255,255,255,0.1)",
            height: "clamp(360px, 54vh, 560px)",
            overflowY: "auto",
          }}
        >
          {lines.map((l, i) => (
            <div key={i} className="log-line flex gap-4">
              <span
                style={{
                  color: l.src ? COLOUR[l.src] : "rgba(255,255,255,0.3)",
                  minWidth: "5ch",
                  fontWeight: 700,
                }}
              >
                {l.tag}
              </span>
              <span style={{ color: KIND_COLOUR[l.kind] }}>{l.text}</span>
            </div>
          ))}
          <div ref={end} />
        </div>

        <button
          onClick={onSkip}
          className="pill mt-5"
          style={{
            borderColor: "rgba(255,255,255,0.3)",
            color: "rgba(255,255,255,0.75)",
          }}
        >
          Skip to the report
        </button>
      </div>
    </div>
  );
}

function Counter({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div>
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.18em",
          textTransform: "uppercase",
          color: "rgba(255,255,255,0.38)",
        }}
      >
        {label}
      </div>
      <div className="counter" style={{ fontSize: 38, color: tone }}>
        {value.toLocaleString()}
      </div>
    </div>
  );
}
