import { NextResponse } from "next/server";
import { runScan } from "@/lib/scan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * THE SCAN, ON DEMAND.
 *
 * The cron endpoint next door runs the same job on a schedule and is protected
 * by a secret. This one exists so the console at /scan can run a real scan when
 * somebody presses the button, rather than animating a result it already had.
 *
 * That distinction was the single biggest thing wrong with the first build. The
 * console showed 1368 items read and 5 signals found without contacting a single
 * source, which meant it would have shown the same numbers every morning for a
 * year. Everything here now comes back from the network or does not come back.
 */
export async function POST() {
  const started = new Date();

  try {
    const run = await runScan();
    return NextResponse.json({ ok: true, run });
  } catch (error) {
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
