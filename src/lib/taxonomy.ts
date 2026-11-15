import type { SignalType } from "./types";

/**
 * WHAT WE LOOK FOR.
 *
 * Every term the scan tests against lives in this one file, and both the scanner
 * and the What we look for page read it. That is the point of the file. Bianca
 * asked what the tool watches for in the press and there was no answer to give
 * her, because the answer was scattered through a function nobody outside this
 * folder can open. Now there is a page, and the page cannot be out of date,
 * because it is rendered from the same arrays the filter runs on.
 *
 * House style: no dash character anywhere in a label, including inside the
 * official ANZSIC names, which use them freely. Non-Metallic becomes
 * "Non metallic". The classification is unchanged, the punctuation is ours.
 */

/* ==========================================================================
   ANZSIC, THE OFFICIAL ANSWER
   ========================================================================== */

/**
 * ANZSIC subdivisions, two digits, as published by the Australian Bureau of
 * Statistics. ACCC prints the four digit class on every row of the acquisitions
 * register, and the first two digits are the subdivision.
 *
 * This is the sub category Bianca was asking for, and the reason it is worth
 * having is that it is not ours. When she asks why a packaging company is filed
 * under polymer products, the answer is that the Commonwealth classified it that
 * way, not that we guessed from the company name.
 *
 * Only the subdivisions inside the bands below are listed. A code outside them
 * is a rejection, and the rejection is shown with the code attached.
 */
export const ANZSIC_SUBDIVISIONS: Record<number, string> = {
  11: "Food product manufacturing",
  12: "Beverage and tobacco product manufacturing",
  13: "Textile, leather, clothing and footwear manufacturing",
  14: "Wood product manufacturing",
  15: "Pulp, paper and converted paper product manufacturing",
  16: "Printing",
  17: "Petroleum and coal product manufacturing",
  18: "Basic chemical and chemical product manufacturing",
  19: "Polymer product and rubber product manufacturing",
  20: "Non metallic mineral product manufacturing",
  21: "Primary metal and metal product manufacturing",
  22: "Fabricated metal product manufacturing",
  23: "Transport equipment manufacturing",
  24: "Machinery and equipment manufacturing",
  25: "Furniture and other manufacturing",
  29: "Waste collection, treatment and disposal services",
  30: "Building construction",
  31: "Heavy and civil engineering construction",
  32: "Construction services",
  33: "Basic material wholesaling",
  34: "Machinery and equipment wholesaling",
  35: "Motor vehicle and motor vehicle parts wholesaling",
  46: "Road transport",
  47: "Rail transport",
  48: "Water transport",
  49: "Air and space transport",
  50: "Other transport",
  51: "Postal and courier delivery services",
  52: "Transport support services",
  53: "Warehousing and storage services",
};

export interface AnzsicBand {
  lo: number;
  hi: number;
  /** The internal band name, used to pick the coarse sector. */
  label: string;
  /** The ABS division this band sits in, for the page. */
  division: string;
}

/**
 * THE ANZSIC BANDS MATTINGLY SELL INTO.
 *
 * Two digit subdivisions, so 11 to 25 is the whole of Division C, manufacturing.
 *
 * These replaced keyword matching on the ACCC description and the difference was
 * not marginal. Bain Capital acquiring a Japanese price comparison website was
 * being kept as a manufacturing signal, because the fund's own description of
 * itself lists industrial and manufacturing among the sectors it invests in. Its
 * codes are 5700, 6240 and 7220, and no code test would ever have kept it.
 *
 * 6240, financial asset investing, sits on almost every private equity row and
 * says nothing about the target, which is why the bands stop well short of it.
 */
export const ANZSIC_BANDS: AnzsicBand[] = [
  { lo: 11, hi: 25, label: "manufacturing", division: "Division C, manufacturing" },
  {
    lo: 29,
    hi: 29,
    label: "waste and recycling",
    division: "Division D, electricity, gas, water and waste services",
  },
  { lo: 30, hi: 32, label: "construction", division: "Division E, construction" },
  {
    lo: 33,
    hi: 35,
    label: "industrial and building wholesale",
    division: "Division F, wholesale trade",
  },
  {
    lo: 46,
    hi: 53,
    label: "transport, logistics and warehousing",
    division: "Division I, transport, postal and warehousing",
  },
];

