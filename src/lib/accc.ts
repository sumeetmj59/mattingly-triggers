import type { RawItem } from "./sources";
import { firstParty, looksLikeEntity } from "./company-name";
import { clean, decodeEntities, toIso } from "./rss";

/**
 * THE ACCC ACQUISITIONS REGISTER, LIVE.
 *
 * Every notifiable acquisition since 1 January 2026. Both sides are named, a
 * case number is attached, and it is public within one business day. That makes
 * it the single best source in the product: no interpretation, no journalism,
 * just the fact that ownership is changing.
 *
 * The register is a Drupal view. Twenty rows to a page and a plain page query
 * parameter, so three pages is sixty of the most recent acquisitions, which
 * comfortably covers a day even when the register is busy.
 *
 * There is no API and no feed. This parses the rendered page, which means the
 * markup is a dependency. If ACCC redesign the register this file breaks and
 * nothing else does, which is the reason it is a file of its own.
 */

const BASE =
  "https://www.accc.gov.au/public-registers/mergers-and-acquisitions-registers/acquisitions-register";

const ORIGIN = "https://www.accc.gov.au";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const TIMEOUT_MS = 15_000;

/** How many pages back to read. Twenty rows each. */
const PAGES = 3;

export interface Acquisition {
  /** "Lone Star Funds, ContiTech" as ACCC titles it. */
  title: string;
  url: string;
  publishedAt: string;
  /** MN-85043. Unique per acquisition, which makes it the natural id. */
  caseNumber: string;
  status: string;
  acquirers: string;
  targets: string;
  /**
   * Official ANZSIC codes for the parties. Four digits, several per row, and
   * present on every row without exception. This is the most valuable field on
   * the register and the reason ACCC can be filtered accurately.
   */
  anzsic: string[];
  /** Everything the row said, flattened. What the filter reads. */
  text: string;
}

export interface AcccResult {
  ok: boolean;
  items: RawItem[];
  scanned: number;
  note: string;
}

export async function fetchAcccRegister(): Promise<AcccResult> {
  const pages: string[] = [];
  let failures = 0;

  for (let p = 0; p < PAGES; p++) {
    const html = await getPage(`${BASE}?page=${p}`);
    if (html === null) {
      failures++;
      continue;
    }
    pages.push(html);
  }

  if (!pages.length) {
    return { ok: false, items: [], scanned: 0, note: "Register did not respond" };
  }

  const seen = new Set<string>();
  const items: RawItem[] = [];

  for (const html of pages) {
    for (const a of parseRegister(html)) {
      /* The same acquisition can appear twice when a page boundary shifts
         between requests, and the case number is the only thing that is
         reliably unique, so it is the deduplication key rather than the url. */
      const key = a.caseNumber || a.url;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(toRawItem(a));
    }
  }

  return {
    ok: true,
    items,
    scanned: items.length,
    note: failures
      ? `${items.length} read, ${failures} of ${PAGES} pages failed`
      : `${items.length} read`,
  };
}

async function getPage(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ==========================================================================
   PARSE
   ========================================================================== */

/**
 * Every label that can follow a party field on the register.
 *
 * Getting this list short was a real bug rather than a tidiness problem. The
 * original stopped the target field at "Other parties", and the register writes
 * "Other party(ies)", so the field never stopped: it ran through the other
 * parties, the ANZSIC codes and the whole description, and what arrived at the
 * company column was two hundred words of a lawyer's prose.
 */
const PARTY_STOPS = [
  "Other party",
  "Other parties",
  "Acquisition status",
  "ANZSIC code",
  "Description",
  "Effective",
  "Case number",
  "Date",
];

export function parseRegister(html: string): Acquisition[] {
  /* Rows are siblings rather than nested, so each one runs until the next row
     opens or the list ends. Matching a closing div would stop at the first
     inner card instead of the end of the row. */
  const rows = html.split('<div class="views-row">').slice(1);
  const out: Acquisition[] = [];

  for (const row of rows) {
    const block = row.split("<nav")[0].split("</main")[0];

    const title = clean(between(block, "<h3>", "</h3>"));
    if (!title) continue;

    const href = first(block, /href="([^"]+)"/);
    if (!href) continue;

    const flat = flatten(block);

    out.push({
      title,
      url: href.startsWith("http") ? href : `${ORIGIN}${decodeEntities(href)}`,
      publishedAt: toIso(first(block, /<time[^>]*datetime="([^"]+)"/) ?? ""),
      caseNumber: first(flat, /Case number\s+([A-Z]{2}\s?[-–—]?\s?\d+)/i) ?? "",
      status: field(flat, "Acquisition status", ["Type", "Case number"]),
      acquirers: field(flat, "Acquirer(s)", PARTY_STOPS.concat("Target(s)")),
      targets: field(flat, "Target(s) or vendor(s)", PARTY_STOPS),
      anzsic: anzsicCodes(flat),
      text: flat,
    });
  }

  return out;
}

