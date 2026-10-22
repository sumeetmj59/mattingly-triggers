import type { SizeBand, SizeRead } from "./types";

/**
 * HOW BIG IS THIS COMPANY.
 *
 * Filter 1 on the signed off deck is revenue $50M to $500M, and until now
 * nothing in the tool tested it. Wesfarmers, Danone, Anglo American and bp all
 * reached the feed because no part of the pipeline had any idea how big they
 * were.
 *
 * The honest position on private company revenue in Australia is that it mostly
 * does not exist in public. A small proprietary company lodges no financial
 * reports with ASIC, so there is no figure to look up, and any product showing
 * you one has either bought an estimate or invented it.
 *
 * There is exactly one free, official, per company revenue figure, and this is
 * it. The ATO is required to publish the name, ABN and total income of every
 * corporate tax entity above a threshold, and since the 2022-23 year that
 * threshold is $100m of total income for Australian owned private companies.
 * The 2023-24 file holds 4,198 entities, 3,168 of them between $100m and $500m,
 * which is the upper half of our band almost exactly.
 *
 * What this can and cannot say, stated plainly because the column has to mean
 * one thing:
 *
 *   In band      the ATO published a figure and it sits inside $50M to $500M
 *   Too big      the ATO published a figure above $500M
 *   Not published no entry, so either under $100m or not an Australian taxpayer
 *
 * Not published is the common case and it is not a failure. Most of the band we
 * sell into sits under the publication threshold. What the column does deliver
 * is the thing that was actually broken: it names the companies that are far
 * too large, every time, from a government file rather than a guess.
 *
 * Total income is not revenue. It is the ATO's gross income measure and it runs
 * higher than a turnover figure for some structures. It is the closest public
 * number there is, and the interface says which it is rather than relabelling
 * it as revenue.
 */

/**
 * The 2023-24 file. Published October 2025, CC BY 3.0 AU.
 * The ATO republishes annually, so this URL moves once a year.
 */
const ATO_URL =
  "https://data.gov.au/data/dataset/c2524c87-cea4-4636-acac-599a82048a26/resource/491b366b-aa6f-4b1c-b39d-cebaeeb6f874/download/2023-24-corporate-report-of-entity-tax-information.xlsx";

const ATO_YEAR = "2023-24";

/** Our band, in dollars. */
const FLOOR = 50_000_000;
const CEILING = 500_000_000;

interface Entry {
  name: string;
  abn: string;
  income: number;
}

interface Index {
  byName: Map<string, Entry>;
  byAbn: Map<string, Entry>;
  count: number;
}

/**
 * The legal tail that differs between registers.
 *
 * ACCC files a party as SCHMITZ CARGOBULL VICTORIA HOLDING PTY LTD, the ATO
 * files the same company with or without the LTD, and a headline calls it
 * Schmitz Cargobull. Only the suffixes come off. Words like GROUP and HOLDINGS
 * stay, because stripping those collides two genuinely different companies far
 * more often than it joins one.
 */
const TAIL =
  /\b(PTY|PTY\.|LTD|LTD\.|LIMITED|PROPRIETARY|INCORPORATED|INC|NL|CO|COMPANY)\b/g;

export function normaliseName(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/^THE TRUSTEE FOR\s+/, "")
    .replace(/[^A-Z0-9 &]/g, " ")
    .replace(TAIL, " ")
    .replace(/\s+/g, " ")
    .trim();
}

let cache: Index | null = null;
let inflight: Promise<Index | null> | null = null;
let loadedAt = 0;

/** A day. The file changes once a year, so this is generous and still correct. */
const TTL_MS = 24 * 60 * 60 * 1000;

async function build(): Promise<Index | null> {
  try {
    const res = await fetch(ATO_URL, { cache: "no-store" });
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());

    /*
     * Required here rather than at the top of the file, and that is not style.
     * SheetJS replaces the global URL object when it loads, and a fetch issued
     * afterwards in the same process throws "URL is not a constructor". Loading
     * it after the download is the whole fix.
     */
    const XLSX = (await import("xlsx")).default ?? (await import("xlsx"));
    const wb = XLSX.read(buf, { type: "buffer" });
    const sheet = wb.Sheets["Income tax details"] ?? wb.Sheets[wb.SheetNames[0]];
    if (!sheet) return null;

    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      blankrows: false,
    }) as unknown[][];
    if (!rows.length) return null;

    const head = (rows[0] ?? []).map((c) => String(c).toLowerCase());
    const iName = head.findIndex((c) => c.includes("name"));
    const iAbn = head.findIndex((c) => c.includes("abn"));
    const iInc = head.findIndex((c) => c.includes("total income"));
    if (iName < 0 || iInc < 0) return null;

    const byName = new Map<string, Entry>();
    const byAbn = new Map<string, Entry>();

    for (const r of rows.slice(1)) {
      const name = String(r[iName] ?? "").trim();
      const income = Number(r[iInc]);
      if (!name || !Number.isFinite(income)) continue;
      const abn = String(r[iAbn] ?? "").replace(/\D/g, "");
      const entry: Entry = { name, abn, income };

      const key = normaliseName(name);
      /* Where two entities normalise to the same key, keep the larger. The
         point of this column is catching companies that are too big, so the
         conservative answer is the bigger one. */
      const held = byName.get(key);
      if (!held || income > held.income) byName.set(key, entry);
      if (abn) byAbn.set(abn, entry);
    }

    return { byName, byAbn, count: byName.size };
  } catch {
    /* The register not answering is not a reason for the scan to fail. Every
       row simply reads Not published, which is what it read before this
       existed. */
    return null;
  }
}

export async function loadSizes(): Promise<Index | null> {
  if (cache && Date.now() - loadedAt < TTL_MS) return cache;
  if (inflight) return inflight;
  inflight = build().then((idx) => {
    if (idx) {
      cache = idx;
      loadedAt = Date.now();
    }
    inflight = null;
    return idx;
  });
  return inflight;
}

function bandOf(income: number): SizeBand {
  if (income > CEILING) return "too big";
  if (income >= FLOOR) return "in band";
  /* Cannot happen against this file, whose floor is $100m, but the band is
     declared against our filter rather than against the file. */
  return "too small";
}

/** What we can say about one company. Null when the file could not be read. */
export function sizeFor(index: Index | null, company: string, abn?: string): SizeRead {
  if (!index) return { band: "unknown", basis: "no file" };

  if (abn) {
    const hit = index.byAbn.get(abn.replace(/\D/g, ""));
    if (hit) {
      return {
        band: bandOf(hit.income),
        income: hit.income,
        year: ATO_YEAR,
        matchedName: hit.name,
        basis: "abn",
      };
    }
  }

  const key = normaliseName(company);
  if (key.length < 4) return { band: "unknown", basis: "no match" };

  const hit = index.byName.get(key);
  if (!hit) return { band: "unknown", basis: "no match" };

  return {
    band: bandOf(hit.income),
    income: hit.income,
    year: ATO_YEAR,
    matchedName: hit.name,
    basis: "name",
  };
}

/** Short form for the column. $187m, $1.2bn. */
export function shortIncome(n: number): string {
  if (n >= 1e9) {
    const v = n / 1e9;
    return `$${v >= 10 ? Math.round(v) : v.toFixed(1).replace(/\.0$/, "")}bn`;
  }
  return `$${Math.round(n / 1e6)}m`;
}
