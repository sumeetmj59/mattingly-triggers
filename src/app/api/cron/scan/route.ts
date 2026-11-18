import { NextResponse } from "next/server";
import { runScan } from "@/lib/scan";
import { worthAlerting } from "@/lib/qualify";
import { alertOne } from "@/lib/teams";
import { alreadySent, notifyKey, recordSent, dbConfigured } from "@/lib/db";
import { checkLink } from "@/lib/checklink";
import type { Signal } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * THE DAILY SCAN, AND THE ALERT.
 *
 * Runs at 19:00 UTC, which is 6am Melbourne in summer and 5am in winter. See
 * vercel.json for why one schedule cannot hold 6am all year.
 *
 * THE ORDER MATTERS AND IT IS NOT OBVIOUS.
 *
 * Scan, then qualify, then check what was already sent, then verify the link
 * is live, and only then post. Verifying last means we only pay for link
 * checks on things that have already cleared every other bar, which on a
 * normal morning is nought to three items rather than thirty.
 *
 * Nothing here is allowed to take the scan down with it. The scan is the
 * product; the alert is a convenience on top of it. If Teams is unreachable or
 * Postgres is down, the scan still completes and still records, and the only
 * loss is that nobody was told. The reverse, a morning with no scan because a
 * webhook timed out, would be a real outage.
 */

/**
 * Called directly rather than over HTTP.
 *
 * The first version fetched our own /api/verify route. The middleware refused
 * it, correctly, because a cron job carries no sign in cookie, and the result
 * was every single candidate failing the link check. Eight out of eight, which
 * is the shape of a systemic fault rather than a bad morning.
 */
async function linkIsLive(s: Signal): Promise<boolean> {
  const v = await checkLink(s.originalUrl, s.company);
  if (!v.ok) return false;
  /* A Google redirect we could not follow is unknown rather than wrong, and
     unknown is not good enough to interrupt somebody with. */
  if (v.stillOnWrapper) return false;
  return v.companyNamed !== false;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ ok: false, error: "Not authorised" }, { status: 401 });
    }
  }

  const started = new Date();
  const now = started.toISOString();

  try {
    const run = await runScan();
    const signals = run.signals ?? [];

    /* 1. The strict bar. Most mornings this leaves nothing, which is correct. */
    const qualified = signals
      .map((s) => ({ s, v: worthAlerting(s, now) }))
      .filter((x) => x.v.worth)
      .sort((a, b) => b.v.rank - a.v.rank);

    /* 2. Never twice. */
    const keys = qualified.map((x) =>
      notifyKey(x.s.company, x.s.type, x.s.publishedAt),
    );
    const sent = await alreadySent(keys);
    const fresh = qualified.filter(
      (x) => !sent.has(notifyKey(x.s.company, x.s.type, x.s.publishedAt)),
    );

    /* 3. Verify the link on the few that remain, in parallel. */
    const checked = await Promise.all(
      fresh.map(async (x) => ({ ...x, live: await linkIsLive(x.s) })),
    );
    const sendable = checked.filter((x) => x.live);

    /* 4. Post, one card each, strongest first. */
    const posted: string[] = [];
    for (const x of sendable) {
      if (await alertOne(x.s, now)) posted.push(x.s.company);
    }

    if (posted.length) {
      await recordSent(
        sendable
          .filter((x) => posted.includes(x.s.company))
          .map((x) => ({
            key: notifyKey(x.s.company, x.s.type, x.s.publishedAt),
            company: x.s.company,
            type: x.s.type,
            publishedAt: x.s.publishedAt,
            url: x.s.originalUrl,
          })),
        "alert",
      );
    }

    return NextResponse.json({
      ok: true,
      startedAt: now,
      finishedAt: new Date().toISOString(),
      alerting: {
        storage: dbConfigured() ? "on" : "off, repeats are possible",
        teams: process.env.TEAMS_WEBHOOK_URL ? "on" : "off, no webhook set",
        kept: signals.length,
        cleared_the_bar: qualified.length,
        already_sent: qualified.length - fresh.length,
        link_failed: fresh.length - sendable.length,
        /* Everything that passed every test. Reported separately from posted
           so a dry run with no webhook still shows what it would have sent,
           which is the only way to tune the bar without spamming a channel. */
        cleared_everything: sendable.map((x) => x.s.company),
        posted: posted.length,
        companies: posted,
        /* Why each near miss was held, so a quiet week can be explained. */
        held: signals
          .map((s) => ({ s, v: worthAlerting(s, now) }))
          .filter((x) => !x.v.worth)
          .slice(0, 8)
          .map((x) => `${x.s.company}: ${x.v.because}`),
      },
      run,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        startedAt: now,
        error: error instanceof Error ? error.message : "Scan failed",
      },
      { status: 500 },
    );
  }
}
