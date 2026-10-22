import type { RawItem } from "./sources";
import { clean } from "./rss";

/**
 * PLANNING APPLICATIONS, LIVE, ONCE A KEY EXISTS.
 *
 * PlanningAlerts republishes development applications from 255 Australian
 * councils in one place, which is the only reason this is a single adapter
 * rather than 255 scrapers. A new warehouse, a factory extension or a change of
 * use to industrial is the earliest public sign that a business is growing, and
 * it lands months before any of it reaches the trade press.
 *
 * It is also the only one of the six that names a street address on every row.
 * Everywhere else the locality has to be dug out of prose, so this is the source
 * where the state filter actually works properly.
 *
 * THE KEY.
 * The API is free and the key is a short form at planningalerts.org.au/api/howto.
 * Without it every request answers 401, so this adapter reads
 * PLANNINGALERTS_API_KEY from the environment and, when it is missing, reports
 * exactly that rather than pretending the councils were quiet. Setting the key
 * is the whole job: nothing else here changes.
 */

const BASE = "https://api.planningalerts.org.au/applications.json";

const UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const TIMEOUT_MS = 12_000;

/**
 * WHERE WE LOOK.
 *
 * A radius around a point rather than a council name, because industrial land
 * does not respect a boundary and the councils that matter sit in rings around
 * three cities. Twenty five kilometres from each centre covers the industrial
 * west and north of Melbourne, western Sydney, and the Brisbane corridor out to
 * Ipswich, which is where this kind of client actually builds.
 */
interface Area {
  label: string;
  lat: number;
  lng: number;
  /** Kilometres. The API caps this at 50. */
  radius: number;
}

export const PLANNING_AREAS: Area[] = [
  { label: "Melbourne west and north", lat: -37.78, lng: 144.83, radius: 30 },
  { label: "Melbourne south east", lat: -37.98, lng: 145.22, radius: 25 },
  { label: "Geelong and Corio", lat: -38.11, lng: 144.36, radius: 25 },
  { label: "Western Sydney", lat: -33.82, lng: 150.9, radius: 30 },
  { label: "Newcastle and the Hunter", lat: -32.87, lng: 151.65, radius: 30 },
  { label: "Brisbane and Ipswich", lat: -27.55, lng: 152.9, radius: 35 },
];

export interface PlanningResult {
  ok: boolean;
  items: RawItem[];
  scanned: number;
  note: string;
}

/* ==========================================================================
   THE SHAPE THE API RETURNS
   ========================================================================== */

interface PlanningApplication {
  id?: number;
  council_reference?: string;
  address?: string;
  description?: string;
  info_url?: string;
  date_received?: string;
  date_scraped?: string;
  authority?: { full_name?: string; short_name?: string };
}

interface PlanningRow {
  application?: PlanningApplication;
}

export async function fetchPlanningApplications(): Promise<PlanningResult> {
  const key = process.env.PLANNINGALERTS_API_KEY?.trim();

  if (!key) {
    return {
      ok: false,
      items: [],
      scanned: 0,
      note: "Needs a free API key. One form at planningalerts.org.au/api/howto, then set PLANNINGALERTS_API_KEY",
    };
  }

  const pulled = await Promise.all(
    PLANNING_AREAS.map(async (area) => ({
      area,
      rows: await getArea(area, key),
    })),
  );

  const answered = pulled.filter((p) => p.rows !== null);
  if (!answered.length) {
    return {
      ok: false,
      items: [],
      scanned: 0,
      note: "The API did not answer, or the key was rejected",
    };
  }

  const seen = new Set<string>();
  const items: RawItem[] = [];

  for (const { area, rows } of answered) {
    for (const row of rows ?? []) {
      const app = row.application;
      if (!app) continue;
      /* The rings overlap on purpose so nothing falls between them, which means
         the same application arrives from two areas. The council reference is
         unique within a council and the id is unique across all of them. */
      const key2 = String(app.id ?? `${app.council_reference}|${app.address}`);
      if (seen.has(key2)) continue;
      seen.add(key2);
      const item = toRawItem(app, area.label);
      if (item) items.push(item);
    }
  }

  const failed = PLANNING_AREAS.length - answered.length;

  return {
    ok: failed === 0,
    items,
    scanned: items.length,
    note: failed
      ? `${items.length} read, ${failed} of ${PLANNING_AREAS.length} areas failed`
      : `${items.length} read from ${PLANNING_AREAS.length} areas`,
  };
}

async function getArea(
  area: Area,
  key: string,
): Promise<PlanningRow[] | null> {
  const url =
    `${BASE}?key=${encodeURIComponent(key)}` +
    `&lat=${area.lat}&lng=${area.lng}&radius=${area.radius * 1000}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    const json: unknown = await res.json();
    return Array.isArray(json) ? (json as PlanningRow[]) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/* ==========================================================================
   ONE APPLICATION, TURNED INTO SOMETHING THE FILTER CAN READ
   ========================================================================== */

/**
 * A planning application describes a building, not an event in a company's life,
 * so the words that prove something happened are not in it. These are the ones
 * that stand in: an application to build a warehouse is an expansion whether or
 * not anybody wrote the word expansion.
 */
const BUILD_WORDS =
  /\b(construct|erect|develop|extension|extend|additions?|new building|new warehouse|new factory|use and development|change of use|subdivi|expand)\b/i;

function toRawItem(app: PlanningApplication, areaLabel: string): RawItem | null {
  const description = clean(app.description ?? "");
  const address = clean(app.address ?? "");
  if (!description || !address) return null;

  const authority = clean(app.authority?.full_name ?? app.authority?.short_name ?? "");

  /* A planning register names an address and a proposal. It does not name the
     company, which is the honest position and the reason nothing here fills the
     company field: the applicant is often a builder or a planning consultant,
     and putting their name on the finding would send the call to the wrong
     firm. The name comes from reading the application. */
  const facts = [
    address ? `Address ${address}` : "",
    authority ? `Council ${authority}` : "",
    app.council_reference ? `Reference ${app.council_reference}` : "",
    `Area ${areaLabel}`,
  ]
    .filter(Boolean)
    .join(". ");

  /* The proposal text is the title, because that is what a person needs to read
     to decide in one second whether this is a shed or a distribution centre. */
  const title = description.length > 160
    ? `${description.slice(0, 157).trim()}...`
    : description;

  return {
    sourceId: "planning",
    title,
    /* The address carries the suburb, which is what the state filter reads, and
       the build words stand in for an event the register never names. */
    body: [facts, description, BUILD_WORDS.test(description) ? "expansion new facility" : ""]
      .filter(Boolean)
      .join(". "),
    url: app.info_url ?? "https://www.planningalerts.org.au/",
    publishedAt: toDate(app.date_received ?? app.date_scraped),
    facts,
  };
}

function toDate(raw: string | undefined): string {
  if (!raw) return new Date().toISOString();
  const t = Date.parse(raw);
  return Number.isNaN(t) ? new Date().toISOString() : new Date(t).toISOString();
}
