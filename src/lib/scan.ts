import { SOURCES, TRADE_FEEDS, type RawItem } from "./sources";
import { fetchFeeds } from "./rss";
import { fetchAcccRegister } from "./accc";
import { fetchAsxAnnouncements } from "./asx";
import { fetchGoogleNews } from "./gnews";
import { fetchPlanningApplications } from "./planning";
import { resolveCompany, type CompanyName } from "./company-name";
import { findPublishedValue } from "./money";
import { collapseStories } from "./dedupe";
import { loadSizes, sizeFor } from "./size";
import { classify, nameIsInText, type ClassifyInput } from "./classify";
import {
  GEOGRAPHY_TERMS,
  SECTOR_TERMS,
  TRIGGER_TERMS,
  anzsicBand,
  anzsicSubdivision,
  knownOperator,
  knownOperatorName,
  notOurWorld,
  notOurWorldHard,
  placeLabel,
  triggerType,
} from "./taxonomy";
import type {
  Confidence,
  ReadingSummary,
  RejectBucket,
  RejectedItem,
  ScanRun,
  ScanSourceResult,
  Sector,
  Signal,
  SignalType,
  SourceId,
} from "./types";

/**
 * THE SCAN.
 *
 * Five of the six sources are wired. ACCC reads the acquisitions register, trade
 * reads six RSS feeds, ASX reads the exchange's own announcements endpoint,
 * news reads eight Google News queries, and planning reads PlanningAlerts across
 * six industrial rings. Nothing returns seeded data any more: a source that
 * cannot read says so, because a source that pretends to be live is worse than
 * one that admits it is not.
 *
 * Planning is wired but needs a free API key, which is a form and nothing else.
 * Until PLANNINGALERTS_API_KEY is set it reports that, rather than reporting a
 * quiet day at 255 councils.
 *
 * ASIC is the one real gap and it is not an oversight. publishednotices.asic.gov.au
 * sits behind an AWS WAF challenge and answers a server request with an empty
 * 202 and an x-amzn-waf-action header. No user agent or cookie gets past it, so
 * it needs a real browser: a headless browser job rather than a fetch, and that
 * is a different piece of work with a different deployment shape.
 */

/* ==========================================================================
   ADAPTERS
   ========================================================================== */

/** What a source returned, plus whether it was real. */
interface Pull {
  items: RawItem[];
  /** Items read before filtering. The number the console should show. */
  scanned: number;
  live: boolean;
  ok: boolean;
  note: string;
}

async function pullAccc(): Promise<Pull> {
  const res = await fetchAcccRegister();
  if (!res.ok) {
    /* A register that will not answer returns nothing. It used to fall back to
       seeded rows, which meant a broken scraper and a quiet Sunday produced the
       same screen, and only one of those needs somebody to look at it. */
    return { items: [], scanned: 0, live: false, ok: false, note: res.note };
  }
  return { items: res.items, scanned: res.scanned, live: true, ok: true, note: res.note };
}

async function pullTrade(): Promise<Pull> {
  const results = await fetchFeeds(TRADE_FEEDS, "trade");
  const items = results.flatMap((r) => r.items);
  const good = results.filter((r) => r.ok).length;

  if (!items.length) {
    return {
      items: [],
      scanned: 0,
      live: false,
      ok: false,
      note: `No feed answered, ${results.length} tried`,
    };
  }

  return {
    items,
    scanned: items.length,
    live: true,
    ok: good === results.length,
    note: `${items.length} read from ${good} of ${results.length} feeds`,
  };
}

async function pullAsx(): Promise<Pull> {
  const res = await fetchAsxAnnouncements();
  return {
    items: res.items,
    scanned: res.scanned,
    /* Live means the number on screen came from the exchange. A partial read is
       still live: eleven of twelve pages is a real count, not a guess. */
    live: res.items.length > 0,
    ok: res.ok,
    note: res.note,
  };
}