/** The band a set of published codes falls in, or nothing. */
export function anzsicBand(codes: string[]): AnzsicBand | null {
  for (const code of codes) {
    const sub = Math.floor(parseInt(code, 10) / 100);
    for (const band of ANZSIC_BANDS) {
      if (sub >= band.lo && sub <= band.hi) return band;
    }
  }
  return null;
}

/** The subdivision name for the first code that lands inside a band we cover. */
export function anzsicSubdivision(codes: string[]): string | null {
  for (const code of codes) {
    const sub = Math.floor(parseInt(code, 10) / 100);
    const name = ANZSIC_SUBDIVISIONS[sub];
    if (name) return name;
  }
  return null;
}

/** Every subdivision inside a band, for the page. */
export function subdivisionsIn(band: AnzsicBand): Array<[number, string]> {
  const out: Array<[number, string]> = [];
  for (let n = band.lo; n <= band.hi; n++) {
    const name = ANZSIC_SUBDIVISIONS[n];
    if (name) out.push([n, name]);
  }
  return out;
}

/* ==========================================================================
   KEYWORDS, THE FALLBACK
   ========================================================================== */

/**
 * The trade press does not publish ANZSIC codes, so for those six feeds the
 * industry test is a keyword and the sub category is whichever keyword matched.
 * That is a weaker claim than a code and the interface says so, which is the
 * whole reason the two are kept visibly apart rather than blended into one word.
 *
 * The list is deliberately wider than the four words a person would think of
 * first. A register names a company and nothing else, so Ballarat Precision
 * Engineering has to be caught on the word engineering or the notice is thrown
 * away before anybody sees it.
 *
 * Every term is a stem, not a word, so recycl catches recycling and recycler
 * both. The label is what a person reads.
 */
export const SECTOR_TERMS: Array<{ term: string; label: string }> = [
  { term: "manufactur", label: "Manufacturing" },
  { term: "packaging", label: "Packaging" },
  { term: "waste", label: "Waste" },
  { term: "recycl", label: "Recycling" },
  { term: "logistic", label: "Logistics" },
  { term: "freight", label: "Freight" },
  { term: "warehous", label: "Warehousing" },
  /* Distribution on its own was the single worst term in the list. It matched
     "Dividend/Distribution" on the exchange and "distribution of the film" in
     the press, and both arrived as a logistics company. The two forms below are
     the ones that only ever mean the thing we mean. */
  { term: "distributor", label: "Distribution" },
  { term: "distribution cent", label: "Distribution" },
  { term: "wholesale distribution", label: "Distribution" },
  { term: "building", label: "Building and construction" },
  { term: "steel", label: "Steel" },
  { term: "timber", label: "Timber" },
  { term: "plastic", label: "Plastics" },
  { term: "chemical", label: "Chemicals" },
  { term: "food", label: "Food and beverage" },
  { term: "cold chain", label: "Cold chain" },
  { term: "metal", label: "Metals" },
  { term: "engineering", label: "Engineering" },
  { term: "fabricat", label: "Metal fabrication" },
  { term: "precision", label: "Precision engineering" },
  { term: "composite", label: "Composites" },
  { term: "aluminium", label: "Aluminium" },
  { term: "grain", label: "Grain handling" },
  { term: "paper", label: "Paper and pulp" },
  { term: "pulp", label: "Paper and pulp" },
  { term: "industrial", label: "Industrial, unspecified" },
  { term: "transport", label: "Transport" },
  { term: "foundry", label: "Foundry" },
  { term: "extrusion", label: "Extrusion" },
  { term: "moulding", label: "Moulding" },
];

/* ==========================================================================
   WHAT AN INDUSTRY WORD IS NOT
   ========================================================================== */

/**
 * THE WORDS ARE FINE. THE BUILDINGS THEY SIT IN ARE NOT.
 *
 * A keyword test on a news headline is a test on the English language, and the
 * English language does not know we sell to factories. The first live run
 * across Google News read seven hundred and fifteen headlines and kept a
 * hundred and thirty one, and the ones it kept included an art show in a
 * warehouse, a theatre company called Foundry, an advertising agency called
 * Spark Foundry appointing a managing director, a coffee roaster, a pantomime,
 * and a story about donkeys being trucked to the Sydney Royal Easter Show.
 *
 * Every one of those is a correct keyword match and none of them is a company
 * Mattingly can sell to. The keyword cannot tell them apart, so this list does,
 * by naming the worlds an industrial word turns up in when it is being used to
 * mean something else. It runs before the industry test and vetoes outright.
 *
 * It is a blocklist, which means it will always be slightly behind the press.
 * That is acceptable here: the cost of a term being missing is one bad row in
 * the held back tab, and the cost of it being present is nothing at all, since
 * no real manufacturer is described as a pantomime.
 */
