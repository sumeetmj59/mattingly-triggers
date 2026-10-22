import type { SourceId } from "./types";
import type { RawItem } from "./sources";

/**
 * RSS AND ATOM, WITH NO DEPENDENCIES.
 *
 * Six of the seven trade feeds are WordPress RSS 2.0 and one publishes Atom, so
 * this reads both. It is written by hand rather than pulled from npm for two
 * reasons. The scan runs unattended at six in the morning, so a parser that
 * cannot throw is worth more than one that is clever, and a feed reader in the
 * dependency tree is a supply chain risk on a job that runs with a cron secret.
 *
 * Everything here is defensive. A malformed feed returns an empty array, never
 * an exception, because one publisher having a bad morning must not take the
 * other five down with it.
 */

/**
 * Publishers block the default fetch agent. Manufacturers' Monthly returns 403
 * without this header and 200 with it, which is the whole difference between a
 * live source and a silent one.
 */
const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

/** A slow feed must not hold the morning run open. */
const TIMEOUT_MS = 12_000;

export interface FeedResult {
  url: string;
  ok: boolean;
  items: RawItem[];
  /** Plain English, shown on the Sources page rather than buried in a log. */
  note: string;
}

/* ==========================================================================
   FETCH
   ========================================================================== */

export async function fetchFeed(
  url: string,
  sourceId: SourceId,
  timeoutMs: number = TIMEOUT_MS,
): Promise<FeedResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "application/rss+xml, application/xml, text/xml, */*" },
      signal: controller.signal,
      /* The scan is the only thing that should decide how old the data is. */
      cache: "no-store",
    });

    if (!res.ok) {
      return { url, ok: false, items: [], note: `Returned ${res.status}` };
    }

    const xml = await res.text();
    const items = parseFeed(xml, sourceId);

    if (!items.length) {
      return { url, ok: false, items: [], note: "Parsed with no items" };
    }
    return { url, ok: true, items, note: `${items.length} read` };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return {
      url,
      ok: false,
      items: [],
      note: aborted ? "Timed out" : "Did not respond",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Every feed in parallel. One failure is recorded, never thrown. */
export async function fetchFeeds(
  urls: string[],
  sourceId: SourceId,
): Promise<FeedResult[]> {
  return Promise.all(urls.map((u) => fetchFeed(u, sourceId)));
}

/* ==========================================================================
   PARSE
   ========================================================================== */

export function parseFeed(xml: string, sourceId: SourceId): RawItem[] {
  const blocks = [...blocksOf(xml, "item"), ...blocksOf(xml, "entry")];
  const out: RawItem[] = [];

  for (const block of blocks) {
    const title = clean(tag(block, "title"));
    const url = link(block);
    if (!title || !url) continue;

    /* description first, then the full content, then the Atom summary. The
       first is short and clean, the others are the fallback when a publisher
       ships an empty description, which two of these six do intermittently. */
    const body = clean(
      tag(block, "description") ||
        tag(block, "content:encoded") ||
        tag(block, "summary") ||
        tag(block, "content"),
    );

    out.push({
      sourceId,
      title,
      /* Categories carry the sector words on WordPress feeds, and the filter
         reads title plus body only, so they are folded into the body. Without
         this a packaging story tagged Packaging with a plain headline is
         discarded before anybody sees it. */
      body: [body, categories(block).join(", ")].filter(Boolean).join(" "),
      url,
      publishedAt: toIso(
        tag(block, "pubDate") ||
          tag(block, "published") ||
          tag(block, "updated") ||
          tag(block, "dc:date"),
      ),
    });
  }

  return out;
}

/** Every <name>...</name> block, tolerant of attributes on the open tag. */
function blocksOf(xml: string, name: string): string[] {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "gi");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

/** First value of a tag, CDATA unwrapped. */
function tag(block: string, name: string): string {
  const re = new RegExp(
    `<${escapeName(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${escapeName(name)}>`,
    "i",
  );
  const m = block.match(re);
  return m ? unwrapCdata(m[1]) : "";
}

function categories(block: string): string[] {
  const re = /<category(?:\s[^>]*)?>([\s\S]*?)<\/category>/gi;
  const inline = [...block.matchAll(re)].map((m) => clean(unwrapCdata(m[1])));
  /* Atom puts the value in an attribute instead of between the tags. */
  const attr = [...block.matchAll(/<category[^>]*\bterm="([^"]+)"/gi)].map((m) =>
    clean(m[1]),
  );
  return [...new Set([...inline, ...attr])].filter(Boolean);
}

