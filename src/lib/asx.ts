import type { RawItem } from "./sources";

/**
 * ASX MARKET ANNOUNCEMENTS, LIVE.
 *
 * Every announcement the exchange published today, newest first, with the
 * listed entity's registered name attached to each one. That last part is why
 * this source is worth having: like ACCC, and unlike a news feed, the company
 * arrives as a filed name rather than as something we read off a headline.
 *
 * The endpoint is markitdigital's, the one the ASX website itself calls. It is
 * undocumented and carries no SLA, so this file assumes it can disappear and
 * says so plainly when it does rather than failing the whole morning.
 *
 * A caveat worth knowing before anybody reads the output. These are listed
 * companies, and Mattingly sells to mid market private ones. An ASX finding is
 * rarely the client. It is the acquirer, the parent, or the listed neighbour
 * whose announcement names a private target in the headline, and that target is
 * the call.
 */

const ENDPOINT =
  "https://asx.api.markitdigital.com/asx-research/1.0/markets/announcements";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const TIMEOUT_MS = 12_000;

/**
 * The endpoint ignores pageSize and hands back twenty five rows whatever you
 * ask for, so depth has to come from pages. Twelve is three hundred rows, which
 * covers a normal trading morning and most of a busy one.
 */
const PAGES = 12;
const PER_PAGE = 25;

export interface AsxResult {
  ok: boolean;
  items: RawItem[];
  scanned: number;
  note: string;
}

/* ==========================================================================
   GICS, TRANSLATED
   ========================================================================== */

/**
 * ASX classifies by GICS. Everything else in this product thinks in ANZSIC and
 * in plain English words, and the industry filter reads words.
 *
 * So each GICS group we actually sell into is translated into the words our own
 * taxonomy already knows. This is translation, not invention: nothing is added
 * that the exchange did not already say about the company.
 *
 * A GICS group that is not in this map contributes no industry words, which
 * means the item fails the industry test and is rejected with a reason. That is
 * the intended behaviour for banks, biotech, REITs and miners.
 */
const GICS_WORDS: Record<string, string> = {
  "capital goods": "manufacturing industrial engineering building construction",
  /* "metal" removed. GICS Materials covers a packaging converter in Dandenong
     and a lithium explorer in the Pilbara, and the word metal was pulling the
     whole second half in. A real metal fabricator reaches us through Capital
     Goods or Building Products instead. */
  materials: "manufacturing materials chemical packaging paper",
  "containers & packaging": "packaging manufacturing",
  "commercial services & supplies": "waste recycling industrial services",
  transportation: "transport logistics freight warehousing",
  "food, beverage & tobacco": "food manufacturing",
  "consumer durables & apparel": "manufacturing",
  "household & personal products": "manufacturing",
  "automobiles & components": "manufacturing",
  energy: "industrial",
  utilities: "waste water industrial",
};

/**
 * The narrower GICS industry, used the same way. Kept separate from the group
 * above because the group is coarse: Materials covers both a packaging converter
 * in Dandenong and a lithium explorer in the Pilbara, and only one of those is
 * ours.
 */
const GICS_INDUSTRY_WORDS: Record<string, string> = {
  "containers & packaging": "packaging",
  "paper & forest products": "paper pulp timber",
  chemicals: "chemical manufacturing",
  "construction materials": "building construction materials",
  /*
   * "metals & mining" is deliberately absent.
   *
   * It mapped to "metal", which put every explorer on the exchange into the
   * manufacturing band. On 15 November that was American Tungsten & Antimony,
   * Aureka, IGO and Reedy Lagoon in one morning, all classified as industrial
   * manufacturers off a single word.
   *
   * Digging ore out of the ground is not making anything, and an explorer with
   * no revenue is not a mid market operator. A business that genuinely smelts
   * or fabricates metal is classified by the exchange under Capital Goods or
   * Building Products and still reaches us through those.
   */
  "building products": "building manufacturing",
  machinery: "manufacturing engineering industrial",
  "trading companies & distributors": "distribution industrial",
  "commercial services & supplies": "waste recycling",
  "road & rail": "transport logistics freight",
  "air freight & logistics": "freight logistics",
  marine: "freight logistics transport",
  "transportation infrastructure": "transport logistics",
  "food products": "food manufacturing",
  "electrical equipment": "manufacturing engineering",
  "construction & engineering": "construction engineering building",
};

/* ==========================================================================
   WHICH ANNOUNCEMENTS ARE EVENTS
   ========================================================================== */

