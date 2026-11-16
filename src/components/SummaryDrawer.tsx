"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fmtDate, lag, TYPE_COLOR, TYPE_LABEL } from "@/lib/format";
import { shortIncome } from "@/lib/size";
import type { Signal } from "@/lib/types";

/**
 * ONE FINDING, OPENED.
 *
 * Two things sit side by side here on purpose: what we say about the item, and
 * the item. The first is our read, written by the model from the source text
 * alone where there is a key, and assembled from what the scan recorded where
 * there is not. The second is a button that opens the register page or the
 * article so the first can be checked against it.
 *
 * Underneath both is a live link check. When this panel opens it follows the
 * link, reports where it actually landed, and says whether the company we named
 * appears on that page. That check found real faults the first time it was run,
 * including a row we had labelled BHP Group against an ACCC filing about a
 * boundary variation at Red Hill, so it stays in front of the person rather
 * than in a log.
 */

interface Check {
  ok?: boolean;
  status?: number;
  finalUrl?: string;
  title?: string | null;
  /** null where the link went through a redirect we could not follow. */
  companyNamed?: boolean | null;
  stillOnWrapper?: boolean;
  reason?: string;
}

interface Written {
  what?: string;
  industry?: string;
  where?: string;
  how_much?: string;
  when?: string;
  need?: string;
  by_when?: string;
  fit?: string;
}

/**
 * WHAT USUALLY FOLLOWS AN EVENT LIKE THIS.
 *
 * Used only when there is no key, so the card still answers "what help do they
 * need" rather than sitting empty. It is a statement about the kind of event,
 * not about this company, and it is labelled that way on screen. Nothing here
 * claims the company said anything.
 */
const FOLLOWS: Record<
  Signal["type"],
  { need: string; byWhen: string; fit: string }
> = {
  DEAL: {
    need: "Two businesses to be made into one. Systems, sites and people.",
    byWhen: "First ninety days, before integration decisions are locked in.",
    fit: "Deals and Integration. Transformation and Execution.",
  },
  PEOPLE: {
    need: "A new leader rebuilding the operating plan and testing what they inherited.",
    byWhen: "First hundred days, while the plan is still being written.",
    fit: "Strategy and Growth. Transformation and Execution.",
  },
  GROWTH: {
    need: "A second site to be run as well as the first, without doubling cost.",
    byWhen: "Before the site opens, while the operating model is still open.",
    fit: "Transformation and Execution. Strategy and Growth.",
  },
  PRESSURE: {
    need: "Cash, cost and a restructure, usually under somebody else's deadline.",
    byWhen: "Days, not weeks. An administrator moves faster than a board.",
    fit: "Transformation and Execution.",
  },
};

const SOURCE_NAME: Record<string, string> = {
  accc: "the ACCC acquisitions register",
  asic: "ASIC published notices",
  asx: "ASX announcements",
  planning: "a council planning register",
  trade: "the trade press",
  news: "Google News",
};

/** Days ago, said the way a person says it. */
function ageLabel(iso: string): string {
  const d = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(iso)) / 86_400_000),
  );
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  return `${d} days ago`;
}

