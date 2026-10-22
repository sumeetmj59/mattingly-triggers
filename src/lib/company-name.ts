/**
 * WHOSE COMPANY IS THIS.
 *
 * A headline is not a company name. "Sydney Airport plans freight expansion to
 * 1.4 million tonnes" is a sentence about a company, and until this file existed
 * the whole sentence was landing in the company field, which made the feed read
 * like an RSS reader and made the ABR lookup on the detail page useless, because
 * no register has ever held an entity called "Sydney Airport plans freight
 * expansion to 1.4 million tonnes".
 *
 * There are two honest ways to get a name.
 *
 * The first is that the source published one. The ACCC acquisitions register
 * names both parties in their own fields, and a name from a register is a fact
 * somebody filed. That path never comes through here beyond a tidy up.
 *
 * The second is that we read it off a headline, which is a guess. This file
 * makes that guess as narrow as it can and then admits it was a guess, so the
 * interface can say where the name came from rather than presenting a reading of
 * a headline and a Commonwealth register as the same kind of thing.
 *
 * The third possibility is the one most products pretend away: some headlines
 * name no company at all. "New supermarket site in Kirkwood (QLD)" is a real
 * planning item about a real development and there is no entity in it. The right
 * answer there is to say so.
 */

export type CompanyBasis = "register" | "headline" | "none";

export interface CompanyName {
  /** What to show. Never a headline, and never an empty string. */
  name: string;
  basis: CompanyBasis;
  /** One line for the interface, explaining where the name came from. */
  note: string;
}

/** Shown wherever a finding names no company. Deliberately not blank. */
export const NO_COMPANY = "Company not named";

/**
 * Words that get a capital letter in a headline for reasons that have nothing to
 * do with a company: the first word of a sentence, a month, a place, the name of
 * the industry itself. A run made only of these is not a name.
 *
 * Places are on the list because a headline about Geelong is not a headline
 * about a company called Geelong. A place inside a longer run survives, which is
 * what keeps "Sydney Airport" and "Melbourne Water" intact.
 */
