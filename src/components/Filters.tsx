"use client";

import { useEffect, useRef, useState } from "react";
import { SOURCES } from "@/lib/sources";
import { TYPE_COLOR, TYPE_LABEL } from "@/lib/format";
import {
  AGES,
  SORTS,
  NO_FILTERS,
  activeCount,
  type FilterState,
  type SortKey,
  type AgeKey,
} from "@/lib/filters";
import type { SignalType, SourceId } from "@/lib/types";

/**
 * THE FILTER BAR.
 *
 * A row with the sort on the left, a Filters button in the middle and the count
 * of what is hidden on the right. The panel opens underneath rather than
 * floating over the list, because the list is the thing being changed and
 * watching it change while you press the buttons is the whole feedback loop.
 *
 * Every control is additive within its group and restrictive across groups: two
 * sources means either of those two, a source and a date means that source and
 * that date. Nothing is preselected, so an untouched bar hides nothing, and the
 * only way to be looking at a filtered list without knowing it is to have
 * pressed something.
 */

const TYPES: SignalType[] = ["DEAL", "PRESSURE", "GROWTH", "PEOPLE"];

export function Filters({
  value,
  onChange,
  total,
  showing,
}: {
  value: FilterState;
  onChange: (next: FilterState) => void;
  /** Everything before the filters ran. */
  total: number;
  /** Everything after. The difference is what the bar is hiding. */
  showing: number;
}) {
  const [open, setOpen] = useState(false);
  const active = activeCount(value);
  const hidden = Math.max(0, total - showing);

  const set = <K extends keyof FilterState>(key: K, v: FilterState[K]) =>
    onChange({ ...value, [key]: v });

  const toggle = <T,>(list: T[], item: T): T[] =>
    list.includes(item) ? list.filter((x) => x !== item) : [...list, item];

  return (
    <div
      className="rounded-[8px] border"
      style={{ borderColor: "var(--color-line)", background: "#fff" }}
    >
      {/* ------------------------------------------------------------ the row */}
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <SortPicker
          value={value.sort}
          onChange={(k) => set("sort", k)}
        />

        <button
          onClick={() => setOpen((o) => !o)}
          className="t-12 inline-flex items-center gap-2 rounded-[6px] border px-3 py-1.5 font-semibold transition-all active:translate-y-px"
          style={{
            borderColor: active ? "var(--color-olive)" : "var(--color-line)",
            color: active ? "var(--color-olive)" : "var(--color-dark)",
            background: active ? "var(--color-tint)" : "#fff",
          }}
        >
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden>
            <path
              d="M2 4h12M4.5 8h7M7 12h2"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
          Filters
          {active > 0 && (
            <span
              className="num inline-flex items-center justify-center rounded-full"
              style={{
                minWidth: 16,
                height: 16,
                fontSize: 10,
                background: "var(--color-olive)",
                color: "#fff",
              }}
            >
              {active}
            </span>
          )}
        </button>

        <label className="relative flex-1" style={{ minWidth: 180 }}>
          <span className="sr-only">Search the list</span>
          <input
            value={value.query}
            onChange={(e) => set("query", e.target.value)}
            placeholder="Search a company, a headline or a suburb"
            className="t-12 w-full rounded-[6px] border px-3 py-1.5 outline-none"
            style={{
              borderColor: "var(--color-line)",
              color: "var(--color-dark)",
            }}
          />
        </label>

        <span
          className="t-11 shrink-0 tabular-nums"
          style={{ color: "var(--color-faint)" }}
        >
          {hidden > 0
            ? `Showing ${showing} of ${total}, ${hidden} hidden by the filters`
            : `Showing all ${total}`}
        </span>

        {(active > 0 || value.sort !== "match") && (
          <button
            onClick={() => onChange(NO_FILTERS)}
            className="t-11 shrink-0 font-semibold underline"
            style={{ color: "var(--color-olive)" }}
          >
            Clear
          </button>
        )}
      </div>

      {/* ---------------------------------------------------------- the panel */}
      {open && (
        <div
          className="a-fade grid gap-6 border-t px-4 py-4 md:grid-cols-3"
          style={{ borderColor: "var(--color-hair)" }}
        >
          <Group
            title="Date published"
            note="The source's own date, not when we found it"
          >
            <div className="flex flex-wrap gap-1.5">
              {AGES.map((a) => (
                <Chip
                  key={a.key}
                  on={value.age === a.key}
                  onClick={() => set("age", a.key as AgeKey)}
                >
                  {a.label}
                </Chip>
              ))}
            </div>
          </Group>

          <Group
            title="Kind of event"
            note="What the source said happened. Leave empty for all four"
          >
            <div className="flex flex-wrap gap-1.5">
              {TYPES.map((t) => (
                <Chip
                  key={t}
                  on={value.types.includes(t)}
                  accent={TYPE_COLOR[t]}
                  onClick={() => set("types", toggle(value.types, t))}
                >
                  {TYPE_LABEL[t]}
                </Chip>
              ))}
            </div>
          </Group>

          <Group
            title="Source"
            note="Where the finding came from. Leave empty for all six"
          >
            <div className="flex flex-wrap gap-1.5">
              {SOURCES.map((s) => (
                <Chip
                  key={s.id}
                  on={value.sources.includes(s.id)}
                  accent={s.accent}
                  onClick={() =>
                    set("sources", toggle(value.sources, s.id as SourceId))
                  }
                >
                  {shortName(s.id)}
                </Chip>
              ))}
            </div>
          </Group>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   THE SORT MENU
   ========================================================================== */

function SortPicker({
  value,
  onChange,
}: {
  value: SortKey;
  onChange: (k: SortKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const current = SORTS.find((s) => s.key === value) ?? SORTS[0];

  /* A menu that will not close is worse than no menu, so it closes on anything
     outside it and on escape, both of which people try before they try the
     button again. */
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="relative shrink-0" ref={box}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="t-12 inline-flex items-center gap-2 rounded-[6px] border px-3 py-1.5 font-semibold transition-all active:translate-y-px"
        style={{ borderColor: "var(--color-line)", background: "#fff" }}
      >
        <span style={{ color: "var(--color-faint)" }}>Sort</span>
        {current.label}
        <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden>
          <path
            d="M4 6l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open && (
        <div
          className="a-fade absolute left-0 z-30 mt-1.5 w-64 overflow-hidden rounded-[8px] border"
          style={{
            borderColor: "var(--color-line)",
            background: "#fff",
            boxShadow: "0 12px 32px rgba(0,0,0,0.10)",
          }}
        >
          {SORTS.map((s) => (
            <button
              key={s.key}
              onClick={() => {
                onChange(s.key);
                setOpen(false);
              }}
              className="flex w-full items-start gap-2.5 border-b px-3.5 py-2.5 text-left last:border-0 hover:brightness-[0.98]"
              style={{
                borderColor: "var(--color-hair)",
                background:
                  s.key === value ? "var(--color-tint)" : "transparent",
              }}
            >
              <span
                className="mt-[5px] inline-block shrink-0 rounded-full"
                style={{
                  width: 6,
                  height: 6,
                  background:
                    s.key === value ? "var(--color-olive)" : "var(--color-line)",
                }}
                aria-hidden
              />
              <span className="min-w-0">
                <span className="t-12 block font-semibold">{s.label}</span>
                <span
                  className="t-11 mt-0.5 block"
                  style={{ color: "var(--color-faint)" }}
                >
                  {s.note}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   PIECES
   ========================================================================== */

function Group({
  title,
  note,
  children,
}: {
  title: string;
  note: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="t-label" style={{ color: "var(--color-muted)" }}>
        {title}
      </div>
      <div className="t-11 mb-2.5 mt-1" style={{ color: "var(--color-faint)" }}>
        {note}
      </div>
      {children}
    </div>
  );
}

function Chip({
  on,
  accent,
  onClick,
  children,
}: {
  on: boolean;
  accent?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  const c = accent ?? "var(--color-olive)";
  return (
    <button
      onClick={onClick}
      className="t-11 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold transition-all active:translate-y-px"
      style={{
        borderColor: on ? c : "var(--color-line)",
        color: on ? c : "var(--color-muted)",
        background: on ? "var(--color-tint)" : "#fff",
      }}
    >
      <span
        className="inline-block rounded-full"
        style={{
          width: 5,
          height: 5,
          background: on ? c : "var(--color-line)",
        }}
        aria-hidden
      />
      {children}
    </button>
  );
}

/**
 * The source names on the Sources page are full sentences, which is right
 * there and wrong on a chip. These are the same six sources said in one or two
 * words, and nowhere else needs them.
 */
function shortName(id: SourceId): string {
  const names: Record<SourceId, string> = {
    accc: "ACCC",
    asic: "ASIC",
    asx: "ASX",
    planning: "Planning",
    trade: "Trade press",
    news: "News",
  };
  return names[id];
}