/**
 * HARD AND SOFT VETOES.
 *
 * Most entries here describe the shape of a story rather than the nature of a
 * business: an art show, a court case, a property listing. Those only need to
 * run where there is no official code, because a code published by a regulator
 * beats a word in a headline.
 *
 * A few describe what the business is, and those have to run even against a
 * code. Red Hill Mining Lease arrived as BHP Group Limited under ANZSIC
 * fabricated metal product manufacturing, straight off the ACCC filing, and the
 * veto never ran because the item was coded. The code was not wrong about the
 * entity. It was answering a different question from the one we are asking,
 * which is whether this is a mid market industrial operator we can help. Mining
 * and retail are marked hard for that reason.
 */
export const NOT_OUR_WORLD: Array<{
  re: RegExp;
  label: string;
  hard?: boolean;
}> = [
  {
    re: /\b(theatre|theater|gallery|exhibition|pantomime|opera|ballet|museum|sculpture|mural|street art|artist|artwork)\b/i,
    label: "arts venue",
  },
  {
    re: /\b(festival|nightclub|rave|gig|album|band|dj|concert|comedy|cabaret)\b/i,
    label: "events and music",
  },
  {
    re: /\b(restaurant|cafe|coffee roaster|roastery|bistro|degustation|menu|chef|recipe|cookbook|pub|taproom|wine bar)\b/i,
    label: "hospitality",
  },
  {
    re: /\b(film|movie|cinema|netflix|streaming|television series|podcast|documentary)\b/i,
    label: "screen and media",
  },
  {
    re: /\b(football|cricket|rugby|netball|afl|nrl|olympic|grand final|premiership|racing|jockey|marathon)\b/i,
    label: "sport",
  },
  {
    /* Adland took the industrial vocabulary and made agency names out of it.
       Spark Foundry, The Works, Thinkerbell and Initiative all match a term in
       our list, and every one of them is a Sydney advertising shop. They are
       named here because no rule can tell "Foundry" the agency from "Foundry"
       the iron works. */
    re: /\b(advertising agency|media agency|creative agency|marketing agency|ad agency|brand agency|publicis|omnicom|wpp|dentsu|spark foundry|mediacom|starcom|zenith media|carat|havas|ogilvy|clemenger|thinkerbell|initiative media|adnews|mumbrella|campaign brief)\b/i,
    label: "agency, not industry",
  },
  {
    re: /\b(penthouse|apartment|mansion|home sale|snaps up|real estate agent|auction clearance|median price|listed for sale by)\b/i,
    label: "residential property",
  },
  {
    /* THE BIGGEST SINGLE SOURCE OF FALSE POSITIVES IN THE PRESS.
       Half the Australian business press writes about warehouses as buildings
       that are bought, sold and leased, not as places where a company makes
       something. "ESR spends $52.5m for Melbourne warehouse" is a landlord
       buying a shed. Mattingly sell to the operating business inside the shed,
       and the landlord is never that business. */
    re: /\b(sq ?m|square metres|per sq|psm|fetches \$|sells for \$|spends \$[\d.]+m|lists \$|rental|leasing deal|leases|sublease|sub lease|tenant|landlord|yield|cap rate|capital value|precinct launch|showroom|for lease|office \/|land lease|englobo|jll|cbre|colliers|knight frank|cushman|savills|ray white commercial|charter hall|goodman group|dexus|centuria|growthpoint|stockland|mirvac|lendlease|logos property|frasers property|esr|cadence property|avari|hale capital|lasalle|cedar woods|smith works)\b/i,
    label: "commercial property, not an operating business",
  },
  {
    re: /\b(arrested|arrest of|charged with|court heard|police allege|firebomb|assault|fraud charge|jail|sentenc|raid|narcotic|drug lab|missing person|crash|fatal|inquest)\b/i,
    label: "crime and incident reporting",
  },
  {
    /* A data centre is an industrial building full of servers. Nobody in it
       makes, moves or recycles anything, and the operator is a global platform
       rather than a mid market Australian business. */
    re: /\b(data cent|hyperscale|cloud region|artificial intelligence|ai fabrication|chatgpt|openai)\b/i,
    label: "technology infrastructure",
  },
  {
    re: /\b(market analysis|research report|market outlook|index rose|index fell|quarterly survey|economists|reserve bank|interest rate|inflation)\b/i,
    label: "market commentary rather than a company",
  },
  {
    /* Airports, motorways and rail corridors are freight infrastructure, and the
       press writes about them constantly using every word in our logistics list.
       They are owned by governments and infrastructure funds, they run to a
       ten year capital plan, and none of them is a mid market business that
       needs the kind of help Mattingly sell. */
    /*
     * Widened on 15 November. The feed returned Bruce Highway, M5 Westbound
     * Upgrade, NSW Terrigal Drive and Ipswich Hospital Expansion as companies,
     * because a road project names a road and the name reader takes it. These
     * are government capital works. There is real money in them and none of it
     * is a mid market private operator we can sell to, which is the only test
     * that matters here.
     */
    re: /\b(airport|bypass|motorway|toll road|freeway|highway|rail corridor|light rail|metro line|port authority|intermodal terminal|inland rail|road upgrade|duplication|interchange|level crossing|hospital|school upgrade|water treatment plant|desalination)\b/i,
    label: "public infrastructure",
  },
  {
    /*
     * A government announcing a programme is not a company with a trigger. The
     * feed produced "WA Gov" and "QLD Gov" as companies off grant and funding
     * announcements. The recipients of those grants are often exactly who we
     * want, but the announcement names the department, not them, so there is
     * nobody to ring on the row.
     */
    re: /\b(state government|federal government|minister for|department of|\bgov\b|grant (?:program|programme|round|funding)|funding (?:round|boost|package)|taxpayer|budget allocation|election commitment)\b/i,
    label: "a government announcement rather than a company",
  },
  {
    re: /\b(university|campus|school term|curriculum|hospital ward|clinic|charity|fundraiser|church|cathedral)\b/i,
    label: "institution",
  },
  {
    re: /\b(cryptocurrency|bitcoin|nft|token sale|video game|esports|casino|betting|lottery)\b/i,
    label: "not an operating business we serve",
  },
  {
    re: /\b(zoo|wildlife|donkey|racehorse|show pavilion|royal show|agricultural show)\b/i,
    label: "livestock and shows",
  },
  {
    /* BIANCA'S CATCH, 13 OCTOBER.
       Glassons reached the feed labelled Warehousing, off a story about a new
       Sydney distribution centre. Glassons is a fashion retailer. The warehouse
       is real, the logistics word is real, and the company is still not one we
       sell to, because the business is selling clothes and the shed is an
       expense line inside it.

       This is the whole weakness of a word test written out: it reads the
       sentence, not the business. Every chain below runs distribution centres
       and none of them is a mid market industrial operator. The real fix is the
       reading test, which reads the article and answers what the company does
       for a living. This list is what holds the line until the key is in. */
    re: /\b(glassons|cotton on|kmart|big ?w|target australia|myer|david jones|rebel sport|bunnings|officeworks|chemist warehouse|woolworths|coles group|aldi|iga|harvey norman|jb hi ?fi|the iconic|shein|temu|uniqlo|zara|h&m|fast fashion|apparel retail|clothing retail|fashion label|fashion brand|retail chain|store network|same store sales|comparable sales|shopfront|flagship store|e ?commerce platform)\b/i,
    label: "retail, not an industrial operator",
    hard: true,
  },
  {
    /* Mining and resources. Red Hill Mining Lease arrived as BHP Group Limited
       in the manufacturing band, because ANZSIC 21 covers primary metal and the
       word metal does the rest. Digging it up is not making it. */
    /*
     * Widened after a scan returned nine lithium and rare earth explorers from
     * the ASX in one morning, all classified as metals manufacturing because
     * ANZSIC 19 to 22 covers primary metal. Digging it up is not making it, and
     * an explorer with no revenue is not a mid market operator either. The
     * company name forms matter most: anything calling itself Resources,
     * Minerals or Exploration is telling us what it does.
     */
    re: /\b(mining lease|coal mine|iron ore|gold mine|exploration licence|drilling programme|drilling program|ore body|tenement|jorc|open pit|longwall|bauxite|lithium|rare earths?|nickel|uranium|cobalt|graphite|mineral sands|gold project|exploration (?:update|results|target)|(?:resources|minerals|mining|exploration|metals|gold|lithium) (?:limited|ltd|nl|corporation|corp)\b)/i,
    label: "mining and resources",
    hard: true,
  },
];