/**
 * NINE IN TEN ASX ANNOUNCEMENTS ARE NOT AN EVENT.
 *
 * They are dividend rates, appendices, quarterly reports, presentations and
 * notices of a director buying two thousand of their own shares. Reading three
 * hundred rows and passing all of them to the industry filter produced a hundred
 * and thirty one findings on the first run, most of them a bank declaring a
 * distribution, which the sector filter cheerfully read as distribution.
 *
 * So the cut happens here, at the source, against the exchange's own type field
 * rather than against the headline. The type is chosen from a fixed list by the
 * company lodging it, which makes it the most reliable thing on the row. The
 * headline is written by their investor relations team and is not.
 */
const EVENT_TYPE =
  /(acquisi|acquire|asset disposal|divest|takeover|merger|scheme of arrangement|bidder|target's statement|administrat|receiver|liquidat|insolven|winding up|deed of company arrangement|trading halt|suspension|reinstatement|appointment|resignation|retirement|cessation|profit|guidance|downgrade|upgrade|restructur|closure|joint venture|sale of)/i;

/**
 * Types that contain an event word and are not an event.
 *
 * A Change of Director's Interest Notice says "Director" and means a director
 * bought shares. A Dividend Reinvestment Plan says "Plan". Both would sail
 * through the test above, and both are filed several dozen times a day.
 */
const NOT_AN_EVENT =
  /(interest notice|dividend|buy.?back|reinvestment|appendix 2a|appendix 3[a-z]|annual report|periodic report|net tangible|top 20|presentation|disclosure document|notice of (annual|general) meeting|proxy|substantial holding|becoming a substantial|ceasing to be a substantial|change in substantial)/i;

/** Plain event words the trigger filter already knows, keyed by what ASX calls it. */
const TYPE_WORDS: Array<[RegExp, string]> = [
  [/acquisi|acquire|sale of|asset disposal|divest|takeover|merger|bidder|scheme of arrangement/i, "acquisition"],
  [/administrat|receiver|liquidat|insolven|winding up|deed of company arrangement/i, "administration"],
  [/appointment|resignation|retirement|cessation/i, "appointed"],
  [/trading halt|suspension/i, "trading halt"],
  [/profit|guidance|downgrade/i, "profit guidance"],
  [/joint venture/i, "joint venture"],
];

function eventTypes(types: string[]): string[] {
  return types.filter((t) => EVENT_TYPE.test(t) && !NOT_AN_EVENT.test(t));
}

/* ==========================================================================
   THE SHAPE THE ENDPOINT RETURNS
   ========================================================================== */

interface AsxCompanyInfo {
  symbol?: string;
  displayName?: string;
  sector?: string;
  industryGroup?: string;
  industry?: string;
  subIndustry?: string;
}

interface AsxAnnouncement {
  headline?: string;
  date?: string;
  symbol?: string;
  documentKey?: string;
  isPriceSensitive?: boolean;
  announcementTypes?: string[];
  companyInfo?: AsxCompanyInfo[];
}

export async function fetchAsxAnnouncements(): Promise<AsxResult> {
  const pages: AsxAnnouncement[][] = [];
  let failures = 0;

  for (let p = 0; p < PAGES; p++) {
    const rows = await getPage(p);
    if (rows === null) {
      failures++;
      continue;
    }
    pages.push(rows);
  }

  if (!pages.length) {
    return {
      ok: false,
      items: [],
      scanned: 0,
      note: "The announcements endpoint did not answer",
    };
  }

  const seen = new Set<string>();
  const items: RawItem[] = [];

  for (const rows of pages) {
    for (const row of rows) {
      /* One announcement can be lodged against several tickers, and a page
         boundary can hand back the same row twice. The document key is unique
         per lodgement, so it is the key rather than the headline. */
      const key = row.documentKey ?? `${row.symbol}|${row.headline}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const item = toRawItem(row);
      if (item) items.push(item);
    }
  }

  return {
    ok: failures === 0,
    items,
    scanned: items.length,
    note: failures
      ? `${items.length} read, ${failures} of ${PAGES} pages failed`
      : `${items.length} read from ${pages.length} pages`,
  };
}

async function getPage(page: number): Promise<AsxAnnouncement[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${ENDPOINT}?pageSize=${PER_PAGE}&page=${page}`, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    const items = (json as { data?: { items?: AsxAnnouncement[] } })?.data
      ?.items;
    return Array.isArray(items) ? items : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ==========================================================================
   ONE ANNOUNCEMENT, TURNED INTO SOMETHING THE FILTER CAN READ
   ========================================================================== */

function toRawItem(row: AsxAnnouncement): RawItem | null {
  const headline = (row.headline ?? "").replace(/\s+/g, " ").trim();
  if (!headline) return null;

  const info = row.companyInfo?.[0];
  const company = (info?.displayName ?? "").replace(/\s+/g, " ").trim();
  const symbol = (row.symbol ?? info?.symbol ?? "").trim();

  /* THE CUT.
     Only announcements whose own type says an event happened get past here.
     Everything else is a dividend rate, an appendix or a presentation, and it
     never reaches the industry filter at all. */
  const types = eventTypes((row.announcementTypes ?? []).filter(Boolean));
  if (!types.length) return null;

  /* The exchange's vocabulary, translated into the words the trigger filter
     already knows. ASX writes "Appointment of Director" where we look for
     "appointed", so without this the row would be dropped a step later for
     having no trigger. */
  const triggerWords = TYPE_WORDS.filter(([re]) => types.some((t) => re.test(t)))
    .map(([, word]) => word)
    .join(" ");

  /**
   * CLASSIFICATIONS WE DO NOT SELL INTO, DROPPED HERE.
   *
   * Removing "metals & mining" from the translation table was not enough. The
   * facts line carries the exchange's own words, "Industry Metals & Mining",
   * into the body, and the keyword test downstream reads the word metal out of
   * it and files an explorer as a manufacturer. On 15 November that was
   * American Tungsten & Antimony, Aureka, IGO, Reedy Lagoon, Australian
   * Vanadium and Austral Resources in a single morning.
   *
   * The exchange has already told us what these companies do. Arguing with it
   * further down the pipeline using keywords is the wrong shape. The row is
   * dropped here, where the classification is a fact rather than a guess.
   */
  const EXCLUDED_GICS = new Set([
    "metals & mining",
    "oil, gas & consumable fuels",
    "energy equipment & services",
    "banks",
    "insurance",
    "capital markets",
    "biotechnology",
    "pharmaceuticals",
    "health care providers & services",
    "hotels, restaurants & leisure",
    "entertainment",
    "interactive media & services",
    "equity real estate investment trusts (reits)",
    "real estate management & development",
  ]);
  if (EXCLUDED_GICS.has((info?.industry ?? "").toLowerCase())) return null;

  /* THE INDUSTRY WORDS.
     Both levels of the GICS classification are translated and both are kept,
     because the group alone is too coarse and the industry alone is missing on
     a minority of rows. */
  const industryWords = [
    GICS_WORDS[(info?.industryGroup ?? "").toLowerCase()] ?? "",
    GICS_INDUSTRY_WORDS[(info?.industry ?? "").toLowerCase()] ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  /* THE FACTS.
     What the exchange itself stated, and nothing else. The announcement types
     are the event: Asset Acquisition, Company Administration, Trading Halt.
     They are far more reliable than the headline, which listed companies write
     to be as calm as the law allows. */
  const facts = [
    company ? `Company ${company}` : "",
    symbol ? `ASX ${symbol}` : "",
    types.length ? `Announcement ${types.join(", ")}` : "",
    row.isPriceSensitive ? "Marked price sensitive by the exchange" : "",
    info?.industryGroup ? `GICS ${info.industryGroup}` : "",
    info?.industry ? `Industry ${info.industry}` : "",
  ]
    .filter(Boolean)
    .join(". ");

  return {
    sourceId: "asx",
    title: headline,
    /* The translated industry and event words ride in the body, where the
       filters read them. They are ours, not the exchange's, which is why they
       are not in the facts line that the detail page quotes as evidence. */
    body: `${facts}. ${industryWords} ${triggerWords}`,
    /* There is no public permalink for a single announcement that can be built
       from what this endpoint returns, so the link goes to the company's own
       announcements page, where the item is at the top on the day we found it. */
    url: symbol
      ? `https://www.asx.com.au/markets/company/${encodeURIComponent(symbol)}`
      : "https://www.asx.com.au/markets/trade-our-cash-market/announcements",
    publishedAt: row.date ? new Date(row.date).toISOString() : new Date().toISOString(),
    facts,
    /* The exchange filed this name against the announcement. It is a registered
       entity, not a reading of a headline, and it is labelled as such. */
    company,
  };
}