async function pullNews(): Promise<Pull> {
  const res = await fetchGoogleNews();
  return {
    items: res.items,
    scanned: res.scanned,
    live: res.items.length > 0,
    ok: res.ok,
    note: res.note,
  };
}

async function pullPlanning(): Promise<Pull> {
  const res = await fetchPlanningApplications();
  return {
    items: res.items,
    scanned: res.scanned,
    live: res.items.length > 0,
    ok: res.ok,
    note: res.note,
  };
}

/**
 * ASIC, the one source that cannot be read with a fetch.
 *
 * This used to be shared by four sources and it returned hand written rows and
 * counted them as read, which is how a screen reporting six working sources was
 * produced by two. It now covers one source and returns nothing, which is worth
 * far more, because a zero next to a stated reason is a piece of work somebody
 * can pick up.
 */
const pullAsic = (): Promise<Pull> =>
  Promise.resolve({
    items: [],
    scanned: 0,
    live: false,
    ok: true,
    note: "Behind an AWS WAF challenge, needs a headless browser",
  });

export const PULLS: Record<SourceId, () => Promise<Pull>> = {
  accc: pullAccc,
  trade: pullTrade,
  asic: pullAsic,
  planning: pullPlanning,
  asx: pullAsx,
  news: pullNews,
};

/* ==========================================================================
   THE FILTERS
   ========================================================================== */

/**
 * Every term this file tests against now lives in taxonomy.ts, because the same
 * lists have to render the What we look for page. Nothing is duplicated here.
 * If the page and the filter ever disagree, it will be because somebody added a
 * second list, so do not add one.
 */

/**
 * Three of the six sources are national registers that identify a company by
 * ACN rather than address. Requiring a suburb would throw away every genuine
 * notice, so for those the geography test is deferred to the ACN lookup that
 * happens after the filter.
 */
const GEOGRAPHY_FROM_TEXT: SourceId[] = ["planning", "trade", "news"];

export interface Verdict {
  keep: boolean;
  confidence: Confidence;
  /** Plain English, shown next to the item rather than hidden. */
  reason: string;
  /** Which bucket a rejection falls in. Only set when keep is false. */
  bucket?: RejectBucket;
  /** The term that proved something happened. Decides the kind of signal. */
  trigger?: string;
  /** The place that was named, properly cased. */
  place?: string;
  /** The narrower industry. An ANZSIC subdivision, or the keyword that matched. */
  subCategory?: string;
  subCategoryBasis?: "code" | "keyword";
}

