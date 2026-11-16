import type { CompanyBasis } from "./company-name";

export type { CompanyBasis };

export type SignalType = "DEAL" | "PEOPLE" | "GROWTH" | "PRESSURE";

export type SourceId =
  | "accc"
  | "asic"
  | "asx"
  | "planning"
  | "trade"
  | "news";

export type Sector =
  | "Manufacturing"
  | "Packaging"
  | "Waste and recycling"
  | "Logistics"
  | "Building supplies";

/**
 * WHAT A PERSON DECIDED ABOUT A FINDING.
 *
 * Four values and no more. The previous set had five, including claimed and
 * digest, which described an internal workflow nobody had agreed to yet. These
 * four describe the only decision that actually gets made when you look at a
 * company: worth calling, maybe, no, or not looked at.
 *
 * Ignored is the one with a clock on it. A company ignored today comes back in
 * seven days, because the reason it was ignored was almost always that nothing
 * had happened there yet, and in a week something might have.
 */
export type Standing = "unseen" | "favourite" | "could" | "ignored";

export type Freshness = "Fresh" | "Aging" | "Cold";

/**
 * WHERE A COMPANY SITS AGAINST FILTER ONE, REVENUE $50M TO $500M.
 *
 * Unknown is the honest common case rather than a failure. The only free
 * official figure is the ATO transparency file, which starts at $100m of total
 * income, so everything under that is simply not published anywhere.
 */
export type SizeBand = "in band" | "too big" | "too small" | "unknown";

export interface SizeRead {
  band: SizeBand;
  /** Total income in dollars, as published. Absent when unknown. */
  income?: number;
  /** Which ATO year the figure came from. */
  year?: string;
  /** The exact entity name matched, so a wrong match can be spotted. */
  matchedName?: string;
  /** How the match was made, or why there was none. */
  basis: "abn" | "name" | "no match" | "no file";
}

/**
 * Confirmed means an event happened, to a company in our industries, in our
 * states. Unconfirmed means one of those three is missing. Nothing in the
 * product ever presents the two as the same thing.
 */
export type Confidence = "confirmed" | "unconfirmed";

/**
 * WHAT A SIGNAL IS.
 *
 * Every field here can be traced to something a source actually published. A
 * register tells us a company was bought, when, and where to read it. It does
 * not tell us their revenue band, who owns them, which of our service lines it
 * touches, or what angle to open the call with.
 *
 * Those four fields used to exist. They were written by hand, no scraper could
 * ever produce them, and they made the detail pane read like a finished piece of
 * research when it was in fact a headline and a guess. Removing them shortened
 * the pane by two thirds and cost nothing true.
 */
export interface Signal {
  id: string;
  company: string;
  /**
   * Where the company name came from. A register filed it, or we read it off a
   * headline, or the item named nobody. The interface never shows the three as
   * the same thing, because an ABN lookup on a name read off a headline is a
   * guess built on a guess and somebody is going to quote it on a call.
   */
  companyBasis?: CompanyBasis;
  /** Where this particular name came from, when it was corrected after the fact. */
  companyNote?: string;
  /** Which side of a deal this company is on, where the source said. */
  dealRole?: "target" | "acquirer";
  /**
   * The other side. The acquirer where this company is the target, and what is
   * being bought where this company is the acquirer.
   */
  counterparty?: string;
  sector: Sector;
  location: string;

  type: SignalType;
  source: SourceId;

  /** One line for the feed row. */
  summary: string;
  /** The full sentence headline in the detail pane. */
  headline: string;
  /** Verbatim text lifted from the source. This is the trust anchor. */
  evidence: string;
  originalUrl: string;

  /** When the source published it. Their clock. */
  publishedAt: string;
  /** When our scan caught it. Our clock. The gap is the lag. */
  foundAt: string;

  /** Whether an actual event was named, or only the right industry. */
  confidence?: Confidence;
  /** Why the filter kept it, in plain English. Shown, not logged. */
  reason?: string;
  /**
   * Which test produced the reason above. A keyword reason is our reading of
   * which words appeared. A reading reason is what the article turned out to be
   * about once something read the whole thing. The interface never presents the
   * two as equally strong, the same way it never does for a code and a keyword.
   */
  reasonBasis?: "keyword" | "reading";
  /**
   * What the keyword tests concluded, kept when the reading test overruled them.
   * Held rather than overwritten, because "the filter said X and then reading it
   * said Y" is the sentence that tells somebody whether to trust either.
   */
  keywordReason?: string;

  /**
   * The narrower industry, one level under the coarse sector. An official ANZSIC
   * subdivision name where the register published a code, otherwise the keyword
   * that matched. Bianca asked for this by name.
   */
  subCategory?: string;
  /**
   * Where the sub category came from. A code is a fact published by the register
   * about the company. A keyword is our reading of their prose. The interface
   * never presents the two as equally strong.
   */
  subCategoryBasis?: "code" | "keyword";
  /** The four digit ANZSIC classes the source published, when it published any. */
  anzsic?: string[];

  /**
   * Which generation of the filters passed this. Anything stamped older than
   * the current FILTER_VERSION is dropped on load, because the rules that let
   * it through no longer exist. See the note in format.ts.
   */
  filterVersion?: number;

