import { NextResponse } from "next/server";
import { runScan } from "@/lib/scan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * THE DAILY SCAN ENDPOINT.
 *
 * Vercel cron calls this once a day. vercel.json holds the schedule as
 * 0 20 * * *, which is 20:00 UTC, which is 6:00am Australian Eastern Standard
 * Time. When daylight saving starts in October the schedule becomes 0 19 * * *
 * and that is the only change required.
 *
 * Vercel signs cron requests with CRON_SECRET when the variable is set. The
 * guard below is skipped in local development so the endpoint can be hit by
 * hand while wiring the adapters.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;

  if (secret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json(
        { ok: false, error: "Not authorised" },
        { status: 401 },
      );
    }
  }

  const started = new Date();

  try {
    const run = await runScan();
    return NextResponse.json({
      ok: true,
      startedAt: started.toISOString(),
      finishedAt: new Date().toISOString(),
      run,
    });
  } catch (error) {
    /* A failed scan is a real event and has to be visible, not swallowed.
       Once alerting is wired this is where the failure notice is sent. */
    return NextResponse.json(
      {
        ok: false,
        startedAt: started.toISOString(),
        error: error instanceof Error ? error.message : "Scan failed",
      },
      { status: 500 },
    );
  }
}