export function assess(item: RawItem): Verdict {
  /* Keyword checks read the facts when the source gives us a clean set, and
     only fall back to the whole body when it does not. Reading the prose is
     what let a Japanese website through as a manufacturer. */
  const lean = `${item.title} ${item.facts ?? item.body}`.toLowerCase();
  const full = `${item.title} ${item.body}`.toLowerCase();

  /* An official code is a fact about the target. A keyword is a guess about
     the text, so it is only consulted when no code was published. */
  const coded = Boolean(item.anzsic?.length);
  const band = coded ? anzsicBand(item.anzsic!) : null;

  /* THE VETO, BEFORE THE KEYWORD.
     Only where there is no code, because a code is the Commonwealth's answer
     and no headline word gets to overrule it. Everywhere else the industry test
     is a word test, and a word test needs to be told which worlds an industrial
     word appears in when it means something else. */
  const wrongWorld = coded
    ? notOurWorldHard(`${item.title} ${item.body}`)
    : notOurWorld(`${item.title} ${item.body}`);
  if (wrongWorld) {
    return {
      keep: false,
      confidence: "unconfirmed",
      bucket: "industry",
      reason: `Reads as ${wrongWorld} rather than an industrial business`,
    };
  }

  const keyword = coded
    ? undefined
    : SECTOR_TERMS.find((t) => lean.includes(t.term));

  /*
   * THE OPERATOR BY NAME.
   *
   * Consulted only where neither a published code nor a sector word has
   * answered, so it can never override a register. Its whole job is the case
   * the word test cannot reach: a headline that names Cleanaway or Visy and
   * never says waste or packaging. See KNOWN_OPERATORS in taxonomy.ts for why
   * this exists and the rule for adding to it.
   */
  const named =
    coded || keyword ? null : knownOperator(`${item.title} ${item.body}`);

  const sector =
    band?.label ?? keyword?.label?.toLowerCase() ?? named?.toLowerCase() ?? null;

  if (!sector) {
    return {
      keep: false,
      confidence: "unconfirmed",
      bucket: "industry",
      reason: coded
        ? `Outside our industries, ANZSIC ${item.anzsic!.slice(0, 3).join(", ")}`
        : "Nothing in it names an industry we sell into",
    };
  }

  /* THE SUB CATEGORY.
     A coded item gets the official subdivision name, which is a fact published
     by the register. An uncoded one gets the keyword that matched, which is our
     reading of their prose. Both are shown, and which is which is shown too. */
  const subCategory = band
    ? (anzsicSubdivision(item.anzsic!) ?? band.label)
    : (keyword?.label ?? named ?? undefined);
  const subCategoryBasis: "code" | "keyword" = band ? "code" : "keyword";

  const trigger = TRIGGER_TERMS.find(
    (t) => lean.includes(t) || full.includes(t),
  );
  /* Locality can appear anywhere in a register entry, including deep in the
     description, so this one check is allowed the full text. */
  /*
   * A NAMED AUSTRALIAN OPERATOR IS ITSELF A PLACE.
   *
   * "Australia's Cleanaway agrees to $6.5 billion EQT takeover" names no city,
   * so the place test threw it out even after the industry test had been taught
   * that Cleanaway is waste. Requiring a suburb from a story about a national
   * company is asking the wrong question. If the operator is on the known list
   * it is an Australian business, and that is what the test is for.
   */
  const place =
    GEOGRAPHY_TERMS.find((t) => full.includes(t)) ??
    (named ? "australia" : undefined);
  const placeNeeded = GEOGRAPHY_FROM_TEXT.includes(item.sourceId);

  if (placeNeeded && !place) {
    return {
      keep: false,
      confidence: "unconfirmed",
      bucket: "place",
      /* The message followed the filter, so when geography was three states
         it said so. It is Australia wide now and the reason has to match, or
         the next person reading a cut list is told a rule that no longer
         exists. */
      reason: `${subCategory ?? "Right industry"}, but no Australian locality named anywhere in it`,
    };
  }

  if (!trigger) {
    /* Right industry, right place, but nothing happened. Held rather than kept,
       so it can fill a quiet morning without ever outranking a real event. */
    return {
      keep: true,
      confidence: "unconfirmed",
      reason: `${sector}, no event named`,
      place: place ? placeLabel(place) : undefined,
      subCategory,
      subCategoryBasis,
    };
  }

  if (!place) {
    /* A real event in the right industry with no Australian locality stated.
       Usually an offshore deal with an incidental local subsidiary, so it is
       held rather than dropped, and an ACN lookup will settle it later. */
    return {
      keep: true,
      confidence: "unconfirmed",
      reason: `${sector}, ${trigger}, no Australian locality stated`,
      trigger,
      subCategory,
      subCategoryBasis,
    };
  }

  /* THE PRESS DOES NOT GET TO SAY CONFIRMED ON A GROWTH WORD ALONE.
     Google News is a headline and nothing else. There is no filed company, no
     code and no structured event, so all three tests are read off one line of
     English written by a subeditor. That is enough for a deal or a collapse,
     because a headline saying a company was bought is rarely wrong about it.
     It is not enough for expansion, which is the group the press uses for
     property, infrastructure and anything with a ribbon on it. Those are held
     rather than dropped, so a quiet morning can still surface them. */
  const softSource = item.sourceId === "news";
  if (softSource && triggerType(trigger) === "GROWTH") {
    return {
      keep: true,
      confidence: "unconfirmed",
      reason: `${sector}, ${placeLabel(place)}, ${trigger}, from a headline only`,
      trigger,
      place: placeLabel(place),
      subCategory,
      subCategoryBasis,
    };
  }

  return {
    keep: true,
    confidence: "confirmed",
    reason: `${sector}, ${placeLabel(place)}, ${trigger}`,
    trigger,
    place: placeLabel(place),
    subCategory,
    subCategoryBasis,
  };
}

