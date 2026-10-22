import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * OUR OWN READ OF ONE FINDING.
 *
 * Paired with the source link, and the pairing is the point. One button gives
 * our summary, the other opens the register or the article it came from, so
 * anything we say can be checked against the thing we said it about in two
 * clicks. A summary nobody can check is just a confident sentence.
 *
 * Two rules the model is held to, and they are the same rules the filter runs
 * under. It may only use the text it is given, and where the text does not say
 * something, the answer is that the source did not say. No company is named
 * that is not in the text, no figure is produced that is not in the text, and
 * nothing is inferred about revenue, ownership or what the company needs.
 *
 * With no key the route answers honestly rather than failing, and the panel
 * falls back to the facts the scan already holds, which are not a guess either.
 */

const MODEL = "claude-haiku-4-5";
const TIMEOUT_MS = 18_000;

const SYSTEM = `You are briefing a partner at Mattingly, a boutique commercial advisory firm in Geelong, Victoria, on one item that came off an Australian public register or trade publication this morning. They have twenty of these to get through and they are deciding who to ring.

WHO MATTINGLY IS, so your last two answers are grounded rather than generic.
Four service lines: Strategy and Growth. Deals and Integration. Transformation and Execution. AI Strategy, Adoption and Automation.
They sell to privately owned mid market industrial businesses in Australia, founder led or private equity backed, in manufacturing, packaging, waste and recycling, logistics and warehousing, and building supplies.
The pattern they win from is due diligence, then acquisition, then the transformation work that follows it. A company that has just been bought, just bought something, just changed its chief executive, just opened a site or just gone into administration is a company whose operating model is about to be rebuilt by somebody.

WHAT YOU MUST NOT DO, and these are absolute.
Use only the text provided. Never name a company, a figure, a date or a place that is not in it.
Never estimate revenue, headcount or ownership. If the text does not say, the answer is that the source does not say.
Never claim Mattingly has worked with this company or in this specific situation. You may say what the firm does. You may not invent a credential.
No dash characters of any kind anywhere in your answer.
Be concrete and short. Full sentences, no bullet fragments, no consultant filler. Never write "leverage", "synergies", "strategic imperative" or "well positioned".

HOW TO WRITE IT.
This is a card a partner reads in eight seconds, not a paragraph. Every field is one line. Hard limits, and they are limits not suggestions: what, twenty words. industry, eight words. where, six words. how_much, eight words. need, fifteen words. by_when, twelve words. fit, twelve words.
No preamble, no "this article reports that", no restating the company name in every field.

ANSWER AS JSON ONLY, no code fence, exactly these seven keys.

{
 "what": "What happened. The event itself, not the context.",
 "industry": "What this business does for a living, judged from the article and not from one matching word. If it is a retailer, a landlord, a miner, a fund or a government body, say that plainly.",
 "where": "The place the article names. If it names none, write 'Not stated'.",
 "how_much": "The money figure the article states and what it is for, for example '$40m, the purchase price'. If it states none, write 'Not stated'.",
 "when": "When it was published, using the age you were given, for example 'Two days ago, 17 October'.",
 "need": "What this company now has to get done because of it. Only what follows from the event.",
 "by_when": "The window to call and why it closes, for example 'Within ninety days, before integration decisions are locked'.",
 "fit": "Which one or two of the four service lines fit, named exactly. If this is not a Mattingly client, write 'Not a fit' and the reason in four words."
}`;

interface Body {
  company?: string;
  headline?: string;
  evidence?: string;
  source?: string;
  publishedAt?: string;
  /** Plain English age, so the model opens with how recent this is. */
  age?: string;
  industry?: string;
}

export async function POST(req: Request) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    return NextResponse.json({
      ai: false,
      note: "No ANTHROPIC_API_KEY, so this panel is showing what the scan recorded rather than a written summary.",
    });
  }

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const text = [
    `Source: ${body.source ?? "unknown"}`,
    `Published: ${body.publishedAt ?? "not stated"}`,
    `How recent: ${body.age ?? "not stated"}`,
    `Company our filter named: ${body.company ?? "none"}`,
    `Industry our filter guessed: ${body.industry ?? "none"}`,
    `Headline: ${body.headline ?? ""}`,
    `Text: ${(body.evidence ?? "").slice(0, 2500)}`,
    "",
    "Our filter is a keyword test and it is often wrong about the industry. Judge the business from the text, not from our guess.",
  ].join("\n");

  const control = new AbortController();
  const bail = setTimeout(() => control.abort(), TIMEOUT_MS);

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: control.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 400,
        temperature: 0,
        system: SYSTEM,
        messages: [{ role: "user", content: text }],
      }),
    });

    if (!res.ok) {
      return NextResponse.json({ ai: false, note: `The model answered ${res.status}.` });
    }

    const data = (await res.json()) as {
      content?: { type: string; text?: string }[];
    };
    const raw = (data.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("")
      .trim()
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/, "")
      .trim();

    try {
      return NextResponse.json({ ai: true, summary: JSON.parse(raw) });
    } catch {
      /* A model that did not return clean JSON is not a reason to show nothing.
         The prose still answers the question. */
      return NextResponse.json({ ai: true, summary: { what: raw } });
    }
  } catch {
    return NextResponse.json({ ai: false, note: "The model could not be reached." });
  } finally {
    clearTimeout(bail);
  }
}
