import type { SignalType } from "./types";

/**
 * THE READING TEST.
 *
 * The three keyword tests in scan.ts ask whether an item is worth reading. This
 * one reads it.
 *
 * The distance between those two questions is the whole reason this file exists.
 * A keyword test can tell you the word "acquisition" appears in a document. It
 * cannot tell you whether the document is about a foundry in Bendigo being
 * bought, or about a fund manager's quarterly commentary on acquisition activity
 * in general, or about a company saying it has no plans to make acquisitions.
 * All three contain the word. Only one is worth a phone call, and no quantity of
 * additional keywords will ever separate them, because the difference is not in
 * the vocabulary. It is in what the sentence says.
 *
 * So this runs last, on the small number of items that already passed the cheap
 * tests, and it either confirms them or throws them out with a reason a person
 * can read.
 *
 * FOUR RULES, AND THEY ARE NOT NEGOTIABLE.
 *
 * It never invents a company name. It may only return a name that appears
 * literally in the text it was given, and the caller checks that before using
 * it. A name a model produced from nothing is a name somebody will read down a
 * phone to a stranger, and this product has exactly one thing going for it,
 * which is that everything on the screen came from somewhere.
 *
 * It never upgrades an item the keyword tests threw out. It only ever removes,
 * or firms up something already kept. A model that can add things back is a
 * model that has to be right about six sources it never read.
 *
 * It never blocks a scan. No key, a timeout, a bad response, a refusal: every
 * one of those ends with the scan running exactly as it does today, on keywords
 * alone, and saying so on the Sources page.
 *
 * It never costs more than a cent or two per scan. There is a hard cap on how
 * many items are sent, the model is the cheapest one made, and the answers come
 * back as a few tokens each.
 */

/* ==========================================================================
   WHAT GOES IN AND WHAT COMES BACK
   ========================================================================== */

export interface ClassifyInput {
  /** The signal id, so verdicts can be matched back without relying on order. */
  id: string;
  title: string;
  body: string;
  /** What the keyword tests concluded, so the model is correcting, not guessing. */
  keywordReason: string;
  /** The name we currently hold, and where it came from, so the weakest can be read first. */
  company?: string;
  companyBasis?: string;
}

export interface Judgement {
  /**
   * False when the article does not describe a real event at a real company in
   * an industry we sell to. The item is then dropped with the reason below.
   */
  keep: boolean;
  /**
   * True only when the article names an actual event that has actually happened
   * or been formally lodged. A plan, a rumour, a forecast or a denial is not one.
   */
  real: boolean;
  /** One sentence, in plain English, shown next to the item rather than logged. */
  reason: string;
  /**
   * The company the article is about, only where the article names one. Checked
   * against the source text by the caller before it is ever used.
   */
  company?: string;
  /** The kind of event, where the reading disagrees with the keyword. */
  type?: SignalType;
}

/* ==========================================================================
   THE PROMPT
   ========================================================================== */

/**
 * Why the instructions are this blunt.
 *
 * Every soft word in a prompt becomes a soft answer in the output, and a soft
 * answer here becomes a partner ringing a company that was never bought. So the
 * rules are stated as prohibitions with the failure named, the output shape is
 * fixed and tiny, and the model is told what the firm sells, because "is this
 * relevant" is meaningless without that and the model will otherwise invent a
 * definition of relevance and apply it consistently and wrongly.
 */
const SYSTEM = `You screen news and register items for an Australian advisory firm.

The firm sells operational and systems improvement work to industrial businesses: manufacturing, waste and recycling, packaging, logistics and warehousing, and building supplies. Its clients are privately owned mid sized companies, and its geography is the whole of Australia.

Victoria is where the firm is based and where most of the work is, but Western Australia, South Australia, Tasmania, the Northern Territory and the ACT are all in scope. NEVER reject an Australian business for being in the wrong state. The signed off rule is Australia wide, Victoria first, and first is a matter of priority rather than of eligibility.

What does disqualify a company is having no Australian operation at all. An acquisition between two Italian companies, or a merger of two Japanese shipping lines, is not ours however industrial it sounds.

An item is worth keeping only if ALL of these are true:
1. It describes a specific event that has already happened or has been formally lodged. Not a plan, not a rumour, not a forecast, not a denial, not general commentary about an industry.
2. The event happened to a specific identifiable company, not to a sector, a government, an index, a fund, or a market.
3. That company is an industrial business of the kind listed above, or a business whose operations that firm could plausibly improve.
4. The company operates in Australia.

Reject anything that is: a share price move, an analyst rating, a market wrap, a personal finance article, a product review, a sports or entertainment story, a government policy announcement with no named company, an overseas story with no Australian operation, or an opinion piece.

Classify the event as exactly one of:
DEAL: ownership changed. Acquired, merged, sold, took a stake, management buyout.
PRESSURE: financial distress. Administration, receivership, liquidation, restructure, closure, job cuts.
GROWTH: capacity added. New plant, expansion, new line, planning approval, major contract won.
PEOPLE: leadership changed. New chief executive, new chief financial officer, new operations director.

Answer with one line of JSON per item and nothing else. No preamble, no markdown, no code fence.

{"id":"the id you were given","keep":true or false,"real":true or false,"type":"DEAL" or "PRESSURE" or "GROWTH" or "PEOPLE","company":"the company name exactly as it appears in the text, or empty string","reason":"one short sentence saying why, in plain English"}

Rules for the fields:
keep is false whenever any of the four tests above fails.
real is true only when the event has happened or been lodged, false when it is planned, rumoured, forecast, denied, or merely discussed.
company must be copied character for character from the text you were given. If the text does not name a company, use an empty string. Never write a company name that is not in the text.
reason is one sentence, under twenty words, written for a person to read. Say what the article is actually about. Never use a dash of any kind in it.`;

