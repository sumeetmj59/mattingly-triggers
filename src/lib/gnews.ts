import type { RawItem } from "./sources";
import { clean, decodeEntities, toIso } from "./rss";

/**
 * GOOGLE NEWS AUSTRALIA, LIVE.
 *
 * The widest of the six and the least trustworthy, in that order. It reads the
 * whole Australian press rather than six trade titles, so it is the only source
 * that catches a Bendigo fabricator changing hands when the story runs in the
 * Bendigo Advertiser and nowhere else. It also returns opinion columns, listicles
 * and offshore stories with one Australian word in them, which is why every
 * finding from here is checked against the same event, industry and place tests
 * as everything else and usually loses.
 *
 * Nothing here is a filed name. Google publishes a headline and a publisher, so
 * every company off this source is read off the headline and is labelled a
 * reading rather than a fact all the way to the detail page.
 *
 * ONE OPEN QUESTION, DELIBERATELY LEFT OPEN.
 * The feed's own copyright line restricts it to personal, non commercial use.
 * That question is with Andrew Maxwell. Until it is answered this source stays
 * marked "Check with Maxy" on the Sources page, and the safer replacement, if
 * the answer is no, is Google Alerts RSS on a Mattingly account, which is the
 * same content under a different licence.
 */

const BASE = "https://news.google.com/rss/search";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const TIMEOUT_MS = 12_000;

/**
 * Every query is scoped three ways at once: the event, the industry and the
 * country. Dropping any one of the three floods the run. An early version asked
 * only for the event and the country and returned four hundred items, of which
 * the industry filter kept eleven, so the scoping is done at Google's end where
 * it costs nothing rather than at ours where it costs a fetch.
 *
 * when:7d is Google's own recency operator. Anything older is somebody else's
 * news by the time we would call.
 */
/**
 * THE HUNDRED ITEM CEILING, AND WHY THE QUERIES ARE SPLIT.
 *
 * A Google News RSS feed returns at most a hundred items and says nothing when
 * it truncates. Eight broad queries were averaging ninety items each, which
 * means several were sitting on the ceiling and Google was quietly throwing
 * away the rest before we ever saw it. Items were going missing for a reason
 * that had nothing to do with our filters, and no amount of filter work would
 * have found them.
 *
 * The fix is narrower queries, not more of them for its own sake. Each one now
 * pairs a single event group with a single industry group, so the result set
 * is small enough to come back whole. Five industry groups by six event groups
 * would be thirty queries, which is more fetches than this needs, so the
 * industries are grouped into three that rarely co-occur in a headline.
 *
 * The check that this worked lives in the adapter: any query that comes back
 * with a hundred items is reported as truncated on the Sources page rather
 * than passing silently.
 */
const MAKE =
  '(manufacturer OR manufacturing OR factory OR foundry OR fabrication OR packaging)';
const MOVE =
  '(logistics OR freight OR warehouse OR "distribution centre" OR transport OR haulage)';
const RESOURCE =
  '("waste management" OR recycling OR "building products" OR quarry OR "building supplies")';

const GROUPS: Array<{ tag: string; terms: string }> = [
  { tag: "make and pack", terms: MAKE },
  { tag: "move and store", terms: MOVE },
  { tag: "waste and building", terms: RESOURCE },
];

const EVENTS: Array<{ tag: string; terms: string }> = [
  {
    tag: "Ownership change",
    terms: '(acquires OR "acquired by" OR takeover OR buys OR "has bought")',
  },
  {
    tag: "Private equity",
    terms: '("private equity" OR "management buyout" OR divests OR "sells its")',
  },
  {
    tag: "Distress",
    terms:
      '(administration OR receivership OR liquidation OR "voluntary administration")',
  },
  {
    tag: "Closures and cuts",
    terms: '("job cuts" OR redundancies OR "closes its" OR shuts)',
  },
  {
    tag: "Leadership change",
    terms:
      '("appointed chief executive" OR "new chief executive" OR "new managing director" OR "appoints CFO")',
  },
  {
    tag: "Expansion",
    terms:
      '("new facility" OR "new plant" OR "distribution centre" OR "expands its" OR "opens new")',
  },
];

export interface NewsQuery {
  /** Shown on the Sources page so the query set is never a mystery. */
  label: string;
  q: string;
}

/**
 * Eighteen narrow queries rather than eight broad ones, plus two that are
 * scoped by place instead of by industry, because a Victorian expansion story
 * often names the town and never names the sector.
 */