/**
 * THE OPERATORS THE FILTER OUGHT TO KNOW BY NAME.
 *
 * Bianca set a test: something published in the Australian market in the last
 * few days that the tool should have caught. The answer was almost certainly
 * "Australia's Cleanaway agrees to $6.5 billion EQT takeover", published three
 * days before the test. Waste and recycling is one of our five industries, the
 * figure is six and a half billion, and the scan threw it out with the reason
 * "nothing in it names an industry we sell into".
 *
 * It was right, in the narrow sense. That headline contains the words Cleanaway
 * and takeover and never contains waste, recycling, or any other term on our
 * list. A keyword test reads the sentence. It does not know that Cleanaway is
 * the largest waste management business in the country.
 *
 * This is the smallest honest fix: a short list of operators big enough that
 * their name alone identifies the industry, each tied to the sector they
 * actually trade in. It is not a replacement for the reading test, which is
 * what handles the thousands of companies not on any list. It is what stops the
 * tool missing the twenty names that would most embarrass us.
 *
 * Rules for adding to it. Only companies whose name is unambiguous in Australian
 * usage, and only where the sector is beyond argument. No private equity firms,
 * no banks, no conglomerates whose industrial arm is a minority of the business.
 */
export const KNOWN_OPERATORS: Array<{ re: RegExp; label: string }> = [
  {
    re: /\b(cleanaway|veolia australia|suez australia|remondis|solo resource|bingo industries|repurpose it|visy recycling|sims metal|sims limited|iplex|tomra)\b/i,
    label: "Waste",
  },
  {
    re: /\b(visy|amcor|orora|pact group|opal packaging|pro-?pac|detmold|close the loop)\b/i,
    label: "Packaging",
  },
  {
    re: /\b(boral|adbri|brickworks|james hardie|csr limited|fletcher building|bluescope|infrabuild|austral bricks|big river industries|gwa group)\b/i,
    label: "Building supplies",
  },
  {
    re: /\b(linfox|toll group|team global express|startrack|followmont|ron finemore|k&s corporation|centurion transport|sct logistics|lindsay australia|silk logistics|bevchain)\b/i,
    label: "Logistics",
  },
  {
    re: /\b(bega cheese|bega group|spc global|simplot australia|ingham|inghams|don kr|patties foods|mondelez australia|goodman fielder|allied pinnacle|manildra|capilano|murray goulburn|saputo dairy australia|peters ice cream|golden circle)\b/i,
    label: "Manufacturing",
  },
];