/** The cheapest model made, which is the correct one for a yes or no on a headline. */
const MODEL = "claude-haiku-4-5-20251001";

/**
 * HOW MUCH THIS IS ALLOWED TO COST.
 *
 * The cap exists so a source which one day returns ten thousand rows cannot
 * quietly turn a few dollars a month into a bill somebody has to explain.
 *
 * It was fifty, on the reasoning that fifty was more than a busy morning
 * produces. The first live run sent exactly fifty, which is what hitting a
 * ceiling looks like, and every item past the fiftieth went through unread.
 * Those were the ones that most needed reading: the report still carried
 * Forbes, NSW Terrigal Drive and Victoria Jackson & Bill Guthy Lead as company
 * names, untouched, while the model was busy correctly throwing out Italian
 * construction mergers.
 *
 * Two hundred covers any morning these six sources can produce. At roughly
 * seven hundred tokens in and sixty out per item on Haiku, a full two hundred
 * is about twenty cents, and a normal morning is well under that.
 */
const MAX_ITEMS = 200;

/**
 * How badly an item needs reading. Higher goes first when the cap bites.
 * A register filed the name, so those are safest. A one word name off a
 * headline is the least safe thing in the product.
 */
function weakness(i: { company?: string; companyBasis?: string }): number {
  let n = 0;
  const name = (i.company ?? "").trim();
  if (!name || /company not named/i.test(name)) n += 3;
  if (i.companyBasis === "headline") n += 2;
  if (i.companyBasis === "none") n += 3;
  if (name.split(/\s+/).length === 1) n += 1;
  return n;
}
/** Small batches, because one bad item should not cost a whole morning's read. */
const BATCH = 10;
/** Enough text to judge by. Past this it is boilerplate and footers. */
const MAX_CHARS = 1200;
/** A scan that has not finished in this long is a scan somebody is waiting on. */
const TIMEOUT_MS = 20_000;

/* ==========================================================================
   IS IT ON
   ========================================================================== */

/**
 * Server side only, and deliberately a function rather than a constant so that
 * setting the key does not require a rebuild, only a restart.
 */
export function classifierOn(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

/* ==========================================================================
   READING THE ANSWER
   ========================================================================== */

const TYPES: SignalType[] = ["DEAL", "PRESSURE", "GROWTH", "PEOPLE"];

/**
 * Pulls judgements out of whatever came back.
 *
 * Split out and exported because this is the part that breaks. A model that
 * wraps its answer in a code fence, adds a sentence of preamble, or returns one
 * object instead of several is not a hypothetical, and every one of those has to
 * end in a scan that still works. So this reads line by line, ignores anything
 * that is not JSON with an id, and never throws.
 */
export function parseJudgements(raw: string): Map<string, Judgement> {
  const out = new Map<string, Judgement>();

  /* Code fences first, because a fenced block is still valid content inside. */
  const cleaned = raw.replace(/^\s*```(?:json)?\s*/gm, "").replace(/```\s*$/gm, "");

  for (const line of cleaned.split("\n")) {
    const text = line.trim();
    if (!text.startsWith("{")) continue;

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== "object") continue;

    const o = parsed as Record<string, unknown>;
    const id = typeof o.id === "string" ? o.id : "";
    if (!id) continue;

    const type = typeof o.type === "string" ? o.type.toUpperCase() : "";
    const company = typeof o.company === "string" ? o.company.trim() : "";
    const reason = typeof o.reason === "string" ? o.reason.trim() : "";

    out.set(id, {
      /* Absent means keep. A missing field must never silently delete a real
         finding, so the default on every optional field is the harmless one. */
      keep: o.keep !== false,
      real: o.real === true,
      reason: stripDashes(reason),
      company: company || undefined,
      type: TYPES.includes(type as SignalType) ? (type as SignalType) : undefined,
    });
  }

  return out;
}