  /**
   * Other registers or mastheads that carried the same story, where this row
   * absorbed them. Three reports of one deal is a fact about the deal, so it
   * is kept rather than discarded with the duplicates.
   */
  alsoReportedBy?: SourceId[];
  alsoReportedCount?: number;

  /* ----------------------------------------------------------- the size */

  /** What the size read concluded. See size.ts for what each band can mean. */
  size?: SizeRead;

  /* ---------------------------------------------------------- the value */

  /**
   * The figure the source published, in whole dollars, for sorting.
   *
   * Absent when the source named no figure, which is most of the time and is
   * not a defect. Nothing here is estimated. See money.ts for why.
   */
  value?: number;
  /** The same figure, short form, for the column. */
  valueDisplay?: string;
  /** The sentence it was read from, so the number can be checked. */
  valueQuote?: string;

  /* ------------------------------------------------------ the human decision */

  standing: Standing;
  /** Who decided. Initials, so the history reads as a person not a user id. */
  standingBy?: string;
  /** When they decided. Ignored counts seven days from this. */
  standingAt?: string;
  /** Optional note a person typed when filing it. */
  standingNote?: string;

  /* --------------------------------------------------------- the ranking */

  /**
   * Nought to a hundred. Computed, never stored by hand, and recomputed on
   * every render from the fields above it, so it can never drift out of step
   * with the finding it describes.
   */
  score?: number;
  /** The plain English reasons behind the score, shown next to it. */
  scoreReasons?: string[];
}

export interface SourceMeta {
  id: SourceId;
  name: string;
  host: string;
  what: string;
  legal: "Clear" | "Check with Maxy";
  live: boolean;
  /** Roughly how many raw items this source returns per scan. */
  volume: number;
  accent: string;
}

export interface ScanSourceResult {
  id: SourceId;
  scanned: number;
  matched: number;
  ms: number;
  /** True only when this number came from the real source. */
  live?: boolean;
  /** False when the source answered badly and we fell back. */
  ok?: boolean;
  /** Plain English health line, shown on the Sources page. */
  note?: string;
}

/**
 * Why an item did not make the feed. Four buckets, no others.
 *
 * The fourth arrived with the reading test and is its own bucket on purpose,
 * rather than being folded into industry. An item in the industry bucket failed
 * on a word. An item in the reading bucket passed every word test and then had
 * its article read in full, and the article did not support it. Those are
 * different failures, and putting them in one pile would hide the only number
 * that says whether the reading test is earning its keep.
 */
export type RejectBucket =
  /**
   * Too old. The first test now, and the only one that runs before the
   * industry tests, because a correctly classified five year old article is
   * still a five year old article.
   */
  | "stale"
  | "industry"
  | "place"
  | "held"
  | "reading";

export interface RejectedItem {
  source: SourceId;
  title: string;
  url: string;
  /** The specific reason, including the ANZSIC codes when there were any. */
  reason: string;
  bucket: RejectBucket;
}

/**
 * WHAT THE SCAN THREW AWAY.
 *
 * A filter nobody can see is a filter nobody trusts. The counts are complete and
 * the sample is capped, because the point is to show the shape of what was cut,
 * not to reproduce the whole morning's reading in a browser.
 */
export interface RejectSummary {
  counts: Record<RejectBucket, number>;
  sample: RejectedItem[];
}

export interface ScanRun {
  id: string;
  startedAt: string;
  finishedAt: string;
  /**
   * Who pressed the button. Initials, or "Schedule" when the 6am cron ran it.
   * The scan history page is unusable without this, because the first question
   * anybody asks about a run is who did it.
   */
  ranBy?: string;
  results: ScanSourceResult[];
  newSignalIds: string[];
  /** What the run actually found. Absent on runs recorded before this existed. */
  signals?: Signal[];
  /** Real events. Never capped, always shown first. */
  confirmedCount?: number;
  /** Right industry, nothing happened. Only used to fill a quiet morning. */
  unconfirmedCount?: number;
  /** Everything read and not shown, with the reason against each one. */
  rejected?: RejectSummary;
  /**
   * What the reading test did on this run. Absent on runs recorded before it
   * existed, and present with ran false when there is no key, which is a
   * different fact from having read nothing and worth keeping apart.
   */
  reading?: ReadingSummary;
}

/**
 * THE FOURTH TEST, PER RUN.
 *
 * Recorded so the Sources page can say whether the morning was decided by words
 * alone or by words and then a read. Without this the two are indistinguishable
 * on screen, and the whole argument for the reading test is that they are not
 * the same thing.
 */
export interface ReadingSummary {
  /** False when there is no key. The scan then ran on keywords alone. */
  ran: boolean;
  /** Items handed to it after the keyword tests. */
  sent: number;
  /** Items it gave an answer for. Lower than sent means a partial read. */
  answered: number;
  /** Items it threw out that the keyword tests had kept. */
  dropped: number;
  /** Items it downgraded from confirmed to unconfirmed. */
  softened: number;
  /** Plain English health line, shown on the Sources page. */
  note: string;
}

export interface Person {
  initials: string;
  name: string;
  role: string;
}

export interface AlertRule {
  type: SignalType;
  immediate: boolean;
  recipients: string[];
}

export interface Settings {
  scanHour: number;
  scanMinute: number;
  digestDay: string;
  alertRules: AlertRule[];
  emailAlerts: boolean;
}