/**
 * RSS puts the url between the link tags. Atom puts it in an href attribute and
 * often lists several, so the alternate relation is the one that goes to the
 * article rather than back to the feed.
 */
function link(block: string): string {
  const plain = tag(block, "link").trim();
  if (plain && plain.startsWith("http")) return decodeEntities(plain);

  const alternate = block.match(
    /<link[^>]*\brel="alternate"[^>]*\bhref="([^"]+)"/i,
  );
  if (alternate) return decodeEntities(alternate[1]);

  const any = block.match(/<link[^>]*\bhref="([^"]+)"/i);
  if (any) return decodeEntities(any[1]);

  const guid = tag(block, "guid").trim();
  return guid.startsWith("http") ? decodeEntities(guid) : "";
}

function escapeName(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function unwrapCdata(s: string): string {
  return s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}

/* ==========================================================================
   CLEAN
   ========================================================================== */

/** Markup out, entities decoded, whitespace collapsed, house style applied. */
export function clean(raw: string): string {
  if (!raw) return "";
  let s = unwrapCdata(raw);
  s = s.replace(/<figure[\s\S]*?<\/figure>/gi, " ");
  s = s.replace(/<script[\s\S]*?<\/script>/gi, " ");
  s = s.replace(/<style[\s\S]*?<\/style>/gi, " ");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  /* WordPress appends "The post X appeared first on Y" to every description. */
  s = s.replace(/\s*The post\s+.*?appeared first on\s+.*$/i, "");
  s = deDash(s);
  return s.replace(/\s+/g, " ").trim();
}

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  hellip: "...",
  ldquo: '"',
  rdquo: '"',
  lsquo: "'",
  rsquo: "'",
  mdash: " ",
  ndash: " ",
};

export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => safeChar(parseInt(n, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => safeChar(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => ENTITIES[name.toLowerCase()] ?? m);
}

function safeChar(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return "";
  return String.fromCodePoint(code);
}

/**
 * THE HOUSE RULE, APPLIED TO TEXT WE DID NOT WRITE.
 *
 * format.ts keeps dashes out of everything the product composes. Live feed
 * text is different: the publisher wrote it and it arrives full of hyphens and
 * em dashes. Stripping them blindly turns "23-28 February" into "2328", so the
 * shape of each one decides what replaces it.
 *
 * Urls are never passed through here. A hyphen in a slug is load bearing.
 */
export function deDash(s: string): string {
  return (
    s
      /* A range between numbers becomes the word. 23-28 February reads on. */
      .replace(/(\d)\s*[-–—]\s*(\d)/g, "$1 to $2")
      /* A dash used as punctuation between clauses becomes a comma. */
      .replace(/\s+[-–—]+\s+/g, ", ")
      /* A compound word loses the join. Decision-makers, decision makers. */
      .replace(/([A-Za-z])[-–—]([A-Za-z])/g, "$1 $2")
      /* Anything still standing was decoration. */
      .replace(/[-–—]+/g, " ")
  );
}

/**
 * Feeds date items in RFC 822, ISO 8601, or something in between. Anything
 * unreadable falls back to now, because an item with no date is still a real
 * item and dropping it would be the worse error.
 */
export function toIso(raw: string): string {
  const s = raw.trim();
  if (!s) return new Date().toISOString();
  const t = Date.parse(s);
  if (Number.isNaN(t)) return new Date().toISOString();
  return new Date(t).toISOString();
}
