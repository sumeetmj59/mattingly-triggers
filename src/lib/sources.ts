import type { SourceMeta, SourceId } from "./types";
/* The news query set lives with the adapter that runs it, so the page and the
   scan can never describe two different query sets. The import back the other
   way is type only and erased, so there is no runtime cycle here. */
import { NEWS_QUERIES } from "./gnews";

/**
 * THE SIX PLACES WE SEARCH.
 *
 * LinkedIn is deliberately excluded. It blocks bots and scraping it puts the
 * Sales Navigator seat at risk. Sales Navigator stays a manual tool.
 *
 * Every adapter below implements the same interface, so swapping a mock for a
 * live fetch is a one function change and nothing above it needs to know.
 */
export const SOURCES: SourceMeta[] = [
  {
    id: "accc",
    name: "ACCC acquisitions register",
    host: "accc.gov.au",
    what: "Every notifiable acquisition since 1 January 2026, acquirer and target both named, public within one business day",
    legal: "Clear",
    live: true,
    volume: 60,
    accent: "var(--color-gold)",
  },
  {
    id: "asic",
    name: "ASIC published notices",
    host: "publishednotices.asic.gov.au",
    what: "External administrator and controller appointments, winding up applications, schemes of arrangement. Sits behind an AWS WAF challenge that answers every server request with an empty 202, so it needs a headless browser rather than a fetch",
    legal: "Clear",
    live: false,
    volume: 212,
    accent: "var(--color-orange)",
  },
  {
    id: "asx",
    name: "ASX announcements",
    host: "asx.api.markitdigital.com",
    what: "Three hundred of the most recent market announcements, each carrying the listed entity's registered name and its GICS classification, so the industry filter reads a code rather than a headline",
    legal: "Clear",
    live: true,
    volume: 300,
    accent: "var(--color-moss)",
  },
  {
    id: "planning",
    name: "Planning applications",
    host: "planningalerts.org.au",
    what: "Development applications across 255 councils, read as six rings over the industrial land around Melbourne, Geelong, Sydney, Newcastle and Brisbane. The only source that names a street address on every row",
    legal: "Clear",
    live: true,
    volume: 480,
    accent: "var(--color-bronze)",
  },
  {
    id: "trade",
    name: "Trade press and company sites",
    host: "7 feeds plus careers pages",
    what: "Manufacturers' Monthly, Inside Waste, Waste Management Review, MHD Supply Chain, Fully Loaded, Inside Construction. PKN Packaging has no working feed and is read by newsletter instead",
    legal: "Clear",
    live: true,
    volume: 55,
    accent: "var(--color-olive)",
  },
  {
    id: "news",
    name: "Google News Australia",
    host: "news.google.com",
    what: "Eight queries, each one scoped to an event, our industries and Australia at once, over the last seven days. The widest source and the least trustworthy, so nothing from it arrives with a filed company name",
    legal: "Check with Maxy",
    live: true,
    volume: 400,
    accent: "var(--color-muted)",
  },
];

export const SOURCE_BY_ID: Record<SourceId, SourceMeta> = SOURCES.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<SourceId, SourceMeta>,
);

/**
 * Build order recommendation from the handover pack.
 * Do not start with Google News. It is the noisiest and the terms question is
 * still open. Start with ACCC and the trade feeds, both free and clean.
 */
export const BUILD_ORDER: SourceId[] = [
  "accc",
  "trade",
  "asic",
  "planning",
  "asx",
  "news",
];

/** The query set registered against each source. Shown on the Sources page. */
export const QUERIES: Record<SourceId, string[]> = {
  accc: [
    "ANZSIC 11 to 12, food and beverage manufacturing",
    "ANZSIC 15, pulp, paper and converted paper product",
    "ANZSIC 19 to 22, non metallic mineral and primary metal",
    "ANZSIC 29 to 30, waste collection, treatment and disposal",
    "ANZSIC 46 to 53, road transport, warehousing and logistics",
    "Creeping acquisition flag, serial acquirer aggregation",
  ],
  asic: [
    "Restructuring practitioner appointed, Part 5.3B",
    "Voluntary administrator appointed",
    "Receiver or controller appointed",
    "Application for winding up filed",
    "Scheme of arrangement",
  ],
  asx: [
    "Twelve pages of the announcements endpoint, three hundred rows",
    "GICS Capital Goods, Materials and Transportation translated to our words",
    "The announcement type is the event, not the headline",
    "Registered entity name filed against every row",
    "Price sensitive flag carried through as stated by the exchange",
  ],
  planning: [
    "Melbourne west and north, thirty kilometres",
    "Melbourne south east and Geelong, twenty five kilometres",
    "Western Sydney and the Hunter, thirty kilometres",
    "Brisbane out to Ipswich, thirty five kilometres",
    "Construct, extend, change of use, new warehouse or factory",
  ],
  trade: [
    "Seven RSS feeds, four share a platform so one parser covers them",
    "Company newsroom and media release pages",
    "Careers page scan, new suburb detection",
  ],
  news: NEWS_QUERIES.map((q) => `${q.label}: ${q.q}`),
};

