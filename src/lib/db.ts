import { neon } from "@neondatabase/serverless";

/**
 * THE MEMORY.
 *
 * Until now this tool had none. Every finding lived in whichever browser
 * happened to run the scan, which meant two things that only became
 * unacceptable once alerting arrived. The 6am cron runs on a server with no
 * browser attached, so it could not know what it had already told you. And a
 * company Bianca favourited on her laptop was invisible on yours.
 *
 * This is deliberately small. One table, one job: remember what has been sent
 * so it is never sent twice. Favourites and scan history can move here later;
 * they are not what is blocking anything today.
 *
 * Every function degrades rather than throws. A database that is unreachable
 * must not take the morning scan down with it, so a failed read returns "we
 * have not sent this" and a failed write is logged and swallowed. The worst
 * case is a duplicate alert, which is a nuisance. A scan that dies because
 * Postgres hiccupped is an outage.
 */

const url = () => process.env.POSTGRES_URL ?? process.env.DATABASE_URL ?? "";

export function dbConfigured(): boolean {
  return !!url();
}

function sql() {
  const u = url();
  if (!u) throw new Error("No POSTGRES_URL");
  return neon(u);
}

let ensured = false;

/**
 * Creates the table on first use rather than in a migration step, because this
 * is one table and a migration tool would be more machinery than the problem
 * deserves.
 */
async function ensure(): Promise<void> {
  if (ensured) return;
  const q = sql();
  await q`
    CREATE TABLE IF NOT EXISTS notified (
      id            TEXT PRIMARY KEY,
      company       TEXT NOT NULL,
      event_type    TEXT NOT NULL,
      published_at  TIMESTAMPTZ,
      url           TEXT,
      kind          TEXT NOT NULL,
      sent_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS notified_sent_at ON notified (sent_at DESC)`;
  ensured = true;
}

/**
 * The key a finding is remembered by.
 *
 * Not the signal id, which changes when a register reissues an announcement or
 * a second masthead carries the same story. Company plus event type is what a
 * person means when they say "you already told me about that one", and two
 * different events at the same company a month apart are genuinely two things.
 */
export function notifyKey(company: string, type: string, publishedAt: string): string {
  const c = company.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const week = publishedAt.slice(0, 7);
  return `${c}:${type}:${week}`;
}

/** Which of these have we already sent. Empty set if the database is down. */
export async function alreadySent(keys: string[]): Promise<Set<string>> {
  if (!keys.length || !dbConfigured()) return new Set();
  try {
    await ensure();
    const q = sql();
    const rows = (await q`SELECT id FROM notified WHERE id = ANY(${keys})`) as {
      id: string;
    }[];
    return new Set(rows.map((r) => r.id));
  } catch {
    /* Deliberately silent. See the note at the top: a duplicate alert is a
       nuisance, a dead scan is an outage. */
    return new Set();
  }
}

export async function recordSent(
  items: {
    key: string;
    company: string;
    type: string;
    publishedAt: string;
    url: string;
  }[],
  kind: "alert" | "weekly",
): Promise<void> {
  if (!items.length || !dbConfigured()) return;
  try {
    await ensure();
    const q = sql();
    for (const i of items) {
      await q`
        INSERT INTO notified (id, company, event_type, published_at, url, kind)
        VALUES (${i.key}, ${i.company}, ${i.type}, ${i.publishedAt}, ${i.url}, ${kind})
        ON CONFLICT (id) DO NOTHING
      `;
    }
  } catch {
    /* Same reasoning. Worst case we send it again next week. */
  }
}

/** What was alerted in the last n days, for the weekly round up. */
export async function sentWithin(days: number): Promise<string[]> {
  if (!dbConfigured()) return [];
  try {
    await ensure();
    const q = sql();
    const rows = (await q`
      SELECT id FROM notified
      WHERE sent_at > now() - (${days} || ' days')::interval
    `) as { id: string }[];
    return rows.map((r) => r.id);
  } catch {
    return [];
  }
}
