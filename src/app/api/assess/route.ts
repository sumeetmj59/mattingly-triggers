import { NextResponse } from "next/server";
import { assess } from "@/lib/scan";
import type { RawItem } from "@/lib/sources";
import type { SourceId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * WHY DID YOU THROW THAT ONE OUT.
 *
 * The question a partner asks the moment they find something the tool missed,
 * and until now the only answer was to read the filter code. Paste a headline
 * in here and it returns the exact verdict the scan would reach, with the
 * reason and the bucket, without running a scan.
 *
 * It exists because of a real miss. Bianca set a test: something published in
 * the Australian market in the last few days that the tool should have caught.
 * Google News carried seven genuine Australian corporate events in our
 * industries that week and the scan kept two. Working out why the other five
 * were dropped meant reading the pipeline by hand, which is not a thing anyone
 * should have to do twice.
 */

export async function POST(req: Request) {
  let body: { title?: string; body?: string; source?: SourceId; anzsic?: string[] };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  const item: RawItem = {
    sourceId: (body.source ?? "news") as SourceId,
    title: body.title ?? "",
    body: body.body ?? body.title ?? "",
    url: "https://example.invalid/assess",
    publishedAt: new Date().toISOString(),
    anzsic: body.anzsic,
  };

  const verdict = assess(item);

  return NextResponse.json({
    title: item.title,
    kept: verdict.keep,
    bucket: verdict.bucket ?? null,
    reason: verdict.reason,
    confidence: verdict.confidence ?? null,
    sector: verdict.subCategory ?? null,
    place: verdict.place ?? null,
    trigger: verdict.trigger ?? null,
  });
}