const NOT_A_NAME = new Set([
  "a", "an", "the", "this", "that", "new", "more", "why", "how", "what",
  "when", "where", "who", "after", "before", "amid", "as", "at", "in", "on",
  "first", "second", "third", "final", "major", "top", "big", "one", "two",
  "three", "four", "five", "six", "ten",
  "monthly", "weekly", "daily", "news", "magazine", "journal", "bulletin",
  "inside", "meet", "watch", "listen", "read", "revealed", "explained",
  "here", "there", "plus", "also", "just",
  "australia", "australian", "australia's", "aussie", "national", "state",
  "victoria", "victoria's", "victorian", "nsw", "queensland", "queensland's",
  "qld", "vic", "wa", "sa", "nt", "act", "tasmania", "tasmanian",
  "sydney", "melbourne", "brisbane", "geelong", "perth", "adelaide", "hobart",
  "darwin", "canberra", "newcastle", "wollongong", "ballarat", "bendigo",
  "january", "february", "march", "april", "may", "june", "july", "august",
  "september", "october", "november", "december",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  "exclusive", "update", "updated", "breaking", "opinion", "comment", "report",
  "video", "podcast", "gallery", "analysis", "review", "sponsored",
  "industry", "manufacturing", "manufacturer", "manufacturers", "waste",
  "packaging", "construction", "transport", "logistics", "recycling",
  "warehouse", "warehousing", "factory", "plant", "supermarket", "site",
  "council", "government", "budget", "jobs", "workers", "union",
  /* THE ONES THE PRESS PUT AT THE FRONT OF A SENTENCE.
     Every one of these was returned as a company name by a live run. A headline
     opens on a capital letter whatever the word is, and the run at index nought
     scores well precisely because Australian headlines usually put the subject
     first. Usually. "Mass arrest of Melbourne jaywalkers" opens on an adjective,
     "Making a noise" on a gerund, and both arrived in the company column. */
  "mass", "making", "modern", "inner", "outer", "sustainable", "celebrating",
  "growing", "huge", "giant", "record", "plans", "boost", "calls", "fears",
  "hopes", "rise", "fall", "revealed", "exclusive", "watch", "special",
  "green", "smart", "future", "next", "last", "old", "young", "local",
  "pm", "ceo", "cfo", "coo", "md", "mp", "eu", "us", "uk", "un",
  "customer", "customers", "staff", "employees", "residents", "families",
  "long", "defence", "police", "court", "minister", "premier", "mayor",
  /* The regional centres and the industrial suburbs. The list above already
     held the capitals, which is what kept "Mackay" in the company column on a
     headline about a Mackay business shutting its transport division. Every
     place the geography filter reads belongs here too, for the same reason a
     capital does: a headline about a town is not a headline about a company
     with the town's name. A place inside a longer run still survives, which is
     what keeps Sydney Airport and Melbourne Water whole. */
  "mackay", "townsville", "rockhampton", "gladstone", "bundaberg", "cairns",
  "toowoomba", "ipswich", "dandenong", "shepparton", "traralgon", "laverton",
  "altona", "werribee", "portland", "sunshine", "hallam", "yarraville",
  "corio", "wacol", "darra", "yatala", "crestmead", "hemmant", "narangba",
  "hume", "melton", "brimbank", "wollongong",
  /* ONE WORD HEADLINE OPENERS THAT REACHED THE COMPANY COLUMN.
     Every one of these was printed as a company name on 22 October: AI,
     Warnings, Building, Funding, Capital, Dozens, Previous Waste Awards. A
     trade publication opens a headline on whatever word carries the story, and
     a reader that takes the first capitalised run takes the lot.

     The rule for adding here: a word that can open an English sentence and is
     not, on its own, the name of a business. Longer names built on these words
     are untouched, so Capital Transport and Building Products survive. */
  "ai", "artificial", "warnings", "warning", "building", "buildings",
  "funding", "funded", "capital", "dozens", "previous", "major",
  "leading", "top", "key", "first", "second", "third", "industry",
  "manufacturing", "logistics", "waste", "recycling", "packaging",
  "construction", "transport", "freight", "supply", "chain", "global",
  "national", "report", "reports", "study", "survey", "awards", "award",
  "expand", "expands", "expanding", "produce", "meet", "how", "why", "what",
  "when", "where", "inside", "behind", "after", "before", "amid", "tassie",
]);

/**
 * Lowercase words allowed to sit inside a name, because real names contain them.
 * Bega Cheese and Co. Bank of Queensland. Anything else ends the run, which is
 * the mechanism that stops a name at the verb: "Sydney Airport plans" ends at
 * "plans" for no reason other than that "plans" is lowercase and not on here.
 */
const NAME_GLUE = new Set(["and", "of", "for", "de", "la", "du", "van", "der", "&"]);

/**
 * Words safe to strip off the front of a winning run, because they are never
 * the first word of a company name. "New Visy Mill" gives Visy Mill.
 *
 * This is deliberately much shorter than the list above. Places belong on that
 * list, because a run made only of a place is not a name, but they must never
 * be stripped from the front, or Sydney Airport becomes Airport and Melbourne
 * Water becomes Water.
 */
const TRIM_FRONT = new Set([
  "a", "an", "the", "this", "that", "new", "more", "why", "how", "what",
  "when", "where", "who", "after", "before", "amid", "first", "second",
  "third", "final", "major", "top", "big", "exclusive", "update", "updated",
  "breaking", "opinion", "comment", "sponsored", "video", "podcast", "gallery",
  "inside", "meet", "watch", "listen", "read", "revealed", "explained",
]);

/**
 * A word that puts a place after it, not a company. "warehouse at Dandenong
 * South" and "site in Kirkwood" both name a suburb, and reading a suburb into
 * the company column is what put "supermarket site in Kirkwood (QLD)" on a
 * finding in the first place.
 *
 * A run carrying a legal tail is exempt, because "appointed to Bendigo Steel
 * Fabrication Pty Ltd" follows the same preposition and plainly is a company.
 */
const LOCATIVE = new Set([
  "in", "at", "near", "across", "around", "outside", "throughout", "within",
]);

/**
 * A legal or corporate tail. A run carrying one of these is a company name
 * beyond argument, so it beats every other candidate in the headline even when
 * it appears halfway through the sentence.
 */