export function SummaryDrawer({
  signal,
  onClose,
}: {
  signal: Signal;
  onClose: () => void;
}) {
  const [check, setCheck] = useState<Check | null>(null);
  const [checking, setChecking] = useState(true);
  const [written, setWritten] = useState<Written | null>(null);
  const [aiNote, setAiNote] = useState<string | null>(null);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);

  useEffect(() => {
    let live = true;

    fetch("/api/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url: signal.originalUrl, company: signal.company }),
    })
      .then((r) => r.json())
      .then((d: Check) => live && setCheck(d))
      .catch(() => live && setCheck({ ok: false, reason: "Check failed" }))
      .finally(() => live && setChecking(false));

    fetch("/api/summary", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        company: signal.company,
        headline: signal.headline,
        evidence: signal.evidence,
        source: signal.source,
        publishedAt: signal.publishedAt,
        age: ageLabel(signal.publishedAt),
        industry: signal.subCategory ?? signal.sector,
      }),
    })
      .then((r) => r.json())
      .then((d: { ai: boolean; summary?: Written; note?: string }) => {
        if (!live) return;
        if (d.ai && d.summary) setWritten(d.summary);
        else setAiNote(d.note ?? null);
      })
      .catch(() => live && setAiNote("The summary service could not be reached."));

    return () => {
      live = false;
    };
  }, [signal]);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      style={{ background: "rgba(0,0,0,0.55)" }}
      onClick={onClose}
    >
      <aside
        className="a-pop scroll h-full w-full max-w-[680px] overflow-y-auto p-10"
        style={{ background: "#121816", borderLeft: "1px solid rgba(255,255,255,0.12)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* -------------------------------------------------------- head */}
        <div className="flex items-start justify-between gap-6">
          <div>
            <span
              className="rounded-[999px] px-2.5 py-1 font-bold"
              style={{
                fontSize: 10,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                background: TYPE_COLOR[signal.type],
                color: "#fff",
              }}
            >
              {TYPE_LABEL[signal.type]}
            </span>
            <h2
              className="mt-4 font-bold"
              style={{ fontSize: 28, letterSpacing: "-0.02em", color: "#fff" }}
            >
              {signal.company}
            </h2>
            <p className="mt-2" style={{ fontSize: 13, color: "rgba(255,255,255,0.55)" }}>
              {signal.location} · {fmtDate(signal.publishedAt)} ·{" "}
              {lag(signal.publishedAt, signal.foundAt)}
            </p>
          </div>
          <button onClick={onClose} className="pill" style={{ borderColor: "rgba(255,255,255,0.28)", color: "rgba(255,255,255,0.7)" }}>
            Close
          </button>
        </div>

        {/* ------------------------------------------------- the two doors */}
        <div className="mt-8 flex flex-wrap gap-3">
          <a href={signal.originalUrl} target="_blank" rel="noreferrer" className="enter" style={{ minWidth: 0 }}>
            CHECK THE SOURCE
          </a>
          <Link
            href={`/finding/${signal.id}`}
            className="rounded-[999px] px-6 py-4 font-bold"
            style={{
              fontSize: 12,
              letterSpacing: "0.16em",
              color: "rgba(255,255,255,0.75)",
              border: "1px solid rgba(255,255,255,0.22)",
            }}
          >
            FULL BRIEF
          </Link>
        </div>

        {/* ----------------------------------------------- the link check */}
        {/*
          Written for a partner, not for a developer.

          This said "The page answered 200" until Bianca read it over Sumeet's
          shoulder. A status code is an answer to a question nobody in this firm
          is asking. What they want to know is where it came from and whether
          the page still says what we claim it says.
        */}
        <Block title="Where this came from">
          {checking && <Dim>Opening the page now to check it.</Dim>}
          {!checking && check && (
            <>
              <Line
                good={!!check.ok}
                text={
                  check.ok
                    ? `Found on ${SOURCE_NAME[signal.source]}. The page is live and we opened it just now.`
                    : `Found on ${SOURCE_NAME[signal.source]}, but the page will not open today. ${check.reason ?? ""}`
                }
              />
              {check.stillOnWrapper && (
                <Line
                  good={false}
                  text="Google News hands this over through a redirect, so we could not read the article from here. It will open normally when you click it."
                />
              )}
              {check.title && !check.stillOnWrapper && (
                <Dim>The page is titled: {check.title}</Dim>
              )}
              {check.companyNamed !== null && (
                <Line
                  good={!!check.companyNamed}
                  text={
                    check.companyNamed
                      ? "The company we named is on that page, so the match is sound."
                      : "The company we named is not on that page. Check the name before you ring anybody."
                  }
                />
              )}
            </>
          )}
        </Block>

        {/* -------------------------------------------------- our summary */}
        {/*
          THE CARD.

          Seven headline fields, one line each, in the order a partner asks the
          questions: what, what kind of business, where, how much, when, what
          they now need, and by when. It replaced three paragraphs that read
          like a consultant warming up. Sumeet's note was that the summary was
          not helping at all, and the reason was that it was prose. A person
          deciding who to ring out of fifteen rows is scanning, not reading.

          Both halves use the same seven labels. With a key they are written
          from the article. Without one they are filled from what the scan
          recorded, and the two fields that would be a guess are marked as
          what follows an event of this kind rather than a claim about this
          company.
        */}
        <Block title={written ? "The brief" : "The brief, from what the scan recorded"}>
          <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            <Field k="What" v={written?.what ?? signal.headline} wide />
            <Field
              k="Industry"
              v={written?.industry ?? (signal.subCategory ?? signal.sector)}
            />
            <Field k="Where" v={written?.where ?? signal.location} />
            <Field
              k="How much"
              v={
                written?.how_much ??
                (signal.valueDisplay
                  ? `${signal.valueDisplay}, as published`
                  : "Not stated")
              }
              strong={!!(written?.how_much ?? signal.valueDisplay)}
            />
            <Field
              k="When"
              v={written?.when ?? `${ageLabel(signal.publishedAt)}, ${fmtDate(signal.publishedAt)}`}
            />
            <Field
              k={written ? "What they need" : "What usually follows"}
              v={written?.need ?? FOLLOWS[signal.type].need}
              wide
            />
            <Field
              k="By when"
              v={written?.by_when ?? FOLLOWS[signal.type].byWhen}
            />
            <Field
              k="Where Mattingly fits"
              v={written?.fit ?? FOLLOWS[signal.type].fit}
            />
            <Field
              k="Company size"
              v={
                signal.size && signal.size.income
                  ? `${shortIncome(signal.size.income)} total income, ATO ${signal.size.year}`
                  : "Not published, so under $100m or not an Australian taxpayer"
              }
              wide
            />
          </dl>
          {!written && aiNote && <Dim>{aiNote}</Dim>}
        </Block>

        {/* ------------------------------------------------ the raw text */}
        <Block title="What the source actually says">
          <p
            style={{
              fontSize: 13,
              lineHeight: 1.7,
              color: "rgba(255,255,255,0.78)",
              background: "rgba(0,0,0,0.3)",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 10,
              padding: 16,
            }}
          >
            {signal.evidence || "The source gave no body text."}
          </p>
        </Block>
      </aside>
    </div>
  );
}