/** The sector a well known operator trades in, where the text names one. */
export function knownOperator(text: string): string | null {
  for (const { re, label } of KNOWN_OPERATORS) {
    if (re.test(text)) return label;
  }
  return null;
}

/**
 * The operator's own name, properly cased, where the text names one.
 *
 * Reading a company off a headline produced "Australia Cleanaway", because the
 * headline opened "Australia's Cleanaway agrees to" and the name reader took
 * the capitalised run. When we already know the company by name there is no
 * reason to guess at it from the surrounding words.
 */
export function knownOperatorName(text: string): string | null {
  for (const { re } of KNOWN_OPERATORS) {
    const m = re.exec(text);
    if (m) {
      return m[0]
        .split(/\s+/)
        .map((w) =>
          w.length <= 3 && w === w.toUpperCase()
            ? w
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
        )
        .join(" ");
    }
  }
  return null;
}

/** The world this text belongs to, if it is not ours. */
export function notOurWorld(text: string): string | null {
  for (const { re, label } of NOT_OUR_WORLD) {
    if (re.test(text)) return label;
  }
  return null;
}

/** Only the vetoes that outrank an official code. See the note above. */
export function notOurWorldHard(text: string): string | null {
  for (const { re, label, hard } of NOT_OUR_WORLD) {
    if (hard && re.test(text)) return label;
  }
  return null;
}

/* ==========================================================================
   TRIGGERS
   ========================================================================== */