/* ============================================================
   ADAPTER INTERFACE
   ------------------------------------------------------------
   Each source implements fetchRaw(). Today they return seeded
   items. To go live, replace the body and nothing else changes.

   ACCC and the trade feeds are the two to wire first. Both are
   free, both are unambiguously fine to use commercially.
   ============================================================ */
export interface RawItem {
  sourceId: SourceId;
  title: string;
  body: string;
  url: string;
  publishedAt: string;
  /**
   * Official ANZSIC industry codes, when the source publishes them. ACCC does
   * on every row. A code beats a keyword every time, because keywords read the
   * description and private equity descriptions say the word manufacturing in
   * deals that have nothing to do with manufacturing.
   */
  anzsic?: string[];
  /**
   * The named parties and status only, with the source's prose left out. This
   * is what the keyword checks read so they cannot be fooled by boilerplate.
   */
  facts?: string;
  /**
   * The company this item is about, as the source itself named it in its own
   * field. Not the title. A title is a headline written to be read; a company
   * is an entity that can be looked up on a register.
   *
   * Only a source that publishes structured parties can fill this in. ACCC does.
   * A trade feed does not, and leaving it empty is the signal to go and read the
   * name off the headline instead, which is a guess and is labelled as one.
   */
  company?: string;
  /**
   * Which side of a deal the company above is. Usually the target, because the
   * target is the one worth calling, but on a row where the target field holds
   * an asset rather than an entity the only company named is the acquirer.
   */
  companyRole?: "target" | "acquirer";
  /**
   * The other side. The acquirer where company is the target, and what is being
   * bought where company is the acquirer.
   */
  counterparty?: string;
}

/**
 * THE TRADE FEEDS, LIVE.
 *
 * Six of the seven return items to a plain fetch. All six need a browser user
 * agent: Manufacturers' Monthly answers 403 without one.
 *
 * PKN Packaging is absent on purpose. packagingnews.com.au/feed answers 404 and
 * has no working feed at any path, which is why the handover pack said to
 * subscribe to their newsletter by hand. Leaving a dead url in this list would
 * show as a failing source every morning for no reason.
 */
export const TRADE_FEEDS: string[] = [
  "https://www.manmonthly.com.au/feed/",
  "https://www.insidewaste.com.au/feed/",
  "https://wastemanagementreview.com.au/feed/",
  "https://www.mhdsupplychain.com.au/feed/",
  "https://www.fullyloaded.com.au/feed",
  "https://www.insideconstruction.com.au/feed/",
];

/**
 * LIVE WIRING NOTES, kept here so they are not lost.
 *
 * accc      Free email alert at accc.gov.au/about-us/news/subscribe-to-the-
 *           acquisition-register. Subscribe per ANZSIC subdivision. No scraping
 *           required. Parse the alert email, or poll the register page.
 *
 * trade     Standard RSS. Four of the seven run on the same platform so one
 *           parser covers them. PKN Packaging has no working feed, subscribe to
 *           their newsletter instead.
 *
 * asx       Wired, see asx.ts. The endpoint ignores pageSize and always returns
 *           twenty five rows, so depth comes from pages. Undocumented and with
 *           no SLA, so treat a failure as expected rather than exceptional.
 *
 * asic      Not wired, and not for want of trying. CloudFront answers
 *           /browsesearch-notices/ with an empty 202 and x-amzn-waf-action:
 *           challenge. No user agent, referer or cookie gets past it. The rest
 *           of the site answers normally, which is how we know it is that path
 *           specifically. Next step is a headless browser on a schedule, not a
 *           cleverer fetch.
 *
 * planning  Wired, see planning.ts. Needs a free key from
 *           planningalerts.org.au/api/howto in PLANNINGALERTS_API_KEY. Radius
 *           is capped at fifty kilometres and passed in metres.
 *
 * news      Wired, see gnews.ts. Links are Google redirects and are left as
 *           they are, because resolving four hundred of them would cost more
 *           than the whole rest of the run. The feed copyright text restricts
 *           it to personal, non commercial use. Open question for Andrew
 *           Maxwell, due 31 August 2026. Google Alerts RSS on a Mattingly
 *           account is the safer route if the answer is no.
 */