export const NEWS_QUERIES: NewsQuery[] = [
  ...EVENTS.flatMap((e) =>
    GROUPS.map((g) => ({
      label: `${e.tag}, ${g.tag}`,
      q: `${e.terms} ${g.terms} Australia when:7d`,
    })),
  ),
  {
    label: "Expansion, Victoria by place",
    q: `${MAKE} (Victoria OR Melbourne OR Geelong OR Dandenong OR Ballarat OR Bendigo) (expansion OR "new site" OR investment) when:7d`,
  },
  {
    label: "Expansion, New South Wales and Queensland by place",
    q: `${MAKE} (Sydney OR Newcastle OR Brisbane OR Toowoomba OR Ipswich) (expansion OR "new site" OR investment) when:7d`,
  },
];

export interface NewsResult {
  ok: boolean;
  items: RawItem[];
  scanned: number;
  note: string;
}

export function newsFeedUrl(q: string): string {
  return `${BASE}?q=${encodeURIComponent(q)}&hl=en-AU&gl=AU&ceid=AU:en`;
}

export async function fetchGoogleNews(): Promise<NewsResult> {
  const results = await Promise.all(
    NEWS_QUERIES.map(async (query) => ({
      query,
      xml: await getFeed(newsFeedUrl(query.q)),
    })),
  );

  const answered = results.filter((r) => r.xml !== null);
  if (!answered.length) {
    return { ok: false, items: [], scanned: 0, note: "No query answered" };
  }

  /* The same story is syndicated across mastheads and matches several queries,
     so the same headline arrives many times over. The headline is the key,
     lowercased, because the url differs per masthead while the story does not. */
  const seen = new Set<string>();
  const items: RawItem[] = [];

  /**
   * TRUNCATION HAS TO REPORT ITSELF.
   *
   * Google caps an RSS feed at a hundred items and does not say so. A query
   * that comes back with exactly a hundred has almost certainly been cut off,
   * and the items beyond the cut are invisible to every filter downstream.
   * That is the worst kind of gap, because the tool looks like it is working.
   *
   * Any query sitting on the ceiling is named on the Sources page so it can be
   * split further, which is the only real fix.
   */
  const truncated: string[] = [];

  for (const { query, xml } of answered) {
    if (!xml) continue;
    const parsed = parseNews(xml, query.label);
    if (parsed.length >= 100) truncated.push(query.label);
    for (const item of parsed) {
      const key = item.title.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }

  const failed = NEWS_QUERIES.length - answered.length;

  const parts = [`${items.length} read from ${NEWS_QUERIES.length} queries`];
  if (failed) parts.push(`${failed} failed`);
  if (truncated.length) {
    parts.push(
      `${truncated.length} hit Google's hundred item cap and were cut short: ${truncated.slice(0, 3).join(", ")}`,
    );
  }

  return {
    ok: failed === 0 && truncated.length === 0,
    items,
    scanned: items.length,
    note: parts.join(". "),
  };
}

async function getFeed(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: {
        "user-agent": UA,
        accept: "application/rss+xml, application/xml, text/xml, */*",
      },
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
 * This does not reuse the shared feed parser, and the reason is the title.
 *
 * Google writes every headline as "Headline, Publisher", joined by a dash that
 * the shared cleaner turns into a comma. Left alone, the publisher is the last
 * proper noun run in the string and the company extractor cheerfully returns
 * "Australian Financial Review" as the company. The publisher is available in
 * the item's own source tag, so it can be removed precisely rather than guessed
 * at, and that has to happen before any cleaning.
 */
export function parseNews(xml: string, queryLabel: string): RawItem[] {
  const blocks = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].map((m) => m[1]);
  const out: RawItem[] = [];

  for (const block of blocks) {
    const publisher = clean(tagText(block, "source"));
    const rawTitle = tagText(block, "title");
    const title = clean(stripPublisher(rawTitle, publisher));
    if (!title) continue;

    const url = decodeEntities(tagText(block, "link").trim());
    if (!url.startsWith("http")) continue;

    const facts = [
      publisher ? `Reported by ${publisher}` : "",
      `Matched our ${queryLabel.toLowerCase()} query`,
    ]
      .filter(Boolean)
      .join(". ");

    out.push({
      sourceId: "news",
      title,
      /* Google's description is the same headline wrapped in an anchor, so it
         adds nothing. The publisher and the query that found it do, because
         between them they say where this came from and why it is here. */
      body: `${facts}. ${title}`,
      url,
      publishedAt: toIso(tagText(block, "pubDate")),
      facts,
    });
  }

  return out;
}

/**
 * Google joins the publisher on with a spaced hyphen. Publisher names contain
 * their own hyphens and commas, so this removes the known publisher from the
 * end of the string rather than splitting on the separator and hoping.
 */
function stripPublisher(title: string, publisher: string): string {
  const t = decodeEntities(title).trim();
  if (!publisher) return t;
  const at = t.lastIndexOf(publisher);
  if (at <= 0) return t;
  return t.slice(0, at).replace(/[\s‐-―,;:|-]+$/, "").trim() || t;
}

function tagText(block: string, name: string): string {
  const m = block.match(
    new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i"),
  );
  if (!m) return "";
  return m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
}
