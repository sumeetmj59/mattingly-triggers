import { NextResponse } from "next/server";
import { checkLink } from "@/lib/checklink";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * The browser's way in to the link check.
 *
 * All the work is in lib/checklink.ts, because the alerting cron needs the
 * same check and cannot call this route: the middleware refuses anything
 * without a sign in cookie, and a cron has none. That is the gate working
 * correctly. Calling our own API over the network from inside our own server
 * was the mistake, and it silently failed every candidate for an afternoon.
 */
export async function POST(req: Request) {
  let body: { url?: string; company?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  return NextResponse.json(await checkLink(body.url ?? "", body.company ?? ""));
}
