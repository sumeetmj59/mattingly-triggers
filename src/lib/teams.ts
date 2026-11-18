import { fmtDate, daysBetween, TYPE_LABEL } from "./format";
import { shortIncome } from "./size";
import type { Signal } from "./types";

/**
 * POSTING TO TEAMS.
 *
 * Microsoft retired the old Office 365 connector webhooks in May 2026, and the
 * webhook.office.com URLs stopped accepting posts permanently. The replacement
 * is a Power Automate Workflows URL, created from the Workflows app in Teams
 * with the "When a Teams webhook request is received" trigger. It accepts the
 * same Adaptive Card payload, so the card below is unchanged from what the old
 * connector would have taken. See DEPLOY.md for how to create the URL.
 *
 * WHAT GOES ON A CARD, AND WHY.
 *
 * Every field Maxy asked for, and a link to the source on every single one.
 * The link is not decoration. It is the difference between a tool that makes
 * claims and a tool that makes checkable claims, and it is the only reason
 * anybody should believe the rest of the card.
 *
 * Where a figure does not exist the card says so in words rather than leaving
 * a blank or printing a guess. Revenue in particular is absent for most
 * Australian private companies because no public source holds it, and a card
 * that quietly omitted that would imply we had looked and found nothing.
 */

const GOLD = "warning";
const BRAND = "https://mattingly-triggers.vercel.app";

function ageLine(s: Signal, now: string): string {
  const d = daysBetween(s.publishedAt, now);
  const when = d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
  return `${fmtDate(s.publishedAt)}, ${when}`;
}

const SOURCE_NAME: Record<string, string> = {
  accc: "ACCC acquisitions register",
  asic: "ASIC published notices",
  asx: "ASX announcements",
  planning: "Council planning register",
  trade: "Trade press",
  news: "Google News",
};

/** What this company now has to deal with. By event, never invented per company. */
const FOLLOWS: Record<Signal["type"], string> = {
  DEAL: "Two businesses to be made into one. Systems, sites and people.",
  PEOPLE: "A new leader rebuilding the operating plan and testing what they inherited.",
  GROWTH: "A second site to run as well as the first, without doubling cost.",
  PRESSURE: "Cash, cost and a restructure, usually under somebody else's deadline.",
};

function facts(s: Signal, now: string) {
  const out: { title: string; value: string }[] = [
    { title: "Industry", value: s.subCategory ?? s.sector },
    { title: "Where", value: s.location },
    { title: "What happened", value: TYPE_LABEL[s.type] },
    { title: "Published", value: ageLine(s, now) },
    {
      title: "Value published",
      value: s.valueDisplay
        ? `${s.valueDisplay}, as stated by the source`
        : "The source stated no figure",
    },
    {
      title: "Revenue",
      value: s.size?.income
        ? `${shortIncome(s.size.income)} total income, ATO ${s.size.year}`
        : "Not published. No public source holds revenue for an Australian private company under $100m",
    },
    { title: "They now need", value: FOLLOWS[s.type] },
    { title: "Found in", value: SOURCE_NAME[s.source] ?? s.source },
  ];
  if (s.counterparty) {
    out.splice(3, 0, { title: "Other side", value: s.counterparty });
  }
  return out;
}

function card(signal: Signal, now: string, heading: string) {
  return {
    type: "AdaptiveCard",
    $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
    version: "1.4",
    body: [
      {
        type: "TextBlock",
        text: heading,
        weight: "Bolder",
        size: "Small",
        color: GOLD,
        spacing: "None",
      },
      {
        type: "TextBlock",
        text: signal.company,
        weight: "Bolder",
        size: "Large",
        wrap: true,
        spacing: "Small",
      },
      {
        type: "TextBlock",
        text: signal.headline,
        wrap: true,
        isSubtle: true,
        spacing: "Small",
      },
      {
        type: "FactSet",
        facts: facts(signal, now),
        spacing: "Medium",
      },
    ],
    actions: [
      {
        type: "Action.OpenUrl",
        title: "Read the source",
        url: signal.originalUrl,
      },
      {
        type: "Action.OpenUrl",
        title: "Open Triggers",
        url: `${BRAND}/finding/${signal.id}`,
      },
    ],
  };
}

async function post(payload: unknown): Promise<boolean> {
  const url = process.env.TEAMS_WEBHOOK_URL;
  if (!url) return false;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** One card per company. Sent the morning it is found, never repeated. */
export async function alertOne(signal: Signal, now: string): Promise<boolean> {
  return post({
    type: "message",
    attachments: [
      {
        contentType: "application/vnd.microsoft.card.adaptive",
        content: card(signal, now, "WORTH A CALL"),
      },
    ],
  });
}

/**
 * The weekly three.
 *
 * Sent even when the week was quiet, with a line saying so. Silence reads as a
 * broken tool, and a tool people believe is broken gets ignored when it is
 * working.
 */
export async function weeklyThree(
  signals: Signal[],
  now: string,
  readThisWeek: number,
): Promise<boolean> {
  if (!signals.length) {
    return post({
      type: "message",
      attachments: [
        {
          contentType: "application/vnd.microsoft.card.adaptive",
          content: {
            type: "AdaptiveCard",
            $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
            version: "1.4",
            body: [
              {
                type: "TextBlock",
                text: "TRIGGERS, THIS WEEK",
                weight: "Bolder",
                size: "Small",
                color: GOLD,
              },
              {
                type: "TextBlock",
                text: "Nothing cleared the bar this week.",
                size: "Medium",
                weight: "Bolder",
                wrap: true,
              },
              {
                type: "TextBlock",
                text: `The registers were read every morning and ${readThisWeek.toLocaleString()} items went through the filters. None of them was a confirmed event at a named Australian industrial business inside the last ten days. A quiet week is a real answer, not a fault.`,
                wrap: true,
                isSubtle: true,
              },
            ],
            actions: [
              { type: "Action.OpenUrl", title: "Open Triggers", url: BRAND },
            ],
          },
        },
      ],
    });
  }

  const cards = signals.map((s, i) =>
    card(s, now, `TOP ${signals.length} THIS WEEK  ·  ${i + 1}`),
  );

  return post({
    type: "message",
    attachments: cards.map((c) => ({
      contentType: "application/vnd.microsoft.card.adaptive",
      content: c,
    })),
  });
}