/**
 * The register is a flat run of labels and values with no per field markup to
 * grab, so a value is read as the text between its own label and whichever
 * label comes next. Passing the possible followers in rather than assuming a
 * fixed order matters, because rows with no other parties skip that label.
 */
function field(flat: string, label: string, stops: string[]): string {
  const at = flat.indexOf(label);
  if (at < 0) return "";
  const after = flat.slice(at + label.length);
  let end = after.length;
  for (const stop of stops) {
    const i = after.indexOf(stop);
    if (i >= 0 && i < end) end = i;
  }
  return after.slice(0, end).replace(/\s+/g, " ").trim();
}

function flatten(block: string): string {
  return clean(block);
}

/**
 * The codes sit in their own labelled run, between the ANZSIC label and the
 * Description that follows it. Scanning the whole row instead would pick up
 * case numbers, ABNs and file numbers, all of which are also four digits in
 * places, so the boundary matters more than it looks.
 */
function anzsicCodes(flat: string): string[] {
  const at = flat.search(/ANZSIC code/i);
  if (at < 0) return [];
  const after = flat.slice(at);
  const end = after.search(/\bDescription\b/);
  const run = end > 0 ? after.slice(0, end) : after;
  return [...new Set([...run.matchAll(/\b(\d{4})\b/g)].map((m) => m[1]))];
}

function between(s: string, open: string, close: string): string {
  const a = s.indexOf(open);
  if (a < 0) return "";
  const b = s.indexOf(close, a + open.length);
  if (b < 0) return "";
  return s.slice(a + open.length, b);
}

function first(s: string, re: RegExp): string | null {
  const m = s.match(re);
  return m ? m[1] : null;
}

/**
 * The register names companies and says almost nothing about them, so the body
 * has to carry acquirer and target explicitly. Without that a Victorian
 * manufacturer named only in the target field is invisible to the filter.
 */
function toRawItem(a: Acquisition): RawItem {
  /* WHICH SIDE IS THE COMPANY.
     The target normally is, because they are the one about to be absorbed and
     the one worth calling. But plenty of rows have a site, a rail corridor or a
     book of contracts in the target field instead of an entity, and in that case
     the only company the register named is the acquirer. Saying which of the two
     is on the finding matters, so the role travels with the name. */
  const target = firstParty(a.targets);
  const acquirer = firstParty(a.acquirers);
  const targetIsCompany = looksLikeEntity(target);
  const acquirerIsCompany = looksLikeEntity(acquirer);

  /* Parties and status only. The register's Description is deliberately left
     out of the facts, because it is written by the acquirer's lawyers and runs
     to a thousand words of industry boilerplate. */
  const facts = [
    a.acquirers ? `Acquirer ${a.acquirers}` : "",
    a.targets ? `Target ${a.targets}` : "",
    a.status ? `Status ${a.status}` : "",
    a.caseNumber ? `Case ${a.caseNumber}` : "",
  ]
    .filter(Boolean)
    .join(". ");

  return {
    sourceId: "accc",
    title: a.title,
    /* The full text still travels, because the locality of an Australian
       target is often only stated in the description. */
    body: `${facts}. ${a.text}`,
    url: a.url,
    publishedAt: a.publishedAt,
    anzsic: a.anzsic,
    facts,
    /* The register named the parties in their own fields, so nothing downstream
       has to read a name off a headline. */
    company: targetIsCompany ? target : acquirerIsCompany ? acquirer : "",
    companyRole: targetIsCompany
      ? "target"
      : acquirerIsCompany
        ? "acquirer"
        : undefined,
    counterparty: targetIsCompany ? acquirer : target,
  };
}