/**
 * WHAT A QUIET MORNING SHOWS.
 *
 * Confirmed items always come first and are never capped. Unconfirmed ones are
 * only used to bring a thin day up to a floor, so a busy Tuesday never carries
 * padding and a dead Sunday is never an empty page.
 */
const QUIET_DAY_FLOOR = 6;

/**
 * The oldest an item may be and still reach a person. Declared in format.ts so
 * the browser can apply the same number to what it is already holding. See the
 * long note at the test itself in runScan for why it is sixty rather than seven.
 */
export { MAX_AGE_DAYS } from "./format";
import { FILTER_VERSION, MAX_AGE_DAYS } from "./format";

/* ==========================================================================
   TURNING A RAW ITEM INTO A SIGNAL
   Only what the source actually said. Nothing inferred, nothing invented.
   ========================================================================== */

/**
 * Which of the four kinds of event this is.
 *
 * The term that passed the trigger check decides, not the whole document. An
 * ACCC description of a coal acquisition runs to several paragraphs and will
 * contain restructure or wind up somewhere in the lawyer's boilerplate, which
 * printed a plain acquisition as a distress signal. The word that earned the
 * item its place is the word that names it, and the full text is only read when
 * nothing matched, which happens on the unconfirmed tier.
 */
function signalType(trigger: string | undefined, fallback: string): SignalType {
  if (trigger) {
    const type = triggerType(trigger);
    if (type) return type;
  }
  /* Nothing matched, which only happens on the unconfirmed tier. Read the whole
     document and take the first term that appears anywhere in it. */
  const text = fallback.toLowerCase();
  const hit = TRIGGER_TERMS.find((t) => text.includes(t));
  return (hit && triggerType(hit)) || "GROWTH";
}

const BAND_TO_SECTOR: Record<string, Sector> = {
  manufacturing: "Manufacturing",
  "waste and recycling": "Waste and recycling",
  construction: "Building supplies",
  "industrial and building wholesale": "Building supplies",
  "transport, logistics and warehousing": "Logistics",
};

function sectorOf(reason: string): Sector {
  for (const [band, sector] of Object.entries(BAND_TO_SECTOR)) {
    if (reason.startsWith(band)) return sector;
  }
  if (/packag/.test(reason)) return "Packaging";
  if (/waste|recycl/.test(reason)) return "Waste and recycling";
  if (/logistic|freight|transport|warehous/.test(reason)) return "Logistics";
  if (/building|steel|timber/.test(reason)) return "Building supplies";
  return "Manufacturing";
}

/**
 * THE COMPANY, NOT THE HEADLINE.
 *
 * In order of how much anybody should trust it.
 *
 * A name the source published in its own field wins outright. ACCC names both
 * parties on every row of the acquisitions register, and the target is the one
 * worth calling because they are the one about to be absorbed.
 *
 * Where ACCC's own field came back empty, the title still carries both parties
 * as "Acquirer, Target", so the second half is worth a try before giving up.
 *
 * Everywhere else there is no field and the name has to be read off a headline,
 * which is a guess. It is labelled a guess all the way through to the detail
 * page, and where the headline names nobody the finding says so rather than
 * putting a sentence in the company column.
 */