const CORPORATE_TAIL =
  /\b(pty|ltd|limited|group|holdings|industries|enterprises|corporation|corp|incorporated|inc|plc|nv|ag|gmbh|sa|srl|partners|capital|ventures|co)\b\.?$/i;

/**
 * A softer signal. These do not prove a name on their own, because a headline
 * about the packaging industry contains the word packaging, but a capitalised
 * run that ends in one is far more likely to be a company than a place.
 */
/**
 * THE MASTHEAD IS NEVER THE COMPANY.
 *
 * Google's feed carries the publisher in its own tag and gnews.ts removes it
 * from the end of the headline before anything else happens. That works when
 * the two strings agree, and they do not always: the source tag reads "ABC
 * News" while the headline ends "Australian Broadcasting Corporation", so the
 * removal misses and the extractor returns the national broadcaster as the
 * company on any story it filed.
 *
 * The mastheads are a short, stable list and naming them is cheaper and more
 * honest than trying to make the two strings agree.
 */
const PUBLISHER =
  /\b(australian broadcasting corporation|abc news|nine news|9news|seven news|7news|sky news|the age|herald sun|sydney morning herald|the australian|australian financial review|afr|news\.com\.au|the guardian|daily telegraph|courier mail|the advertiser|west australian|reuters|bloomberg|associated press|the conversation|business news australia|realcommercial|domain|urban developer)\b/i;

const TRADE_TAIL =
  /\b(packaging|recycling|plastics|steel|timber|foods|dairy|logistics|freight|transport|haulage|industries|resources|energy|water|waste|solutions|systems|technologies|services|supply|supplies|mills?|works)\b\.?$/i;

