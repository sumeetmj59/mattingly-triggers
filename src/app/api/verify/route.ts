import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * DOES THE LINK GO WHERE WE SAY IT GOES.
 *
 * Every row in the report carries a link, and until now nothing had ever
 * followed one. That is a real exposure: the whole argument for this tool is
 * that a person can check it, and a link that four oh fours, or that lands on a
 * Google redirect page, or that opens an article about a different company,
 * destroys that argument faster than a wrong classification would.
 *
 * So the tool checks its own work. This route follows the link the way a
 * browser would, reports where it actually ended up, and says whether the
 * company we named appears anywhere on the page it landed on.
 *
 * What a fail means is deliberately narrow. Not named on the page is a warning,
 * not a verdict: ACCC register pages list parties in a table that is built by
 * script, and some publishers put the company only in an image caption. The
 * route reports what it saw and leaves the judgement to the person, which is
 * the same rule the rest of the product follows.
 */

interface Body {
  url?: string;
  company?: string;
}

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
          "PTY",
          "LTD",
          "LIMITED",
          "THE",
          "AND",
          "FOR",
          "GROUP",
          "HOLDINGS",
          "HOLDING",
          "AUSTRALIA",
          "AUSTRALIAN",
          "COMPANY",
          "TRUSTEE",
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

export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const url = (body.url ?? "").trim();
  if (!/^https?:\/\//i.test(url)) {
    return NextResponse.json(
      { ok: false, reason: "Not a web address" },
      { status: 200 },
    );
  }

  const control = new AbortController();
  const bail = setTimeout(() => control.abort(), 14_000);

  try {
    const res = await fetch(url, {
      redirect: "follow",
      signal: control.signal,
      headers: {
        /* Some publishers serve a consent wall to anything without one. */
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
        accept: "text/html,application/xhtml+xml",
      },
    });

    const html = await res.text();
    const text = textOf(html);
    const title =
      /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]?.trim().slice(0, 180) ??
      null;

    /*
     * Google News links are a redirect wrapper, and when the wrapper cannot
     * resolve it returns its own page rather than an error. Landing back on
     * news.google.com is therefore a failure even though the status is 200,
     * and it has to be called out rather than counted as a pass.
     */
    const landed = new URL(res.url || url);
    const wrapper =
      landed.hostname.endsWith("news.google.com") &&
      !/^\/articles\//.test(landed.pathname) === false;

    const want = tokens(body.company ?? "");
    const upper = text.toUpperCase();
    const hits = want.filter((w) => upper.includes(w));
    const named = want.length > 0 && hits.length >= Math.ceil(want.length / 2);

    return NextResponse.json({
      ok: res.ok,
      status: res.status,
      finalUrl: res.url || url,
      redirected: (res.url || url) !== url,
      stillOnWrapper: wrapper,
      title,
      companyNamed: named,
      tokensWanted: want,
      tokensFound: hits,
      words: text.split(" ").length,
      excerpt: text.slice(0, 400),
    });
  } catch (e) {
    return NextResponse.json({
      ok: false,
      status: 0,
      reason:
        e instanceof Error && e.name === "AbortError"
          ? "Timed out after fourteen seconds"
          : "Could not be reached",
    });
  } finally {
    clearTimeout(bail);
  }
}