/**
 * The house rule, applied at the only point where text the firm did not write
 * enters the product.
 *
 * Every other sentence in this app was written by a person who knows the rule.
 * This one comes from a model, which will produce an em dash sooner or later no
 * matter what the prompt says, so it is taken out here rather than hoped away.
 */
export function stripDashes(s: string): string {
  return s
    .replace(/\s+[‐‑‒–—―−-]+\s+/g, ", ")
    .replace(/[‐‑‒–—―−]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Did the model make the name up.
 *
 * Compared without punctuation or case, because a register writes ACME PTY LTD
 * and a headline writes Acme Pty. Ltd. and those are the same company. Anything
 * that does not appear in the text is thrown away rather than corrected, since a
 * name that is nearly right is the worst of the three outcomes.
 */
export function nameIsInText(name: string, text: string): boolean {
  const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const n = flat(name);
  if (n.length < 3) return false;
  return flat(text).includes(n);
}

/* ==========================================================================
   ASKING
   ========================================================================== */

async function askBatch(
  items: ClassifyInput[],
  key: string,
): Promise<Map<string, Judgement>> {
  const user = items
    .map(
      (i) =>
        `id: ${i.id}\ntitle: ${i.title}\ntext: ${i.body.slice(0, MAX_CHARS)}\nkeyword filter said: ${i.keywordReason}`,
    )
    .join("\n\n");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 180 * items.length,
        temperature: 0,
        system: SYSTEM,
        messages: [{ role: "user", content: user }],
      }),
    });

    if (!res.ok) return new Map();

    const data = (await res.json()) as {
      content?: { type: string; text?: string }[];
    };
    const text =
      data.content
        ?.filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("\n") ?? "";

    return parseJudgements(text);
  } catch {
    /* A timeout, a network failure, a refusal. All the same thing from here,
       which is that the reading test did not happen and the keyword result
       stands. Never rethrown, because this must not take a morning down. */
    return new Map();
  } finally {
    clearTimeout(timer);
  }
}

export interface ClassifyResult {
  /** Empty when the test did not run. Never partially trusted. */
  judgements: Map<string, Judgement>;
  /** Whether the test actually ran, which is not the same as finding nothing. */
  ran: boolean;
  /** How many items were sent, for the Sources page. */
  sent: number;
  /** How many came back with an answer, so a partial read is visible. */
  answered: number;
  /** Plain English, shown on screen. */
  note: string;
}

/**
 * Reads every item that survived the keyword tests.
 *
 * Batches go out together rather than one after another, because ten sequential
 * round trips to a model is most of a minute and somebody is watching a spinner.
 */
export async function classify(
  items: ClassifyInput[],
): Promise<ClassifyResult> {
  const key = process.env.ANTHROPIC_API_KEY?.trim();

  if (!key) {
    return {
      judgements: new Map(),
      ran: false,
      sent: 0,
      answered: 0,
      note: "Not set up, so the keyword tests decided this scan on their own",
    };
  }

  if (!items.length) {
    return {
      judgements: new Map(),
      ran: true,
      sent: 0,
      answered: 0,
      note: "Nothing survived the keyword tests, so there was nothing to read",
    };
  }

  /*
   * WEAKEST FIRST, SO THE CAP CUTS THE RIGHT END.
   *
   * If the cap is ever reached again, the items that go unread should be the
   * ones we are already most confident about, not the ones held together by a
   * guess. An item whose company name came off a headline, or which has no
   * usable name at all, is exactly what this test is for, so it goes to the
   * front of the queue rather than wherever the scan happened to put it.
   */
  const ordered = [...items].sort((a, b) => weakness(b) - weakness(a));
  const capped = ordered.slice(0, MAX_ITEMS);
  const batches: ClassifyInput[][] = [];
  for (let i = 0; i < capped.length; i += BATCH) {
    batches.push(capped.slice(i, i + BATCH));
  }

  const results = await Promise.all(batches.map((b) => askBatch(b, key)));

  const judgements = new Map<string, Judgement>();
  for (const m of results) for (const [id, j] of m) judgements.set(id, j);

  const sent = capped.length;
  const answered = judgements.size;

  return {
    judgements,
    ran: true,
    sent,
    answered,
    note: answered
      ? `Read ${answered} of ${sent} items in full`
      : `Sent ${sent} items and got nothing back, so the keyword tests stand`,
  };
}