function companyOf(item: RawItem): CompanyName {
  if (item.company) {
    /* The exchange files one listed entity per announcement. The acquisitions
       register files a list of parties in one field. Same string shape, opposite
       handling, and only this function knows which source it is looking at. */
    return resolveCompany(item.company, item.title, item.sourceId === "asx");
  }

  if (item.sourceId === "accc") {
    const parts = item.title.split(/,\s+/);
    if (parts.length > 1) {
      return resolveCompany(parts.slice(1).join(", ").trim(), item.title);
    }
  }

  return resolveCompany(undefined, item.title);
}

/** The first Victorian, NSW or Queensland place named, or an honest admission. */
function locationOf(text: string): string {
  const hit = GEOGRAPHY_TERMS.find((t) => text.toLowerCase().includes(t));
  return hit ? placeLabel(hit) : "Location not stated";
}

function toSignal(
  item: RawItem,
  id: string,
  verdict: Verdict,
  foundAt: string,
): Signal {
  const full = `${item.title} ${item.body}`;
  const evidence = (item.facts ?? item.body).slice(0, 400).trim();
  let named = companyOf(item);
  const money = findPublishedValue(item.title, item.facts, item.body);

  /*
   * A name we already know beats a name read off a headline.
   *
   * "Australia's Cleanaway agrees to" produced the company "Australia
   * Cleanaway", because the reader takes the capitalised run and the headline
   * opened on the country. Where the text names an operator we hold on the
   * known list, that name is used instead and is a fact rather than a reading.
   */
  const operator = knownOperatorName(`${item.title} ${item.body}`);
  if (operator && named.name.toLowerCase() !== operator.toLowerCase()) {
    const readIsPoor =
      named.basis !== "register" ||
      named.name.toLowerCase().includes(operator.toLowerCase());
    if (readIsPoor) {
      named = {
        name: operator,
        basis: named.basis,
        note: `Matched against the known operator list rather than read off the headline, which gave "${named.name}"`,
      };
    }
  }

  return {
    id,
    filterVersion: FILTER_VERSION,
    value: money?.amount,
    valueDisplay: money?.display,
    valueQuote: money?.quote,
    company: named.name,
    companyBasis: named.basis,
    dealRole: item.companyRole,
    counterparty: item.counterparty || undefined,
    sector: sectorOf(verdict.reason),
    location: verdict.place ?? locationOf(full),
    type: signalType(verdict.trigger, full),
    source: item.sourceId,
    summary: item.title,
    headline: item.title,
    evidence,
    originalUrl: item.url,
    publishedAt: item.publishedAt,
    foundAt,
    confidence: verdict.confidence,
    reason: verdict.reason,
    subCategory: verdict.subCategory,
    subCategoryBasis: verdict.subCategoryBasis,
    anzsic: item.anzsic,
    standing: "unseen",
  };
}

/* ==========================================================================
   THE RUN
   ========================================================================== */

/**
 * How many rejected items are kept for the interface, per bucket.
 *
 * Per bucket rather than in total, and that is not a detail. A flat cap fills
 * on a first come basis, and ACCC runs first, so a flat sixty was sixty items
 * from the industry cut and none from the other two. The page would then have
 * offered a tab reading "Held back 32" that opened onto an empty list, which is
 * worse than not offering it.
 */
const REJECT_SAMPLE_PER_BUCKET = 20;

/* ==========================================================================
   THE FOURTH TEST
   ========================================================================== */

/** A signal and the item it came from, held together until the reading is done. */
interface Kept {
  signal: Signal;
  item: RawItem;
}

/**
 * READS WHAT THE KEYWORDS KEPT.
 *
 * Three things can happen to an item here and only three.
 *
 * It can be thrown out, when the article turns out not to describe an event at a
 * company we sell to. That is the whole point and it is where the value is: a
 * market wrap that says the word acquisition eleven times passes every keyword
 * test ever written and fails this one in a sentence.
 *
 * It can be softened, when the event is real enough to mention but has not
 * actually happened. A company saying it is considering closing a plant is worth
 * knowing and is not worth ringing them about, and confirmed is the word this
 * product uses for the second kind.
 *
 * It can be firmed up, when the keywords held it as unconfirmed because no
 * trigger word appeared, and reading it shows an event plainly described in
 * words nobody thought to add to a list. This is the only direction in which
 * this test may ever add anything, and even then only to something already kept.
 *
 * Anything with no answer is left exactly as the keywords found it. A model that
 * did not reply is not a model that said no.
 */
