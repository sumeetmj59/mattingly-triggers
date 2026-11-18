/**
 * DOES THE LINK GO WHERE WE SAY IT GOES.
 *
 * This lived inside the /api/verify route until the alerting cron needed it
 * too. The cron called the route over HTTP, the middleware refused it because
 * a cron job has no sign in cookie, and every single candidate failed the
 * check. Eight out of eight, which is what a systemic fault looks like rather
 * than a bad morning.
 *
 * The gate was right. Calling our own API over the network from inside our own
 * server was the mistake. It is a function now, called directly by both, and
 * the route is a thin wrapper over it.
 */

export interface LinkCheck {
  ok: boolean;
  status: number;
  finalUrl: string;
  redirected: boolean;
  /** Landed back on a Google redirect we could not follow through. */
  stillOnWrapper: boolean;
  title: string | null;
  /** null where we never reached the page, which is not the same as absent. */
  companyNamed: boolean | null;
  tokensWanted: string[];
  tokensFound: string[];
  words: number;
  excerpt: string;
  reason?: string;
}

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124 Safari/537.36";

/** Strips the legal tail so BHP GROUP LIMITED matches BHP Group on a page. */
function tokens(company: string): string[] {
  return company
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 2 &&
        ![
          "PTY", "LTD", "LIMITED", "THE", "AND", "FOR", "GROUP", "HOLDINGS",
          "HOLDING", "AUSTRALIA", "AUSTRALIAN", "COMPANY", "TRUSTEE",
        ].includes(w),
    );
}

function textOf(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ");
}

const EMPTY = (reason: string): LinkCheck => ({
  ok: false,
  status: 0,
  finalUrl: "",
  redirected: false,
  stillOnWrapper: false,
  title: null,
  companyNamed: null,
  tokensWanted: [],
  tokensFound: [],
  words: 0,
  excerpt: "",
  reason,
});

export async function checkLink(url: string, company: string): Promise<LinkCheck> {
  if (!/^https?:\/\//i.test(url)) return EMPTY("Not a web address");

  const control = new AbortController();
  const bail = setTimeout(() => control.abort(), 14_000);

  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: control.signal,
      headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" },
      cache: "no-store",
    });

    const html = await res.text();
    const text = textOf(html);
    const title =
      /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim().slice(0, 180) ?? null;

    /* Landing anywhere on news.google.com means the redirect did not resolve.
       There is no path worth inspecting, and the answer is unknown rather
       than absent. */
    const landed = new URL(res.url || url);
    const wrapper = landed.hostname.endsWith("news.google.com");

    const want = tokens(company);
    const upper = text.toUpperCase();
    const hits = want.filter((w) => upper.includes(w));

    return {
      ok: res.ok,
      status: res.status,
      finalUrl: res.url || url,
      redirected: (res.url || url) !== url,
      stillOnWrapper: wrapper,
      title,
      companyNamed: wrapper
        ? null
        : want.length > 0 && hits.length >= Math.ceil(want.length / 2),
      tokensWanted: want,
      tokensFound: hits,
      words: text.split(" ").length,
      excerpt: text.slice(0, 400),
    };
  } catch (e) {
    return EMPTY(
      e instanceof Error && e.name === "AbortError"
        ? "Timed out after fourteen seconds"
        : "Could not be reached",
    );
  } finally {
    clearTimeout(bail);
  }
}