/**
 * A TRIGGER IS AN EVENT, NOT A TOPIC.
 *
 * This is the check the first build was missing, and it is the reason the trade
 * feeds looked productive when they were not. Six feeds returned fifty five
 * articles and the sector filter kept a good share of them, but they were an
 * airshow, an awards night, a podcast and a product launch. All correctly about
 * manufacturing. None of them a reason to pick up the phone.
 *
 * Grouping the terms by the kind of event they prove does two jobs at once. It
 * gives the page a readable answer to what we watch for, and it means the kind
 * of signal is decided by the group the matched word came from rather than by a
 * second regex that could disagree with this list.
 */
export interface TriggerGroup {
  type: SignalType;
  label: string;
  /** Why this kind of event is worth a call. */
  why: string;
  terms: string[];
}

export const TRIGGER_GROUPS: TriggerGroup[] = [
  {
    type: "DEAL",
    label: "Ownership changes",
    why: "Somebody bought them or sold them. A hundred days of integration work follows and nobody inside has spare capacity.",
    terms: [
      "acquir",
      "acquisition",
      "merger",
      "takeover",
      "buys",
      "bought",
      "sold",
      "divest",
      "stake",
      "joint venture",
    ],
  },
  {
    type: "PEOPLE",
    label: "Leadership changes",
    why: "A new decision maker arrived and is looking for a first win. They did not choose the incumbent advisers.",
    terms: [
      "appointed",
      "appoints",
      "steps down",
      "resign",
      "succeeds",
      "new chief",
      "chief executive",
      "managing director",
    ],
  },
  {
    type: "GROWTH",
    label: "Expansion",
    why: "Capacity is being added. The concrete goes up faster than the systems and the process behind it.",
    terms: [
      "new plant",
      "new facility",
      /* opens, on its own, was the loosest term in the whole taxonomy. It
         matched an exhibition opening, a bathhouse opening soon, and an airport
         opening in October. A company opening something says so with a
         possessive or an article after the verb, and these three forms are how
         it is written. */
      "opens new",
      "opens a new",
      "opens its",
      "opened its",
      "expansion",
      "expands",
      /* investment, not invest. The shorter stem matched investigation, which
         put an EPA order to remove illegally dumped waste in the feed as an
         expansion signal. A regulator investigating a company is a real event
         and it is not this one. */
      "investment",
      "investing",
      "invests",
      "relocat",
      "contract win",
      "wins contract",
    ],
  },
  {
    type: "PRESSURE",
    label: "Distress",
    why: "The balance sheet is under strain. Cost and cash work is already live and usually already late.",
    terms: [
      "administrator",
      "administration",
      "receiver",
      "liquidat",
      "insolven",
      "wind up",
      "winding up",
      "restructur",
      "closure",
      "closes",
      "shuts",
      "job cuts",
      "redundanc",
    ],
  },
];

/** Flat list, in the order the filter tests them. */
export const TRIGGER_TERMS: string[] = TRIGGER_GROUPS.flatMap((g) => g.terms);

/** Which kind of event a matched term proves. */
export function triggerType(term: string): SignalType | null {
  const t = term.toLowerCase();
  for (const g of TRIGGER_GROUPS) {
    if (g.terms.includes(t)) return g.type;
  }
  return null;
}

/* ==========================================================================
   GEOGRAPHY
   ========================================================================== */

export interface GeographyGroup {
  label: string;
  note: string;
  terms: string[];
}

/**
 * Where Mattingly sell. The Victorian list is specific down to the suburb
 * because the industrial estates matter more than the state does: a register
 * entry naming Laverton or Dandenong is worth more than one naming Victoria.
 */