async function readAll(
  kept: Kept[],
  recordReject: (r: RejectedItem) => void,
): Promise<{ survivors: Signal[]; summary: ReadingSummary }> {
  const inputs: ClassifyInput[] = kept.map((k) => ({
    id: k.signal.id,
    title: k.item.title,
    body: k.item.facts ?? k.item.body,
    keywordReason: k.signal.reason ?? "",
    company: k.signal.company,
    companyBasis: k.signal.companyBasis,
  }));

  const result = await classify(inputs);

  const survivors: Signal[] = [];
  let dropped = 0;
  let softened = 0;

  for (const { signal, item } of kept) {
    const j = result.judgements.get(signal.id);

    if (!j) {
      survivors.push(signal);
      continue;
    }

    if (!j.keep) {
      dropped++;
      recordReject({
        source: signal.source,
        title: signal.headline,
        url: signal.originalUrl,
        reason:
          j.reason ||
          "Passed the word tests, and reading it showed no event at a company we sell to",
        bucket: "reading",
      });
      continue;
    }

    const keywordReason = signal.reason;
    const next: Signal = { ...signal };

    if (j.reason) {
      next.reason = j.reason;
      next.reasonBasis = "reading";
      next.keywordReason = keywordReason;
    }

    if (j.real && next.confidence !== "confirmed") {
      next.confidence = "confirmed";
    } else if (!j.real && next.confidence === "confirmed") {
      softened++;
      next.confidence = "unconfirmed";
    }

    /* The event the article describes beats the word that got it through the
       door, for the same reason an ANZSIC code beats a keyword: one of them read
       the thing and the other matched against it. */
    if (j.type) next.type = j.type;

    /**
     * THE ONE PLACE A NAME MAY BE CORRECTED, AND ONLY UNDER GUARD.
     *
     * Three conditions, all required. The name must appear literally in the
     * text we sent, checked character for character, so the model cannot
     * introduce a company that is not in the article. The existing name must
     * not have been filed by a register, because a regulator's own field beats
     * anything read from prose. And the result is labelled as read rather than
     * filed, because that is what it is.
     *
     * This used to apply only where we had no name at all, which left the worst
     * cases untouched: an item whose company column read "Keeping" or "Rising
     * Rents" already had a name, so the model's correct answer was discarded. A
     * bad name is not better than no name, and it was blocking the fix.
     */
    const readable =
      j.company && nameIsInText(j.company, `${item.title} ${item.body}`);
    const ourNameIsAGuess =
      next.companyBasis === "none" || next.companyBasis === "headline";

    if (readable && ourNameIsAGuess && j.company !== next.company) {
      next.company = j.company!;
      next.companyBasis = "headline";
      next.companyNote =
        "Read from the article body by the reading test, replacing a name taken off the headline.";
    }

    survivors.push(next);
  }

  return {
    survivors,
    summary: {
      ran: result.ran,
      sent: result.sent,
      answered: result.answered,
      dropped,
      softened,
      note: result.ran
        ? `${result.note}, threw out ${dropped} and softened ${softened}`
        : result.note,
    },
  };
}

