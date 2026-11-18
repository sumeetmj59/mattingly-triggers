import { NextResponse } from "next/server";
import { runScan } from "@/lib/scan";
import { worthAlerting } from "@/lib/qualify";
import { weeklyThree } from "@/lib/teams";
import { notifyKey, recordSent, sentWithin } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * THE WEEKLY THREE.
 *
 * Monday morning. The three strongest things of the last week, ranked, in one
 * post.
 *
 * It deliberately does NOT exclude what the daily alerts already sent. A
 * company worth interrupting somebody for on Wednesday is still one of the
 * three best things that happened that week on Monday, and a round up that
 * silently omitted the best item because it had been mentioned once would be
 * a worse summary. The daily alert is "look at this now". The weekly is "here
 * is where the week landed". Different jobs.
 *
 * What it does track is whether it has sent this particular weekly slot
 * before, so a retry or a double fire cannot post the same three twice.
 *
 * When nothing clears the bar it still posts, saying so and saying how much
 * was read. Silence reads as broken, and a tool believed to be broken is
 * ignored on the week it finally matters.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ ok: false, error: "Not authorised" }, { status: 401 });
    }
  }

  const now = new Date().toISOString();

  try {
    const run = await runScan();
    const signals = run.signals ?? [];
    const read = run.results.reduce((n, r) => n + r.scanned, 0);

    const ranked = signals
      .map((s) => ({ s, v: worthAlerting(s, now) }))
      .filter((x) => x.v.worth)
      .sort((a, b) => b.v.rank - a.v.rank)
      .slice(0, 3)
      .map((x) => x.s);

    /* One weekly post per week, whatever happens. The key is the ISO week
       rather than the company, because this is a slot not a finding. */
    const d = new Date(now);
    const week = `WEEKLY:${d.getUTCFullYear()}:${Math.ceil(
      ((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86_400_000 + 1) / 7,
    )}`;
    const already = await sentWithin(6);
    if (already.includes(week)) {
      return NextResponse.json({
        ok: true,
        skipped: "This week's round up has already been posted",
      });
    }

    const posted = await weeklyThree(ranked, now, read);

    if (posted) {
      await recordSent(
        [
          {
            key: week,
            company: ranked.map((s) => s.company).join(", ") || "none",
            type: "WEEKLY",
            publishedAt: now,
            url: "https://mattingly-triggers.vercel.app",
          },
        ],
        "weekly",
      );
    }

    return NextResponse.json({
      ok: true,
      posted,
      count: ranked.length,
      companies: ranked.map((s) => s.company),
      itemsRead: read,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: error instanceof Error ? error.message : "Weekly failed" },
      { status: 500 },
    );
  }
}
