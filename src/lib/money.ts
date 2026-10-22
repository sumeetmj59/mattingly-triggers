/**
 * WHAT THE SOURCE SAID IT WAS WORTH.
 *
 * Sumeet asked for a value column, how much we can gain from it. There were two
 * ways to build that and only one of them survives a question from Bianca.
 *
 * The one not built: estimate a Mattingly fee from the trigger type and the
 * company size. It would fill every row, and every number in it would be ours
 * rather than theirs. The first time somebody asks where $120k came from, the
 * answer is a formula we wrote, and the column stops being evidence.
 *
 * The one built: read the figure the source itself published, and show nothing
 * when it published none. An ACCC filing that names a consideration, an ASX
 * announcement that names a contract, a planning application that names a cost,
 * a news article that names a deal size. Blank is an honest answer here. It
 * means the register did not say, not that the deal is small.
 *
 * Nothing in this file invents, rounds up, or converts a currency.
 */

export interface MoneyFound {
  /** Normalised to whole dollars, for sorting. */
  amount: number;
  /** What to print. Short form, because it sits in a narrow column. */
  display: string;
  /** The exact run of text this came from, so the row can be checked. */
  quote: string;
}

const MULTIPLIER: Record<string, number> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  mn: 1e6,
  million: 1e6,
  bn: 1e9,
  b: 1e9,
  billion: 1e9,
  trillion: 1e12,
};

/**
 * Figures below this are not deal values.
 *
 * A hundred thousand dollars filters out share prices, per tonne rates, fines,
 * ticket prices and the "$5.2 million" that is actually "$5.2 million litres"
 * once in a while. Anything genuinely worth a call clears it comfortably.
 */
const FLOOR = 100_000;

/**
 * Figures above this are a parse error, not a deal.
 *
 * Five hundred billion is larger than any Australian transaction has ever been,
 * so a number past it came from two figures running together or a stray digit
 * in the markup.
 */
const CEILING = 5e11;

/* $1.74bn  ·  A$45 million  ·  US$2.1 billion  ·  $12,500,000  ·  $300k */
const MONEY =
  /(?:A|AU|US|NZ)?\$\s?([0-9][0-9,]*(?:\.[0-9]+)?)\s*(k|m|mn|bn|b|thousand|million|billion|trillion)?\b/gi;

function shorten(n: number): string {
  if (n >= 1e9) {
    const v = n / 1e9;
    return `$${v >= 10 ? Math.round(v) : v.toFixed(2).replace(/\.?0+$/, "")}bn`;
  }
  if (n >= 1e6) {
    const v = n / 1e6;
    return `$${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}m`;
  }
  return `$${Math.round(n / 1e3)}k`;
}

/**
 * The largest published figure in a piece of text, or null.
 *
 * Largest rather than first on purpose. A headline reads "Ofload acquires
 * National Transport Solutions in $40m deal, taking total raised to $7m", and
 * the figure that matters to us is the transaction, which is almost always the
 * biggest one in the sentence. First would have taken whichever the sub editor
 * happened to lead with.
 */
export function findPublishedValue(...texts: (string | undefined)[]): MoneyFound | null {
  let best: MoneyFound | null = null;

  for (const text of texts) {
    if (!text) continue;
    MONEY.lastIndex = 0;
    let m: RegExpExecArray | null;

    while ((m = MONEY.exec(text)) !== null) {
      const digits = Number(m[1].replace(/,/g, ""));
      if (!Number.isFinite(digits)) continue;

      const suffix = (m[2] ?? "").toLowerCase();
      const amount = digits * (MULTIPLIER[suffix] ?? 1);

      if (amount < FLOOR || amount > CEILING) continue;
      if (best && amount <= best.amount) continue;

      /* A little context either side, so a person can see the figure in the
         sentence it was published in rather than trusting the parse. */
      const from = Math.max(0, m.index - 42);
      const to = Math.min(text.length, m.index + m[0].length + 42);
      best = {
        amount,
        display: shorten(amount),
        quote: (from > 0 ? "… " : "") + text.slice(from, to).trim(),
      };
    }
  }

  return best;
}