/** Trailing junk a headline leaves on the end of a name. */
function tidy(word: string): string {
  return (
    word
      .replace(/^[^A-Za-z0-9&'’]+/, "")
      .replace(/[^A-Za-z0-9&'’.]+$/, "")
      /* The curly apostrophe, which is what most publishing systems emit and
         what the straight one here was quietly failing to match. Without it
         "Victoria’s" never reduced to "victoria" and so never met the list of
         words that are not names, and a headline about the state arrived as a
         company called Victoria’s. */
      .replace(/['’]s$/i, "")
  );
}

function bare(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/g, "");
}

interface Run {
  text: string;
  /** Nought is the run the headline opens with. */
  index: number;
  /** The lowercase word immediately before the run, which is often a verb or
   *  a preposition and says a great deal about what the run is. */
  after: string;
}

/**
 * Every unbroken run of capitalised words in the headline, in the order they
 * appear. A run starts on a word beginning with a capital letter, continues
 * through capitals, digits and the glue words above, and ends anywhere else.
 */
function properNounRuns(title: string): Run[] {
  const runs: Run[] = [];
  let run: string[] = [];
  let previous = "";
  let opener = "";

  const flush = () => {
    while (run.length && NAME_GLUE.has(bare(run[run.length - 1]))) run.pop();
    if (run.length) {
      runs.push({ text: run.join(" "), index: runs.length, after: opener });
    }
    run = [];
  };

  for (const raw of title.split(/\s+/)) {
    /* An opening bracket or quote ends whatever came before it. A colon,
       semicolon, comma or closing bracket ends the run it sits on. The two
       halves of "Visy: inside the new mill" are not one name, and neither are
       the two halves of "Lone Star Funds, ContiTech". */
    if (/^[([{"“']/.test(raw)) flush();
    const closes = /[:;,)\]}|"”]/.test(raw);

    const word = tidy(raw);

    if (!word) {
      flush();
      previous = bare(raw);
      continue;
    }

    const opensRun = /^[A-Z]/.test(word);
    const continuesRun =
      run.length > 0 && (/^[A-Z0-9&]/.test(word) || NAME_GLUE.has(bare(word)));

    if (opensRun || continuesRun) {
      if (!run.length) opener = previous;
      run.push(word);
      if (closes) flush();
      previous = bare(word);
      continue;
    }

    flush();
    previous = bare(word);
  }

  flush();
  return runs;
}

/**
 * How much a run looks like a company rather than a fragment of a sentence.
 * Nought means it is not a name. Every test is a reason a person would give.
 */
function scoreRun(run: Run): number {
  const words = run.text.split(" ");

  /* Two letters somewhere, or it is a number and a unit. */
  if (!/[A-Za-z]{2}/.test(run.text)) return 0;

  /* Longer than seven words and it is a clause, not a name. */
  if (words.length > 7) return 0;

  const substantive = words.filter((w) => !NOT_A_NAME.has(bare(w)));
  if (!substantive.length) return 0;

  /* A masthead that survived the publisher strip in gnews.ts. */
  if (PUBLISHER.test(run.text)) return 0;

  const incorporated = CORPORATE_TAIL.test(run.text);

  /* A run that follows in, at or near is a place. The only exception is a run
     that carries a legal tail, which is a company wherever it sits. */
  if (LOCATIVE.has(run.after) && !incorporated) return 0;

  let score = 10;

  if (incorporated) score += 100;
  else if (TRADE_TAIL.test(run.text) && words.length > 1) score += 40;

  /* Two or three words is the shape of most company names. One word can be a
     name, Visy and Cleanaway both are, but it is likelier to be a stray
     capital, so it earns less. */
  score += Math.min(words.length, 3) * 12;

  /* Australian headlines put the subject first far more often than not. */
  if (run.index === 0) score += 25;

  /* A single word that is only ever a headline word is not a name at all. */
  if (words.length === 1 && NOT_A_NAME.has(bare(words[0]))) return 0;

  return score;
}

/**
 * The best company name in a headline, or an empty string when the headline
 * names none. Exported so the extraction can be tested on real titles rather
 * than only observed through a scan.
 */
export function extractCompany(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) return "";

  /* An all capitals headline carries no capitalisation signal at all, so there
     is nothing here to read and guessing would be dishonest. */
  const letters = clean.replace(/[^A-Za-z]/g, "");
  if (letters.length > 8 && letters === letters.toUpperCase()) return "";

  let best = "";
  let bestScore = 0;

  for (const run of properNounRuns(clean)) {
    const score = scoreRun(run);
    if (score > bestScore) {
      bestScore = score;
      best = run.text;
    }
  }

  /* Trim the headline words off the front of a winning run, so "New Visy Mill"
     gives Visy Mill rather than the word New. Places are not trimmed, which is
     what keeps Sydney Airport whole. */
  const words = best.split(" ").filter(Boolean);
  while (words.length > 1 && TRIM_FRONT.has(bare(words[0]))) words.shift();

  /* Trimming can leave a single headline word behind. That is not a name. */
  if (words.length === 1 && NOT_A_NAME.has(bare(words[0]))) return "";

  const trimmed = words.join(" ").trim();

  /* THE SAME TEST AGAIN, AFTER THE TRIM.
     scoreRun rejects a run with no two letters in it, but it scores the run
     before the front is trimmed, and trimming is what leaves the bare number
     behind. "The $12 billion plan to resurrect train manufacturing" scored on
     "The 12" and then handed back "12". A number is not a company. */
  if (!/[A-Za-z]{2}/.test(trimmed)) return "";

  return trimmed;
}

/**
 * WHERE A NAME STOPS.
 *
 * The register writes a party as the name, then its company number, then often
 * the next party straight after it with no separator at all:
 *
 *   INTELLIHUB AUSTRALIA PTY LTD ABN, 97 626 079 614 BUNNINGS GROUP LIMITED ...
 *
 * So a name ends at the first registration identifier, whichever country's
 * register it came from. Everything after that belongs in the evidence.
 */
const IDENTIFIER_MARKER =
  /\b(?:ABNs?|ACNs?|ARBN|HRB|EIN|CIK|UEN|NZBN|VAT|TIN|SEC|LEI)\b/i;

/**
 * The same thing said longhand, which is how the overseas registers write it:
 * "Canadian Business Number", "Delaware Secretary of State File Number". The
 * leading word is part of the phrase and has to go with it, and it is matched
 * separately from the abbreviations above because letting an optional word run
 * in front of "ACN" swallowed the Ltd in "Pty Ltd ACN".
 */
const BODY_MARKER =
  /\b(?:[A-Z][a-z]+\s+)?(?:reference number|registered number|file number|business number|company number|registration number|secretary of state|state department|department of assessments)\b/i;

/**
 * A qualifier that is true of the company but is not its name. A trustee clause
 * turns a four word name into a twenty word one and pushes it past every test
 * in this file, which is how the Kirkwood row lost its target.
 */
const QUALIFIER =
  /\s*[(,]?\s*\b(as trustee|as the trustee|in its capacity|trading as|formerly known as|acting as|or related entit)/i;

/** A long run of digits is a company number, not part of a name. */
const NUMBER_RUN = /\b\d[\d\s]{4,}\d\b/;

function cutAt(s: string, re: RegExp): string {
  const m = s.match(re);
  return m && m.index !== undefined ? s.slice(0, m.index) : s;
}

function stripIdentifiers(s: string): string {
  let out = cutAt(s, IDENTIFIER_MARKER);
  out = cutAt(out, BODY_MARKER);
  out = cutAt(out, QUALIFIER);
  out = cutAt(out, NUMBER_RUN);
  return out
    .replace(/\s{2,}/g, " ")
    .replace(/[\s,;:(]+$/, "")
    .trim();
}

/**
 * Registers list several parties in one field, separated inconsistently. The
 * first one is the company the row is about; the rest are its subsidiaries or
 * co-purchasers and belong in the evidence, not in the title of a finding.
 *
 * Splitting on the word "and" truncates the rare company that has one in its
 * legal name. That is the cost of not putting three companies in one column,
 * and the full field survives in the evidence either way.
 */
export function firstParty(value: string, single = false): string {
  const trimmed = value.replace(/^[\s:;,.-]+/, "");

  /* SOME SOURCES FILE ONE NAME, NOT A LIST.
     The exchange files a single listed entity against each announcement, and
     splitting that on "and" turned Bendigo and Adelaide Bank Limited into
     "BENDIGO". A party list and a single legal name look identical as strings,
     so the caller has to say which it is handling, and only the caller knows. */
  const head = single
    ? trimmed
    : trimmed.split(/\s*;\s*|\s+and\s+|\s*\band its\b\s*/i)[0];

  const raw = stripIdentifiers(head.replace(/\s+/g, " ").trim());

  /* A field the parser overshot, picking up the label that followed it. Better
     to have nothing than a paragraph in the company column. */
  if (!raw || raw.length > 90) return "";
  return raw;
}

/**
 * Openers that say the field describes what is being sold rather than who is
 * selling it. ACCC's target field takes either, because plenty of acquisitions
 * are of a site, a rail corridor or a book of contracts rather than of a
 * company, and "supermarket site in Kirkwood (QLD)" is not somebody to call.
 */
const ASSET_OPENER =
  /^(certain|various|all|some|the|a|an|assets?|shares?|units?|land|property|properties|sites?|supermarket|business(es)?|transactions?|interests?|freehold|leasehold|portfolio|contracts?)\b/i;

/**
 * Whether a register field holds a company name or a description of an asset.
 *
 * The test is deliberately blunt: a legal entity is written as a proper noun and
 * starts with a capital, an asset is written as prose and starts with a common
 * noun. Getting this wrong in the cautious direction costs a name; getting it
 * wrong the other way puts a sentence in the company column, which is the fault
 * this whole file exists to fix.
 */
export function looksLikeEntity(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  if (!/^[A-Z0-9]/.test(v)) return false;
  if (ASSET_OPENER.test(v)) return false;
  if (v.split(/\s+/).length > 8) return false;
  return true;
}

/**
 * The name to put on a finding, and where it came from.
 *
 * published is whatever the source itself named, already extracted from its own
 * field. title is the headline, used only when the source named nobody.
 */
export function resolveCompany(
  published: string | undefined,
  title: string,
  /** True where the source files one legal name rather than a list of parties. */
  single = false,
): CompanyName {
  const filed = firstParty(published ?? "", single);
  if (filed) {
    return {
      name: filed,
      basis: "register",
      note: "Named by the register, not read off a headline.",
    };
  }

  const read = extractCompany(title);
  if (read) {
    return {
      name: read,
      basis: "headline",
      note: "Read off the headline. Worth checking against the register before you quote it.",
    };
  }

  return {
    name: NO_COMPANY,
    basis: "none",
    note: "The item names no company. It is here because the event and the industry matched, and the company has to come from reading the article.",
  };
}