/* ------------------------------------------------------------- furniture */

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.24em",
          textTransform: "uppercase",
          color: "var(--color-gold)",
        }}
      >
        {title}
      </div>
      <div className="mt-4 flex flex-col gap-3">{children}</div>
    </section>
  );
}

function P({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ fontSize: 14, lineHeight: 1.65, color: "rgba(255,255,255,0.88)" }}>
      {children}
    </p>
  );
}

/** One headline field. Label above, answer below, one line each. */
function Field({
  k,
  v,
  wide,
  strong,
}: {
  k: string;
  v: string;
  wide?: boolean;
  strong?: boolean;
}) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt
        style={{
          fontSize: 9.5,
          fontWeight: 700,
          letterSpacing: "0.16em",
          textTransform: "uppercase",
          color: "rgba(255,255,255,0.36)",
        }}
      >
        {k}
      </dt>
      <dd
        className={strong ? "counter" : undefined}
        style={{
          marginTop: 3,
          fontSize: strong ? 17 : 14,
          fontWeight: strong ? 700 : 500,
          lineHeight: 1.45,
          color: strong ? "var(--color-gold)" : "rgba(255,255,255,0.9)",
        }}
      >
        {v}
      </dd>
    </div>
  );
}

function Pair({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <div
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.12em",
          textTransform: "uppercase",
          color: "rgba(255,255,255,0.38)",
        }}
      >
        {k}
      </div>
      <div style={{ fontSize: 13.5, lineHeight: 1.6, color: "rgba(255,255,255,0.86)" }}>
        {v}
      </div>
    </div>
  );
}

function Dim({ children }: { children: React.ReactNode }) {
  return (
    <p style={{ fontSize: 12, lineHeight: 1.6, color: "rgba(255,255,255,0.42)" }}>
      {children}
    </p>
  );
}

function Line({ good, text }: { good: boolean; text: string }) {
  return (
    <div className="flex items-start gap-3">
      <span
        className="mt-1.5 inline-block shrink-0 rounded-full"
        style={{ width: 7, height: 7, background: good ? "#8fbf7a" : "#e0795a" }}
        aria-hidden
      />
      <span style={{ fontSize: 13, lineHeight: 1.6, color: "rgba(255,255,255,0.84)" }}>
        {text}
      </span>
    </div>
  );
}