export const GEOGRAPHY_GROUPS: GeographyGroup[] = [
  {
    label: "Victoria",
    note: "The state, plus the industrial suburbs and regional centres by name",
    terms: [
      "victoria",
      "geelong",
      "melbourne",
      "ballarat",
      "bendigo",
      "hume",
      "melton",
      "brimbank",
      "laverton",
      "altona",
      "werribee",
      "portland",
      "sunshine",
      "hallam",
      "yarraville",
      "corio",
      "dandenong",
      "shepparton",
      "traralgon",
    ],
  },
  {
    label: "New South Wales",
    note: "Covered at state and metropolitan level only, for now",
    terms: ["nsw", "new south wales", "sydney"],
  },
  {
    label: "Queensland",
    note: "The state, Brisbane, the regional industrial centres, and the freight and manufacturing suburbs by name",
    terms: [
      "queensland",
      "qld",
      "brisbane",
      "ipswich",
      "toowoomba",
      "gold coast",
      "townsville",
      "rockhampton",
      "gladstone",
      "mackay",
      "bundaberg",
      "cairns",
      /* The estates, which is where the work actually is. Yatala and Crestmead
         sit on the Brisbane to Gold Coast freight corridor, Wacol and Darra are
         the western manufacturing belt, Eagle Farm and Pinkenba are the port.
         An entry naming one of these is worth more than one naming Queensland.

         Sunshine Coast is deliberately absent. Sunshine is already a Victorian
         term above and the scan tests substrings, so every Sunshine Coast
         notice would have been filed under Victoria. The city is not industrial
         enough to be worth untangling that for. */
      "yatala",
      "crestmead",
      "wacol",
      "darra",
      "acacia ridge",
      "eagle farm",
      "pinkenba",
      "hemmant",
      "narangba",
    ],
  },
  {
    label: "The rest of Australia",
    note: "Australia wide, Victoria first. The filter Bianca signed off says the whole country, and this group is what makes that true",
    /*
     * WHY THIS GROUP EXISTS.
     *
     * The three groups above were the whole list, so the place test read "no
     * Victorian, NSW or Queensland locality named" and threw the item out. That
     * is not the signed off filter. Filter two is Australia wide, Victoria
     * first, and for weeks the tool was quietly enforcing something narrower.
     *
     * The cost was measurable. One week of Google News carried a transport
     * operator buying the country's first solar powered refrigeration unit,
     * cut for naming no east coast city. Every genuine Western Australian and
     * South Australian industrial was going the same way.
     *
     * Victoria first is still true and still matters. It lives in the ranking
     * rather than in the filter, which is where a preference belongs. A filter
     * decides what we are allowed to see. A ranking decides what we look at
     * first. Confusing the two is what lost us the items above.
     */
    /*
     * THE WORDS AUSTRALIA AND AUSTRALIAN ARE DELIBERATELY NOT HERE.
     *
     * They were, for about an hour, and the result was a 16 row morning turning
     * into 81 rows of Finnish Metso, a Russian plant, the Trump administration,
     * Rotork plc at UK Companies House and nine lithium explorers. Every one of
     * them mentions Australia once and none of them is an Australian industrial
     * business.
     *
     * A country name in a sentence says what the sentence is about, not where
     * the company is. A state, a city or an industrial suburb says where the
     * company is. So the group below is every state and territory and the
     * places inside them, which is genuinely Australia wide, and the bare
     * country name stays out.
     */
    terms: [
      "western australia",
      "south australia",
      "northern territory",
      "tasmania",
      "canberra",
      /*
       * "act" is NOT in this list and must never be.
       *
       * The place test is a substring match, so the three letters a c t match
       * manufACTuring, contrACT and transACTion, which is to say almost every
       * industrial article ever written. Adding it turned a sixteen row morning
       * into seventy one rows of Finnish Metso, a Moroccan fertiliser group and
       * the Trump administration. Two letter and three letter abbreviations are
       * only safe here when they cannot appear inside an ordinary word.
       */
      "perth",
      "adelaide",
      "darwin",
      "hobart",
      "launceston",
      "kwinana",
      "welshpool",
      "canning vale",
      "bibra lake",
      "henderson",
      "wingfield",
      "regency park",
      "lonsdale",
      "edinburgh park",
      "whyalla",
      "port pirie",
      "burnie",
      "devonport",
    ],
  },
];

export const GEOGRAPHY_TERMS: string[] = GEOGRAPHY_GROUPS.flatMap(
  (g) => g.terms,
);

/**
 * A place name as a person would write it. The naive fix here was to uppercase
 * the first letter of whatever matched, which printed Nsw and New south wales on
 * the feed and made a real register entry look machine generated.
 *
 * The abbreviations need the map because no rule produces them. Everything else
 * is title cased word by word, which is what Queensland forced: the first
 * version capitalised the first letter of the whole string and printed Gold
 * coast, Eagle farm and Acacia ridge.
 */
const PLACE_LABEL: Record<string, string> = {
  nsw: "NSW",
  qld: "QLD",
  "new south wales": "New South Wales",
  /* Used only where a known national operator stood in for a locality. */
  australia: "Australia",
};

export function placeLabel(hit: string): string {
  const known = PLACE_LABEL[hit];
  if (known) return known;
  return hit
    .split(" ")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(" ");
}
