"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { TypeTag } from "./ui";
import { band } from "@/lib/rank";
import { fmtDayAndDate, lag, NOW_ISO } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Signal, Standing } from "@/lib/types";

/**
 * THE ROW, AND THE THREE BUTTONS.
 *
 * Every list in the product shows the same row and offers the same decision, so
 * both live here once. Favourites, Could reach, Ignored and the scanner results
 * are four filters over one list, and the moment they each grow their own row
 * component they start disagreeing about what a company looks like.
 */

/* ==========================================================================
   THE DECISION
   ========================================================================== */

const CHOICES: {
  standing: Exclude<Standing, "unseen">;
  label: string;
  color: string;
  hint: string;
}[] = [
  {
    standing: "favourite",
    label: "Favourite",
    color: "var(--color-orange)",
    hint: "Worth a call. Goes to the Favourites tab.",
  },
  {
    standing: "could",
    label: "Could reach",
    color: "var(--color-gold)",
    hint: "A maybe. Kept, without cluttering the list.",
  },
  {
    standing: "ignored",
    label: "Ignore",
    color: "var(--color-muted)",
    hint: "Not now. Comes back in seven days.",
  },
];

/**
 * Three buttons, and pressing the one already chosen takes it back off.
 *
 * That undo matters more than it looks. Triage is fast and a misclick on a row
 * that then vanishes from the list is the thing that makes people stop trusting
 * a tool, so every decision here is reversible in the same gesture that made it.
 */
export function StandingButtons({
  signal,
  size = "sm",
}: {
  signal: Signal;
  size?: "sm" | "md";
}) {
  const { setStanding } = useStore();

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {CHOICES.map((c) => {
        const on = signal.standing === c.standing;
        return (
          <button
            key={c.standing}
            title={c.hint}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setStanding(signal.id, on ? "unseen" : c.standing);
            }}
            className="rounded-[6px] border font-semibold transition-all active:translate-y-px"
            style={{
              padding: size === "md" ? "7px 13px" : "5px 10px",
              fontSize: size === "md" ? 12 : 11,
              letterSpacing: "-0.005em",
              color: on ? "#fff" : "var(--color-muted)",
              background: on ? c.color : "#fff",
              borderColor: on ? c.color : "var(--color-line)",
            }}
          >
            {on && c.standing === "ignored" ? "Ignored" : c.label}
          </button>
        );
      })}
    </div>
  );
}

/* ==========================================================================
   THE SCORE CHIP
   ========================================================================== */

/**
 * The number and the word next to it.
 *
 * The word is not decoration. A partner reading 78 has to do arithmetic to know
 * what 78 means; a partner reading "Call today" does not, and the number is
 * still there for the argument that follows.
 */
export function ScoreChip({
  score,
  size = "sm",
}: {
  score: number;
  size?: "sm" | "md";
}) {
  const b = band(score);
  return (
    <div className="flex shrink-0 items-center gap-2.5">
      <span
        className="num inline-flex items-center justify-center rounded-[6px] font-semibold tabular-nums"
        style={{
          minWidth: size === "md" ? 46 : 38,
          padding: size === "md" ? "7px 0" : "5px 0",
          fontSize: size === "md" ? 17 : 14,
          color: "#fff",
          background: b.color,
        }}
      >
        {score}
      </span>
      <span
        className="t-label whitespace-nowrap font-semibold"
        style={{ color: b.color }}
      >
        {b.label}
      </span>
    </div>
  );
}

/* ==========================================================================
   THE ROW
   ========================================================================== */

