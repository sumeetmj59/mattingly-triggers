"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { StandingButtons, ScoreChip, EmptyTab } from "@/components/finding";
import { TypeTag } from "@/components/ui";
import { SOURCES } from "@/lib/sources";
import { useStore } from "@/lib/store";
import { industryOf, withScore } from "@/lib/rank";
import {
  fmtDateTime,
  fmtDayAndDate,
  lag,
  plural,
  stackedSiblings,
  TYPE_MEANING,
  NOW_ISO,
} from "@/lib/format";
import { ANZSIC_SUBDIVISIONS } from "@/lib/taxonomy";
import { openingFor } from "@/lib/outreach";
import type { CompanyRecord } from "@/app/api/company/route";
import type { CompanyBasis, Signal } from "@/lib/types";

/**
 * THE COMPANY.
 *
 * Everything we can say about one finding, with a source against each line.
 *
 * The organising rule of this page is that a heading is a promise. If a panel
 * is called Contact then there had better be a phone number under it, and there
 * is not one on any Australian public register, so there is no Contact panel.
 * What there is instead is a panel called "What no register will tell you",
 * which lists revenue, headcount, ownership and direct contact details and says
 * plainly where each of them actually comes from.
 *
 * An earlier version of this app had four fields called revenue band, owner,
 * service line and call angle. They were written by hand, no scraper could ever
 * produce them, and they made the pane read like finished research when it was
 * a headline and a guess. They are not coming back.
 */

/**
 * WHERE THE NAME CAME FROM.
 *
 * Shown under the company name on every finding. A name a register filed and a
 * name we read off a headline are not the same kind of fact, and the difference
 * decides whether somebody can quote it on a call without checking first.
 */
const NAME_NOTE: Record<CompanyBasis, string> = {
  register:
    "This name was published by the register in its own field, not read off a headline.",
  headline:
    "This name was read off the headline by us. Check it against the register below before you quote it.",
  none: "The item names no company. It is here because the event and the industry matched, and the name has to come from reading the original.",
};

/**
 * The other side of a deal, in a sentence, with the roles the right way round.
 *
 * Which side we are showing is not decoration. A finding on the target is a
 * company about to be bought; a finding on the acquirer is a company buying a
 * site. Those are different calls and the page has to say which it is.
 */
function otherSide(s: Signal): string {
  if (!s.counterparty) return "";
  return s.dealRole === "acquirer"
    ? `They are the acquiring party. What is being acquired is ${s.counterparty}.`
    : `They are the party being acquired. The acquirer is ${s.counterparty}.`;
}

/* ==========================================================================
   PANEL
   ========================================================================== */

function Panel({
  title,
  note,
  right,
  children,
}: {
  title: string;
  note?: string;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      className="rounded-[8px] border"
      style={{ borderColor: "var(--color-line)", background: "#fff" }}
    >
      <div
        className="flex items-start justify-between gap-4 border-b px-5 py-3.5"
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
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  value,
  sub,
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
}) {
  return (
    <div
      className="flex items-baseline gap-4 border-b py-2.5 last:border-0"
      style={{ borderColor: "var(--color-hair)" }}
    >
      <span
        className="t-11 shrink-0"
        style={{ color: "var(--color-faint)", width: 148 }}
      >
        {label}
      </span>
      <span className="t-13 min-w-0 flex-1">
        {value}
        {sub && (
          <span className="t-11 mt-0.5 block" style={{ color: "var(--color-faint)" }}>
            {sub}
          </span>
        )}
      </span>
    </div>
  );
}

/* ==========================================================================
   THE PAGE
   ========================================================================== */

