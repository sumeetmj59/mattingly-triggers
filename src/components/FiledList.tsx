"use client";

import { useMemo } from "react";
import { FiledRow, EmptyTab } from "./finding";
import { useStore, IGNORE_DAYS } from "@/lib/store";
import { withScore, byRank, industryOf } from "@/lib/rank";
import { plural } from "@/lib/format";
import type { Standing } from "@/lib/types";

/**
 * A FILED TAB.
 *
 * Favourites, Could reach and Ignored are one list read three ways, so they are
 * one component read three ways. The only differences are the words at the top,
 * the standing being filtered on, and whether a countdown is shown.
 *
 * The grouping is by industry here too, and not because it looks tidy. The
 * person working this list is about to make five calls in a row, and five calls
 * into waste companies is one conversation practised five times, where five
 * calls across five industries is five cold starts.
 */
export function FiledList({
  standing,
  eyebrow,
  title,
  lead,
  emptyTitle,
  emptyNote,
}: {
  standing: Standing;
  eyebrow: string;
  title: string;
  lead: string;
  emptyTitle: string;
  emptyNote: string;
}) {
  const { signals, now } = useStore();

  const groups = useMemo(() => {
    const mine = signals.filter((s) => s.standing === standing).map(withScore);

    /* Only the industries that have something in them. An empty heading is
       informative on the scanner, where a quiet sector is a finding about the
       morning. Here it is just an empty heading. */
    const by = new Map<string, { label: string; accent: string; items: typeof mine }>();
    for (const s of mine) {
      const ind = industryOf(s);
      const held = by.get(ind.key);
      if (held) held.items.push(s);
      else by.set(ind.key, { label: ind.label, accent: ind.accent, items: [s] });
    }
    return [...by.values()].map((g) => ({ ...g, items: g.items.sort(byRank) }));
  }, [signals, standing]);

  const total = groups.reduce((a, g) => a + g.items.length, 0);

  /** Days left before an ignored company comes back to the scanner. */
  function daysLeft(at?: string): string | undefined {
    if (standing !== "ignored" || !at) return undefined;
    const gone = Math.floor(
      (new Date(now).getTime() - new Date(at).getTime()) / 86_400_000,
    );
    const left = Math.max(0, IGNORE_DAYS - gone);
    return left === 0
      ? "Back on the scanner at the next scan"
      : `Back on the scanner in ${plural(left, "day", "days")}`;
  }

  return (
    <>
      <div className="mb-8 max-w-2xl">
        <div className="t-label mb-2" style={{ color: "var(--color-olive)" }}>
          {eyebrow}
        </div>
        <h1 className="t-40 font-semibold" style={{ letterSpacing: "-0.015em" }}>
          {total === 0 ? title : `${plural(total, "company", "companies")}`}
        </h1>
        <p className="t-15 mt-2" style={{ color: "var(--color-muted)" }}>
          {lead}
        </p>
      </div>

      {total === 0 ? (
        <EmptyTab
          title={emptyTitle}
          note={emptyNote}
          cta={{ href: "/scanner", label: "Open the scanner" }}
        />
      ) : (
        groups.map((g) => (
          <div key={g.label} className="mb-8">
            <div
              className="mb-3 flex items-baseline gap-3 border-b pb-2"
              style={{ borderColor: "var(--color-hair)" }}
            >
              <span
                className="inline-block rounded-full"
                style={{ width: 7, height: 7, background: g.accent }}
                aria-hidden
              />
              <span className="t-15 font-semibold">{g.label}</span>
              <span
                className="t-11 num font-semibold"
                style={{ color: "var(--color-muted)" }}
              >
                {g.items.length}
              </span>
            </div>
            <div className="grid gap-3">
              {g.items.map((s, i) => (
                <FiledRow
                  key={s.id}
                  signal={s}
                  index={i}
                  footnote={daysLeft(s.standingAt)}
                />
              ))}
            </div>
          </div>
        ))
      )}
    </>
  );
}