export async function runScan(): Promise<ScanRun> {
  const startedAt = new Date().toISOString();
  const results: ScanSourceResult[] = [];

  /* Held together rather than split into confirmed and unconfirmed here, because
     the reading test runs after every source is in and can move an item from one
     pile to the other. Splitting first would mean sorting it out twice. */
  const kept: Kept[] = [];
  const taken = new Set<string>();

  /* WHAT WE THREW AWAY.
     Recorded during the run rather than reconstructed after it, because the
     reason lives in the verdict and nowhere else. A hundred and fifteen items
     read and ten shown is a claim the tool should be able to substantiate on
     screen, not one people have to take on trust. */
  const rejectCounts: Record<RejectBucket, number> = {
    stale: 0,
    industry: 0,
    place: 0,
    held: 0,
    reading: 0,
  };
  const rejectSample: RejectedItem[] = [];

  const recordReject = (r: RejectedItem) => {
    rejectCounts[r.bucket]++;
    const held = rejectSample.filter((x) => x.bucket === r.bucket).length;
    if (held < REJECT_SAMPLE_PER_BUCKET) rejectSample.push(r);
  };

  /* ALL FIVE AT ONCE.
     One after another, this took the sum of the slowest page of every source
     and ran past the request timeout the moment the fifth was wired. The sources
     do not depend on each other, so they are read together and only the results
     are walked in order, which keeps the output identical run to run. */
  const pulls = await Promise.all(
    SOURCES.map(async (meta) => {
      const began = Date.now();
      try {
        const pull = await PULLS[meta.id]();
        return { meta, pull, ms: Date.now() - began, threw: false };
      } catch {
        /* One source falling over must not take the morning down with it. The
           failure shows as zero read on the Sources page, not buried in a log. */
        return { meta, pull: null, ms: Date.now() - began, threw: true };
      }
    }),
  );

  for (const { meta, pull, ms } of pulls) {
    if (!pull) {
      results.push({
        id: meta.id,
        scanned: 0,
        matched: 0,
        ms,
        live: false,
        ok: false,
        note: "Threw during read",
      });
      continue;
    }

    for (const item of pull.items) {
      /**
       * THE AGE CEILING.
       *
       * This test runs before every other one because nothing below it can
       * rescue a stale item. A live scan on 8 October was returning a Google
       * News result published in 2021, sitting in the feed next to this
       * morning's register filings. One click on that row and the tool has
       * lost a partner's trust permanently, and no amount of correct
       * classification underneath buys it back.
       *
       * Sixty days, not seven. The registers are the reason. ACCC publishes a
       * notifiable acquisition within a business day but the review runs for
       * weeks, ASX corrects and reissues, and a planning application sits on
       * public exhibition for a month. Seven days would throw away real work
       * in progress. Sixty keeps every genuine register item and kills every
       * one of the stale news results, which were 252, 359, 525, 730, 1114 and
       * 1960 days old.
       *
       * Items with no usable date are dropped as well. An item that cannot say
       * when it happened cannot be put in front of somebody as news.
       */
      const published = Date.parse(item.publishedAt);
      const ageDays = Number.isFinite(published)
        ? Math.floor((Date.now() - published) / 86_400_000)
        : null;

      if (ageDays === null || ageDays > MAX_AGE_DAYS) {
        recordReject({
          source: meta.id,
          title: item.title,
          url: item.url,
          reason:
            ageDays === null
              ? "No publication date, so there is no way to say this is news"
              : `Published ${ageDays} days ago, past the ${MAX_AGE_DAYS} day ceiling`,
          bucket: "stale",
        });
        continue;
      }

      const verdict = assess(item);

      if (!verdict.keep) {
        recordReject({
          source: meta.id,
          title: item.title,
          url: item.url,
          reason: verdict.reason,
          bucket: verdict.bucket ?? "industry",
        });
        continue;
      }

      /* Several register notices share one url, so the id is built from the
         title too or two real acquisitions collapse into one. */
      const id = `${meta.id}-${hash(`${item.url}|${item.title}`)}`;
      if (taken.has(id)) continue;
      taken.add(id);

      kept.push({ signal: toSignal(item, id, verdict, startedAt), item });
    }

    results.push({
      id: meta.id,
      scanned: pull.scanned,
      /* Filled in after the reading test, because a source's matched count has
         to be what actually reached the feed. Reporting the keyword count here
         and a shorter list on screen is the kind of small lie that costs you the
         room when somebody notices. */
      matched: 0,
      ms,
      live: pull.live,
      ok: pull.ok,
      note: pull.note,
    });
  }

  /* ------------------------------------------------------- the fourth test */
  const { survivors, summary: reading } = await readAll(kept, recordReject);

  const matchedBySource = new Map<SourceId, number>();
  for (const s of survivors) {
    matchedBySource.set(s.source, (matchedBySource.get(s.source) ?? 0) + 1);
  }
  for (const r of results) r.matched = matchedBySource.get(r.id) ?? 0;

  const confirmed = survivors.filter((s) => s.confidence === "confirmed");
  const unconfirmed = survivors.filter((s) => s.confidence !== "confirmed");

  /* Newest first, so a quiet day fills with the most recent near misses rather
     than whatever happened to sit at the top of a register page. */
  unconfirmed.sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  );
  confirmed.sort(
    (a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt),
  );

  /*
   * UNCONFIRMED ITEMS ARE SHOWN NOW, NOT HELD.
   *
   * This was the worst rule in the file and it took a stress test to see it.
   * Confirmed meant an event was named in text we could read in full.
   * Unconfirmed mostly meant Google News gave us a headline and no body, which
   * is a statement about the feed rather than about the company. Unconfirmed
   * items were then only used to pad a quiet morning up to six rows, so on any
   * busy day every one of them was silently held back.
   *
   * What that cost, in one week of real reading: Visy putting thirty million
   * into cardboard box manufacturing in Western Sydney, Allied Pinnacle putting
   * ten million into Sydney manufacturing capacity, Ocius expanding a Sydney
   * plant, and BioNTech opening a manufacturing facility in Victoria. Four
   * genuine events, all in our industries, all passed the filter, none of them
   * shown. Any one of those in front of a partner is the tool failing at the
   * only job it has.
   *
   * They are shown now, capped so a quiet register cannot flood the page, and
   * the interface marks them as headline only so nobody mistakes one for a
   * filing we read in full.
   */
  const UNCONFIRMED_CAP = 14;
  const filler = unconfirmed.slice(0, UNCONFIRMED_CAP);

  /* One deal, one row. See dedupe.ts: the old url and headline key only ever
     caught verbatim reprints, so the Cleanaway takeover arrived three times. */
  const collapsed = collapseStories([...confirmed, ...filler]);
  const signals = collapsed.signals;

  /*
   * THE SIZE READ.
   *
   * Last, and only against what survived, because it is a label rather than a
   * filter and there is no point looking up four thousand entity names for
   * eight hundred items we already threw away. If the ATO file cannot be
   * reached, every row reads Not published and the scan carries on.
   */
  try {
    const sizes = await loadSizes();
    for (const s of signals) s.size = sizeFor(sizes, s.company);
  } catch {
    /* Deliberately silent. A size label is not worth failing a morning over. */
  }

  /* An unconfirmed item that the floor did not reach was read, passed the
     industry test and still did not get shown. That is a third kind of cut and
     it belongs in the same list as the other two. */
  for (const s of unconfirmed.slice(UNCONFIRMED_CAP)) {
    recordReject({
      source: s.source,
      title: s.headline,
      url: s.originalUrl,
      reason: `${s.reason}, and the day was busy enough without it`,
      bucket: "held",
    });
  }

  return {
    id: `run-${Date.parse(startedAt)}`,
    startedAt,
    finishedAt: new Date().toISOString(),
    results,
    signals,
    newSignalIds: signals.map((s) => s.id),
    confirmedCount: confirmed.length,
    unconfirmedCount: filler.length,
    rejected: { counts: rejectCounts, sample: rejectSample },
    reading,
  };
}

/** Small stable id from a url so the same item is never counted twice. */
function hash(input: string): string {
  let h = 0;
  for (let i = 0; i < input.length; i++) {
    h = (h << 5) - h + input.charCodeAt(i);
    h |= 0;
  }
  return Math.abs(h).toString(36);
}