export default function FindingPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { signals, ready, who } = useStore();

  const signal = useMemo(() => {
    const found = signals.find((s) => s.id === id);
    return found ? withScore(found) : null;
  }, [signals, id]);

  /* ---------------------------------------------------------- the register */

  const [record, setRecord] = useState<CompanyRecord | null>(null);
  const [lookup, setLookup] = useState<"idle" | "loading" | "done">("idle");
  const [lookupNote, setLookupNote] = useState("");

  /**
   * Looking a register up on a name nobody published is not a lookup, it is a
   * search for a phrase, and it comes back either empty or, worse, matching some
   * unrelated company with a similar word in its name. So the lookup only runs
   * when the finding actually carries a name.
   */
  useEffect(() => {
    if (!signal) return;
    if (signal.companyBasis === "none") {
      setRecord(null);
      setLookupNote(
        "This item names no company, so there is nothing to look up. Open the original and the name is usually in the first paragraph.",
      );
      setLookup("done");
      return;
    }
    let cancelled = false;
    setLookup("loading");
    fetch(`/api/company?name=${encodeURIComponent(signal.company)}`)
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        setRecord(j.record ?? null);
        setLookupNote(j.note ?? j.reason ?? "");
        setLookup("done");
      })
      .catch(() => {
        if (cancelled) return;
        setLookupNote("The register did not answer");
        setLookup("done");
      });
    return () => {
      cancelled = true;
    };
  }, [signal?.company, signal?.companyBasis, signal]);

  /* --------------------------------------------------------------- the pdf */

  const [saving, setSaving] = useState(false);

  async function download() {
    if (!signal) return;
    setSaving(true);
    try {
      const res = await fetch("/api/pdf", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(briefFor(signal, record, signals, who?.name)),
      });
      if (!res.ok) throw new Error("The brief failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${signal.company.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setSaving(false);
    }
  }

  /* ------------------------------------------------------------- rendering */

  if (!ready) return null;

  if (!signal) {
    return (
      <EmptyTab
        title="That company is not held on this machine"
        note="Findings live in this browser until Supabase takes over, so a link opened on a different laptop will not resolve. Run a scan to fill the list again."
        cta={{ href: "/scanner", label: "Open the scanner" }}
      />
    );
  }

  const source = SOURCES.find((s) => s.id === signal.source);
  const industry = industryOf(signal);
  const history = stackedSiblings(signal, signals);

  return (
    <>
      {/* ------------------------------------------------------------ crumb */}
      <button
        onClick={() => router.back()}
        className="t-11 mb-5"
        style={{ color: "var(--color-faint)" }}
      >
        Back
      </button>

      {/* ------------------------------------------------------------- head */}
      <div className="mb-8 flex items-start justify-between gap-8">
        <div className="min-w-0 max-w-3xl">
          <div className="mb-3 flex items-center gap-3">
            <span
              className="t-label rounded-full px-2.5 py-1 font-semibold"
              style={{ background: industry.accent, color: "#fff" }}
            >
              {industry.label}
            </span>
            <TypeTag type={signal.type} />
            {signal.confidence === "unconfirmed" && (
              <span
                className="t-label rounded-full border px-2.5 py-1"
                style={{
                  color: "var(--color-faint)",
                  borderColor: "var(--color-line)",
                }}
              >
                No event named
              </span>
            )}
          </div>

          <h1 className="t-40 font-semibold" style={{ letterSpacing: "-0.015em" }}>
            {signal.company}
          </h1>
          <p className="t-20 mt-2" style={{ color: "var(--color-muted)" }}>
            {signal.headline}
          </p>
          <p className="t-11 mt-3" style={{ color: "var(--color-faint)" }}>
            {NAME_NOTE[signal.companyBasis ?? "headline"]}
            {signal.counterparty ? ` ${otherSide(signal)}` : ""}
          </p>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-3">
          <ScoreChip score={signal.score ?? 0} size="md" />
          <button
            onClick={() => void download()}
            disabled={saving}
            className="rounded-[6px] px-4 py-2 font-semibold transition-all active:translate-y-px"
            style={{
              fontSize: 12,
              background: "var(--color-dark)",
              color: "#fff",
              opacity: saving ? 0.55 : 1,
            }}
          >
            {saving ? "Building the brief" : "Download PDF"}
          </button>
        </div>
      </div>

      {/* ------------------------------------------------------- the decision */}
      <div
        className="mb-8 flex items-center justify-between gap-6 rounded-[8px] border px-5 py-4"
        style={{
          borderColor: "var(--color-line)",
          background: "var(--color-paper)",
        }}
      >
        <div className="min-w-0">
          <div className="t-13 font-semibold">
            {signal.standing === "unseen"
              ? "Not filed yet"
              : signal.standing === "favourite"
                ? "Filed as a favourite"
                : signal.standing === "could"
                  ? "Filed as a maybe"
                  : "Ignored"}
          </div>
          <div className="t-11 mt-0.5" style={{ color: "var(--color-faint)" }}>
            {signal.standingBy && signal.standingAt
              ? `${signal.standingBy} on ${fmtDayAndDate(signal.standingAt)}`
              : "Everything you file carries your name and the date."}
          </div>
        </div>
        <StandingButtons signal={signal} size="md" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.35fr_0.65fr]">
        {/* ==================================================== left column */}
        <div className="grid gap-4">
          {/* the evidence */}
          <Panel
            title="What the source published"
            note="Verbatim. This is the sentence you quote on the call."
            right={
              <a
                href={signal.originalUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="t-11 shrink-0 font-semibold underline"
                style={{ color: "var(--color-olive)" }}
              >
                Open the original
              </a>
            }
          >
            <blockquote
              className="t-15 border-l-2 pl-4"
              style={{
                borderColor: "var(--color-olive)",
                color: "var(--color-dark)",
                lineHeight: 1.6,
              }}
            >
              {signal.evidence || "The source published a headline and no body."}
            </blockquote>

            <div className="mt-5">
              <Field
                label="Published"
                value={fmtDateTime(signal.publishedAt)}
                sub="Their clock, as the source stamped it"
              />
              <Field
                label="We caught it"
                value={fmtDateTime(signal.foundAt)}
                sub={`${lag(signal.publishedAt, signal.foundAt)} after they published`}
              />
              <Field
                label="Age now"
                value={`${lag(signal.publishedAt, NOW_ISO)} old`}
                sub="Nobody has called them yet is the whole advantage, and it decays"
              />
              <Field
                label="Source"
                value={source?.name ?? signal.source}
                sub={source?.what}
              />
              <Field label="Where" value={signal.location} />
            </div>
          </Panel>

          {/* the register */}
          <Panel
            title="On the Australian Business Register"
            note="The Commonwealth's own record, looked up live on the company name."
            right={
              record?.registerUrl ? (
                <a
                  href={record.registerUrl}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="t-11 shrink-0 font-semibold underline"
                  style={{ color: "var(--color-olive)" }}
                >
                  Open the record
                </a>
              ) : undefined
            }
          >
            {lookup === "loading" && (
              <div className="bar-track my-2" aria-hidden />
            )}

            {lookup === "done" && record && (
              <>
                <Field label="Legal name" value={record.legalName ?? "Not stated"} />
                <Field
                  label="ABN"
                  value={
                    record.abn ? (
                      <span className="num tabular-nums">{record.abn}</span>
                    ) : (
                      "Not stated"
                    )
                  }
                  sub={
                    record.abnStatus
                      ? `${record.abnStatus}${record.abnFrom ? ` since ${record.abnFrom}` : ""}`
                      : undefined
                  }
                />
                {record.acn && (
                  <Field
                    label="ACN"
                    value={<span className="num tabular-nums">{record.acn}</span>}
                  />
                )}
                <Field label="Entity type" value={record.entityType ?? "Not stated"} />
                {record.gstFrom && (
                  <Field label="GST registered" value={`Since ${record.gstFrom}`} />
                )}
                <Field
                  label="Registered address"
                  value={
                    [record.state, record.postcode].filter(Boolean).join(" ") ||
                    "Not stated"
                  }
                  sub="The register publishes state and postcode only, never a street"
                />
                {record.tradingNames.length > 0 && (
                  <Field
                    label="Also trades as"
                    value={record.tradingNames.slice(0, 6).join(", ")}
                  />
                )}
                <p className="t-11 mt-3" style={{ color: "var(--color-faint)" }}>
                  {record.matchNote}
                </p>
              </>
            )}

            {lookup === "done" && !record && (
              <p className="t-13" style={{ color: "var(--color-muted)" }}>
                {lookupNote ||
                  "The register returned nothing for this name. The name in the article may be a trading name that was never registered."}
              </p>
            )}
          </Panel>

          {/* the history */}
          <Panel
            title="History at this company"
            note="Everything else we hold on the same name, newest first."
          >
            {history.length === 0 ? (
              <p className="t-13" style={{ color: "var(--color-muted)" }}>
                {signal.companyBasis === "none"
                  ? "This finding names no company, so nothing can be stacked against it. Findings are only grouped when both of them carry a name."
                  : `This is the only thing we have found at ${signal.company}. One event is one event. Two inside a month is a pattern worth opening with, and this panel fills as the scanner runs.`}
              </p>
            ) : (
              <div className="grid gap-2">
                {history.map((h) => (
                  <Link
                    key={h.id}
                    href={`/finding/${h.id}`}
                    className="lift block rounded-[6px] border px-4 py-3"
                    style={{ borderColor: "var(--color-line)" }}
                  >
                    <div className="flex items-center gap-3">
                      <TypeTag type={h.type} />
                      <span className="t-13 min-w-0 flex-1 truncate">
                        {h.summary}
                      </span>
                      <span
                        className="t-11 shrink-0"
                        style={{ color: "var(--color-faint)" }}
                      >
                        {fmtDayAndDate(h.publishedAt)}
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </Panel>

          {/* what no register will tell you */}
          <Panel
            title="What no register will tell you"
            note="Named plainly, because a blank field reads as a bug and an estimate reads as a fact."
          >
            <Field
              label="Revenue"
              value="Not on any public register"
              sub="A small Australian proprietary company does not lodge financial reports with ASIC. Any tool showing you a revenue figure for one either bought an estimate or made it. ASIC company extracts are paid and cover structure, not trading."
            />
            <Field
              label="Headcount"
              value="Not on any public register"
              sub="Their own careers page and the number of roles open on it is the closest honest proxy, and it is a proxy."
            />
            <Field
              label="Ownership"
              value="Paid ASIC extract"
              sub="Directors and shareholders come from a company extract, purchased per company from ASIC or a reseller."
            />
            <Field
              label="Direct contact"
              value="Their site and Sales Navigator"
              sub="No register publishes a phone number or an email. The registered address is a state and a postcode."
            />
          </Panel>
        </div>

        {/* =================================================== right column */}
        <div className="grid gap-4">
          {/* the score */}
          <Panel
            title="Why it ranked here"
            note="Six tests, each worth a stated number. No model, no learned weights."
          >
            <div className="grid gap-2">
              {(signal.scoreReasons ?? []).map((r, i) => (
                <div key={i} className="flex items-start gap-2.5">
                  <span
                    className="mt-[6px] inline-block shrink-0 rounded-full"
                    style={{
                      width: 4,
                      height: 4,
                      background: "var(--color-olive)",
                    }}
                    aria-hidden
                  />
                  <span className="t-13" style={{ color: "var(--color-muted)" }}>
                    {r}
                  </span>
                </div>
              ))}
            </div>
            <p
              className="t-11 mt-4 border-t pt-3"
              style={{ borderColor: "var(--color-hair)", color: "var(--color-faint)" }}
            >
              The test is not how big this company is, because we cannot know
              that. It is how sure we are that something happened, at a company
              we sell to, near enough to drive to, recently enough that nobody
              has called them yet.
            </p>
          </Panel>

          {/* the classification */}
          <Panel
            title="How it was classified"
            note="A code is the Commonwealth's view. A keyword is ours."
          >
            <Field label="Industry group" value={industry.label} sub={industry.note} />
            {signal.subCategory && (
              <Field
                label="Sub category"
                value={signal.subCategory}
                sub={
                  signal.subCategoryBasis === "code"
                    ? "Published as an ANZSIC code by the register"
                    : "Read from the wording of the article by us"
                }
              />
            )}
            {signal.anzsic?.length ? (
              <Field
                label="ANZSIC classes"
                value={
                  <span className="num tabular-nums">
                    {signal.anzsic.join(", ")}
                  </span>
                }
                sub={
                  ANZSIC_SUBDIVISIONS[Number(signal.anzsic[0]?.slice(0, 2))] ??
                  undefined
                }
              />
            ) : (
              <Field
                label="ANZSIC classes"
                value="None published"
                sub="The source did not publish a code, so the classification here is ours"
              />
            )}
            <Field label="Sector" value={signal.sector} />
            {signal.reason && (
              <Field
                label="Why the filter kept it"
                value={signal.reason}
                sub={
                  signal.reasonBasis === "reading"
                    ? "Written after reading the article in full, not from the words that matched"
                    : "The words that matched, which is a test of the text rather than a reading of it"
                }
              />
            )}
            {/* Kept apart rather than overwritten. "The words said X and then
                reading it said Y" is the sentence that tells somebody whether
                to trust either, and it disappears the moment they are merged. */}
            {signal.keywordReason && signal.keywordReason !== signal.reason && (
              <Field
                label="What the word tests had said"
                value={signal.keywordReason}
                sub="Overruled by the reading test above"
              />
            )}
          </Panel>

          {/* the opening */}
          <Panel
            title="How to open the call"
            note="Built from the event, not written by anybody clever."
          >
            <p className="t-13" style={{ color: "var(--color-muted)" }}>
              {TYPE_MEANING[signal.type]}
            </p>
            <div
              className="t-13 mt-3 rounded-[6px] border px-4 py-3"
              style={{
                borderColor: "var(--color-warmline)",
                background: "var(--color-warm)",
                color: "var(--color-warmtext)",
                lineHeight: 1.6,
              }}
            >
              {openingFor(signal)}
            </div>
            <p className="t-11 mt-3" style={{ color: "var(--color-faint)" }}>
              This is a starting sentence, not a script. It is here because a
              call opens better when you can name the thing that happened and
              the day it was published, and both of those are on this page.
            </p>
          </Panel>

          {/* the numbers */}
          <Panel title="At a glance">
            <Field
              label="Found by"
              value={source?.name ?? signal.source}
              sub={source?.host}
            />
            <Field
              label="Name came from"
              value={
                signal.companyBasis === "register"
                  ? "The register's own field"
                  : signal.companyBasis === "none"
                    ? "Nowhere, no company named"
                    : "Our reading of the headline"
              }
            />
            {signal.counterparty && (
              <Field
                label={
                  signal.dealRole === "acquirer"
                    ? "What is being bought"
                    : "The acquirer"
                }
                value={signal.counterparty}
                sub={
                  signal.dealRole === "acquirer"
                    ? "The register named an asset rather than a company on the other side, so the company on this finding is the buyer."
                    : "This company is the target, which is usually the one worth calling."
                }
              />
            )}
            <Field
              label="Other findings"
              value={
                history.length
                  ? plural(history.length, "finding", "findings")
                  : "None yet"
              }
            />
            <Field
              label="Confidence"
              value={
                signal.confidence === "unconfirmed"
                  ? "Right industry, no event named"
                  : "An event was named"
              }
            />
          </Panel>
        </div>
      </div>
    </>
  );
}

/* ==========================================================================
   THE OPENING LINE
   ========================================================================== */

/**
 * One sentence, assembled from facts already on the page.
 *
 * Nothing here is generated or inferred. It is the event, the place and the
 * date, arranged so somebody can read it aloud. If that seems thin, that is
 * because it is honest: the value is in knowing on Tuesday morning, not in a
 * clever paragraph written about a headline.
 */

/* ==========================================================================
   THE BRIEF
   ========================================================================== */

/** Turns the page into the blocks the PDF route draws. */
function briefFor(
  s: Signal,
  record: CompanyRecord | null,
  all: Signal[],
  by?: string,
) {
  const source = SOURCES.find((x) => x.id === s.source);
  const industry = industryOf(s);
  const history = stackedSiblings(s, all);

  const registerLines = record
    ? [
        `Legal name: ${record.legalName ?? "not stated"}`,
        `ABN: ${record.abn ?? "not stated"}${record.abnStatus ? ` (${record.abnStatus})` : ""}`,
        record.acn ? `ACN: ${record.acn}` : "",
        `Entity type: ${record.entityType ?? "not stated"}`,
        record.gstFrom ? `GST registered since ${record.gstFrom}` : "",
        `Registered address: ${[record.state, record.postcode].filter(Boolean).join(" ") || "not stated"}`,
        record.tradingNames.length
          ? `Also trades as: ${record.tradingNames.slice(0, 6).join(", ")}`
          : "",
        record.matchNote,
      ].filter(Boolean)
    : [
        "No current entry was found on the Australian Business Register for this name. The name in the article may be a trading name that was never registered.",
      ];

  return {
    title: s.company,
    subtitle: `${industry.label}. ${s.location}. ${source?.name ?? s.source}, published ${fmtDayAndDate(s.publishedAt)}.`,
    sections: [
      { heading: "The event", lines: [s.headline] },
      {
        heading: "The company name",
        lines: [
          NAME_NOTE[s.companyBasis ?? "headline"],
          otherSide(s),
        ].filter(Boolean),
      },
      {
        heading: "What the source published, verbatim",
        lines: [s.evidence || "The source published a headline and no body."],
      },
      {
        heading: "Timing",
        lines: [
          `Published ${fmtDateTime(s.publishedAt)}`,
          `Caught by the scan ${fmtDateTime(s.foundAt)}, ${lag(s.publishedAt, s.foundAt)} later`,
          `${lag(s.publishedAt, NOW_ISO)} old as this brief was made`,
        ],
      },
      {
        heading: `Why it scored ${s.score ?? 0} out of 100`,
        lines: s.scoreReasons ?? [],
      },
      {
        heading: "Classification",
        lines: [
          `Industry group: ${industry.label}`,
          s.subCategory
            ? `Sub category: ${s.subCategory} (${s.subCategoryBasis === "code" ? "published as an ANZSIC code by the register" : "read from the wording by us"})`
            : "",
          s.anzsic?.length
            ? `ANZSIC classes: ${s.anzsic.join(", ")}`
            : "ANZSIC classes: none published by the source",
          s.reason
            ? `Why the filter kept it: ${s.reason} (${s.reasonBasis === "reading" ? "written after reading the article in full" : "the words that matched"})`
            : "",
          s.keywordReason && s.keywordReason !== s.reason
            ? `What the word tests had said, before it was read: ${s.keywordReason}`
            : "",
        ].filter(Boolean),
      },
      { heading: "On the Australian Business Register", lines: registerLines },
      {
        heading: "History at this company",
        lines: history.length
          ? history.map(
              (h) => `${fmtDayAndDate(h.publishedAt)}: ${h.summary}`,
            )
          : ["Nothing else has been found at this company yet."],
      },
      { heading: "A way to open the call", lines: [openingFor(s)] },
      {
        heading: "What no register will tell you",
        lines: [
          "Revenue: not on any public register. A small Australian proprietary company does not lodge financial reports with ASIC.",
          "Headcount: not on any public register. Their careers page is the closest honest proxy.",
          "Ownership: available only from a paid ASIC company extract.",
          "Direct contact: no register publishes a phone number or an email.",
        ],
      },
    ],
    footer: `Source: ${s.originalUrl}. Prepared by Mattingly Triggers${by ? ` for ${by}` : ""} on ${fmtDateTime(NOW_ISO)}. Every line above came from a public register or a decision recorded in the tool. Nothing was inferred.`,
  };
}