export function FindingRow({
  signal,
  index = 0,
  showStanding = true,
}: {
  signal: Signal;
  index?: number;
  showStanding?: boolean;
}) {
  const router = useRouter();

  return (
    <div
      role="link"
      tabIndex={0}
      onClick={() => router.push(`/finding/${signal.id}`)}
      onKeyDown={(e) => {
        if (e.key === "Enter") router.push(`/finding/${signal.id}`);
      }}
      className="lift a-in flex cursor-pointer items-center gap-5 rounded-[8px] border px-4 py-3.5"
      style={{
        borderColor: "var(--color-line)",
        background: "#fff",
        /* Capped so a group of forty does not take fourteen seconds to
           finish arriving. After the twelfth row nobody is watching. */
        animationDelay: `${Math.min(index, 12) * 28}ms`,
      }}
    >
      <ScoreChip score={signal.score ?? 0} />

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5">
          {/* A name nobody published is set in the muted ink, so a row that
              says Company not named reads as an admission rather than as the
              name of a company called Company not named. */}
          <span
            className="t-15 truncate font-semibold"
            style={
              signal.companyBasis === "none"
                ? { color: "var(--color-faint)", fontStyle: "italic" }
                : undefined
            }
          >
            {signal.company}
          </span>
          {signal.confidence === "unconfirmed" && (
            <span
              className="t-label shrink-0 rounded-full border px-2 py-0.5"
              style={{
                color: "var(--color-faint)",
                borderColor: "var(--color-line)",
              }}
            >
              No event named
            </span>
          )}
        </div>
        <div className="t-13 mt-1 truncate" style={{ color: "var(--color-muted)" }}>
          {signal.summary}
        </div>
        <div
          className="t-11 mt-1.5 flex items-center gap-2.5"
          style={{ color: "var(--color-faint)" }}
        >
          <span>{signal.location}</span>
          <span aria-hidden>·</span>
          <span>{lag(signal.publishedAt, NOW_ISO)} ago</span>
          {signal.subCategory && (
            <>
              <span aria-hidden>·</span>
              <span className="truncate">
                {signal.subCategory}
                {signal.subCategoryBasis === "code" ? " (coded)" : ""}
              </span>
            </>
          )}
        </div>
      </div>

      <TypeTag type={signal.type} />

      {showStanding && <StandingButtons signal={signal} />}
    </div>
  );
}

/* ==========================================================================
   THE FILED ROW
   ========================================================================== */

/**
 * The same company, once somebody has filed it. Carries who filed it and when,
 * because that is the first question asked about anything sitting in a list
 * two people share.
 */
export function FiledRow({
  signal,
  index = 0,
  footnote,
}: {
  signal: Signal;
  index?: number;
  footnote?: string;
}) {
  return (
    <div className="a-in" style={{ animationDelay: `${Math.min(index, 12) * 28}ms` }}>
      <FindingRow signal={signal} index={index} />
      {(signal.standingBy || footnote) && (
        <div
          className="t-11 mt-1 flex items-center gap-2 px-4"
          style={{ color: "var(--color-faint)" }}
        >
          {signal.standingBy && signal.standingAt && (
            <span>
              {signal.standingBy} on {fmtDayAndDate(signal.standingAt)}
            </span>
          )}
          {footnote && (
            <>
              {signal.standingBy && <span aria-hidden>·</span>}
              <span>{footnote}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   THE EMPTY TAB
   ========================================================================== */

export function EmptyTab({
  title,
  note,
  cta,
}: {
  title: string;
  note: string;
  cta?: { href: string; label: string };
}) {
  return (
    <div
      className="a-fade rounded-[8px] border px-6 py-16 text-center"
      style={{ borderColor: "var(--color-line)", background: "var(--color-paper)" }}
    >
      <div className="t-20 font-semibold">{title}</div>
      <p
        className="t-13 mx-auto mt-2 max-w-md"
        style={{ color: "var(--color-muted)" }}
      >
        {note}
      </p>
      {cta && (
        <Link
          href={cta.href}
          className="t-13 mt-5 inline-block rounded-[6px] px-4 py-2 font-semibold"
          style={{ background: "var(--color-dark)", color: "#fff" }}
        >
          {cta.label}
        </Link>
      )}
    </div>
  );
}
