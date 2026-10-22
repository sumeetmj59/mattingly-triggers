"use client";

import type { ReactNode } from "react";
import type { Freshness, SignalType } from "@/lib/types";
import {
  FRESHNESS_COLOR,
  TYPE_COLOR,
  TYPE_LABEL,
} from "@/lib/format";

/**
 * SHARED PRIMITIVES.
 *
 * Hairlines, not shadows. Shadow is reserved for things that genuinely float.
 * Colour carries meaning and nothing else, so olive and orange never appear
 * as decoration. Together they stay under five percent of the pixels on any
 * screen, which is what keeps an earthy palette feeling expensive.
 */

/* ---------------------------------------------------------------- Type tag */
export function TypeTag({
  type,
  size = "sm",
}: {
  type: SignalType;
  size?: "sm" | "md";
}) {
  const c = TYPE_COLOR[type];
  return (
    <span
      className="t-label inline-flex items-center gap-1.5 rounded-full border"
      style={{
        color: c,
        borderColor: c,
        background: "transparent",
        padding: size === "md" ? "4px 10px" : "3px 8px",
      }}
    >
      <span
        className="inline-block rounded-full"
        style={{ width: 5, height: 5, background: c }}
        aria-hidden
      />
      {TYPE_LABEL[type]}
    </span>
  );
}

/* --------------------------------------------------------------- Freshness */
export function FreshnessDot({
  value,
  withLabel = true,
}: {
  value: Freshness;
  withLabel?: boolean;
}) {
  const c = FRESHNESS_COLOR[value];
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className="inline-block rounded-full"
        style={{
          width: 6,
          height: 6,
          background: c,
          boxShadow: value === "Fresh" ? `0 0 0 3px ${c}22` : undefined,
        }}
        aria-hidden
      />
      {withLabel && (
        <span className="t-11" style={{ color: "var(--color-muted)" }}>
          {value}
        </span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ Button */
type ButtonProps = {
  children: ReactNode;
  onClick?: () => void;
  variant?: "primary" | "quiet" | "ghost" | "danger";
  size?: "sm" | "md";
  disabled?: boolean;
  full?: boolean;
  type?: "button" | "submit";
  title?: string;
};

export function Button({
  children,
  onClick,
  variant = "quiet",
  size = "sm",
  disabled,
  full,
  type = "button",
  title,
}: ButtonProps) {
  const pad = size === "md" ? "9px 16px" : "6px 12px";
  const base: React.CSSProperties = {
    padding: pad,
    borderRadius: "var(--radius-ctl)",
    fontWeight: 600,
    fontSize: size === "md" ? 13 : 12,
    letterSpacing: "-0.005em",
    transition: "all 0.16s var(--ease-brand)",
    width: full ? "100%" : undefined,
    opacity: disabled ? 0.45 : 1,
    cursor: disabled ? "not-allowed" : "pointer",
    border: "1px solid transparent",
  };

  const skin: Record<string, React.CSSProperties> = {
    primary: {
      background: "var(--color-dark)",
      color: "#fff",
      borderColor: "var(--color-dark)",
    },
    quiet: {
      background: "#fff",
      color: "var(--color-dark)",
      borderColor: "var(--color-line)",
    },
    ghost: {
      background: "transparent",
      color: "var(--color-muted)",
      borderColor: "transparent",
    },
    danger: {
      background: "#fff",
      color: "var(--color-brick)",
      borderColor: "var(--color-line)",
    },
  };

  return (
    <button
      type={type}
      title={title}
      onClick={onClick}
      disabled={disabled}
      style={{ ...base, ...skin[variant] }}
      className="hover:brightness-[0.97] active:translate-y-px"
    >
      {children}
    </button>
  );
}

/* ------------------------------------------------------------------- Panel */
export function Panel({
  children,
  className = "",
  style,
}: {
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div className={`panel ${className}`} style={style}>
      {children}
    </div>
  );
}

export function PanelHead({
  title,
  right,
  note,
}: {
  title: string;
  right?: ReactNode;
  note?: string;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 border-b px-5 py-3.5"
      style={{ borderColor: "var(--color-hair)" }}
    >
      <div>
        <div className="t-label" style={{ color: "var(--color-muted)" }}>
          {title}
        </div>
        {note && (
          <div className="t-11 mt-1" style={{ color: "var(--color-faint)" }}>
            {note}
          </div>
        )}
      </div>
      {right}
    </div>
  );
}

/* ------------------------------------------------------------- Page header */
export function PageHead({
  eyebrow,
  title,
  lead,
  right,
}: {
  eyebrow: string;
  title: string;
  lead: string;
  right?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-end justify-between gap-8">
      <div className="max-w-2xl">
        <div className="t-label mb-2" style={{ color: "var(--color-olive)" }}>
          {eyebrow}
        </div>
        <h1 className="t-28 font-semibold">{title}</h1>
        <p className="t-13 mt-2" style={{ color: "var(--color-muted)" }}>
          {lead}
        </p>
      </div>
      {right}
    </div>
  );
}

/* -------------------------------------------------------------- Stat block */
export function Stat({
  value,
  label,
  accent,
  sub,
}: {
  value: string | number;
  label: string;
  accent?: string;
  sub?: string;
}) {
  return (
    <div className="px-5 py-4">
      <div
        className="t-28 num font-semibold"
        style={{ color: accent ?? "var(--color-dark)" }}
      >
        {value}
      </div>
      <div className="t-label mt-1.5" style={{ color: "var(--color-muted)" }}>
        {label}
      </div>
      {sub && (
        <div className="t-11 mt-1" style={{ color: "var(--color-faint)" }}>
          {sub}
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------- Empty and end */
export function EndOfList({
  title,
  note,
}: {
  title: string;
  note: string;
}) {
  return (
    <div className="a-fade px-6 py-14 text-center">
      <div
        className="mx-auto mb-4 flex items-center justify-center rounded-full"
        style={{
          width: 40,
          height: 40,
          border: "1px solid var(--color-line)",
          color: "var(--color-olive)",
        }}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
          <path
            d="M3 8.5l3.2 3.2L13 5"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <div className="t-15 font-semibold">{title}</div>
      <p
        className="t-13 mx-auto mt-2 max-w-md"
        style={{ color: "var(--color-muted)" }}
      >
        {note}
      </p>
    </div>
  );
}

/* --------------------------------------------------------------- Key badge */
export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd
      className="t-11 num inline-flex items-center justify-center rounded"
      style={{
        minWidth: 18,
        height: 18,
        padding: "0 5px",
        border: "1px solid var(--color-line)",
        background: "#fff",
        color: "var(--color-muted)",
        fontFamily: "inherit",
        fontWeight: 600,
      }}
    >
      {children}
    </kbd>
  );
}

/* ------------------------------------------------------------------ Avatar */
export function Avatar({
  initials,
  size = 24,
  tone = "olive",
}: {
  initials: string;
  size?: number;
  tone?: "olive" | "line";
}) {
  return (
    <span
      className="inline-flex items-center justify-center rounded-full font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: size <= 24 ? 10 : 12,
        letterSpacing: "0.02em",
        background: tone === "olive" ? "var(--color-olive)" : "var(--color-tint)",
        color: tone === "olive" ? "#fff" : "var(--color-muted)",
        border: tone === "line" ? "1px solid var(--color-line)" : undefined,
      }}
    >
      {initials}
    </span>
  );
}
