import { NextResponse } from "next/server";
import { PULLS } from "@/lib/scan";
import { SOURCES } from "@/lib/sources";
import type { SourceId } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * IS THIS ACTUALLY LIVE.
 *
 * The hardest question to answer about a tool like this, and the one that has
 * to be answered before anybody demos it, is whether it is really going out to
 * the registers every morning or quietly replaying something it read once.
 * Counts do not settle it. Two runs an hour apart returning 859 items both
 * times proves nothing, because a cache would do exactly that.
 *
 * What settles it is identity. This route reads all six sources raw, before any
 * filter touches them, and reports per source: how many items came back, the
 * newest and oldest publication date in them, a fingerprint of the exact set of
 * item urls, and the three most recent headlines in full.
 *
 * Run it today and run it tomorrow. If the fingerprint is identical and the
 * newest date has not moved, the registers published nothing and we can say so
 * with a straight face. If the fingerprint changes, the tool is reading new
 * material. Either way the answer is checkable by somebody who does not trust
 * us, which is the only kind of answer worth giving Bianca.
 *
 * It deliberately does not filter. A filter bug could hide a working feed, and
 * this question is about the feed.
 */

/** Stable over the set, blind to order, so two reads of the same page match. */
function fingerprint(urls: string[]): string {
  let h = 0x811c9dc5;
  for (const u of [...urls].sort()) {
    for (let i = 0; i < u.length; i += 1) {
      h ^= u.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
  }
  return h.toString(36);
}

export async function GET(req: Request) {
  const at = new Date().toISOString();

  /*
   * How many headlines to return per source. Three is right for the panel.
   * A larger number is for a stress test, when somebody wants to read
   * everything a register published this week and judge the filter against it
   * by eye rather than by trusting our counts.
   */
  const asked = Number(new URL(req.url).searchParams.get("latest") ?? 3);
  const perSource = Number.isFinite(asked)
    ? Math.min(Math.max(asked, 1), 800)
    : 3;

  const pulses = await Promise.all(
    SOURCES.map(async (meta) => {
      const began = Date.now();
      try {
        const pull = await PULLS[meta.id as SourceId]();
        const items = pull.items ?? [];
        const dates = items
          .map((i) => Date.parse(i.publishedAt))
          .filter((n) => Number.isFinite(n))
          .sort((a, b) => b - a);

        return {
          id: meta.id,
          name: meta.name,
          host: meta.host,
          live: pull.live !== false,
          ok: pull.ok !== false,
          note: pull.note ?? null,
          ms: Date.now() - began,
          read: items.length,
          newest: dates.length ? new Date(dates[0]).toISOString() : null,
          oldest: dates.length
            ? new Date(dates[dates.length - 1]).toISOString()
            : null,
          fingerprint: fingerprint(items.map((i) => i.url)),
          latest: items
            .slice()
            .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))
            .slice(0, perSource)
            .map((i) => ({
              title: i.title.slice(0, 140),
              publishedAt: i.publishedAt,
              url: i.url,
            })),
        };
      } catch (e) {
        return {
          id: meta.id,
          name: meta.name,
          host: meta.host,
          live: false,
          ok: false,
          note: e instanceof Error ? e.message : "Threw during read",
          ms: Date.now() - began,
          read: 0,
          newest: null,
          oldest: null,
          fingerprint: "",
          latest: [],
        };
      }
    }),
  );

  const totalRead = pulses.reduce((n, p) => n + p.read, 0);

  return NextResponse.json({
    at,
    totalRead,
    /* One number over the whole morning. If this is the same two days running,
       nothing anywhere published anything, which is worth knowing by itself. */
    fingerprint: fingerprint(pulses.map((p) => `${p.id}:${p.fingerprint}`)),
    sources: pulses,
  });
}
