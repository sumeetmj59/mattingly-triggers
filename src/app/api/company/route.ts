import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * THE COMPANY LOOKUP.
 *
 * What a register can tell us about a company, and nothing else.
 *
 * This calls the Australian Business Register, which is the Commonwealth's own
 * record and is free. It returns the ABN, the ACN, the legal name, every
 * registered trading and business name, the entity type, whether GST is
 * registered and from when, and the state and postcode of the registered
 * address. All of that is a fact somebody filed, and all of it is quotable on a
 * call without a caveat.
 *
 * WHAT IT CANNOT TELL US, AND WHY THE PAGE SAYS SO.
 *
 * Revenue, headcount, ownership and contact details are not on this register.
 * For an Australian proprietary company they are not on any public register at
 * all, because a small proprietary company does not lodge financial reports
 * with ASIC. Any product that shows you a revenue figure for a private
 * Australian manufacturer either bought it from a data broker who estimated it,
 * or estimated it themselves. We do neither, and the detail page says the words
 * "not on any public register" rather than showing a number nobody can defend.
 *
 * THE KEY.
 *
 * The ABR needs a free GUID, registered at abr.business.gov.au/Tools/WebServices.
 * It goes in ABR_GUID. Without it this route answers honestly rather than
 * failing, so the page renders and tells you what to do about it.
 */

const ABR = "https://abr.business.gov.au/json";

/** The ABR's json endpoints answer with callback({...}). Unwrap it. */
function unwrap(text: string): unknown {
  const start = text.indexOf("(");
  const end = text.lastIndexOf(")");
  if (start === -1 || end === -1) return JSON.parse(text);
  return JSON.parse(text.slice(start + 1, end));
}

interface AbrName {
  Abn?: string;
  AbnStatus?: string;
  IsCurrent?: boolean;
  Name?: string;
  NameType?: string;
  State?: string;
  Postcode?: string;
  Score?: number;
}

interface AbrDetails {
  Abn?: string;
  AbnStatus?: string;
  AbnStatusEffectiveFrom?: string;
  Acn?: string;
  AddressDate?: string;
  AddressPostcode?: string;
  AddressState?: string;
  BusinessName?: string[];
  EntityName?: string;
  EntityTypeCode?: string;
  EntityTypeName?: string;
  Gst?: string;
  Message?: string;
  TradingName?: string[];
}

export interface CompanyRecord {
  abn: string | null;
  acn: string | null;
  legalName: string | null;
  tradingNames: string[];
  entityType: string | null;
  abnStatus: string | null;
  abnFrom: string | null;
  gstFrom: string | null;
  state: string | null;
  postcode: string | null;
  /** How sure we are this is the same company, and why. */
  matchNote: string;
  registerUrl: string | null;
}

/**
 * A company name from a headline is not a legal name. "Visy" is a headline,
 * "Pratt Consolidated Holdings Pty Ltd" is the register. Strip the suffixes and
 * the punctuation before searching, or the register returns nothing for a name
 * that plainly exists.
 */
function searchable(name: string): string {
  return name
    .replace(/\b(pty|ltd|limited|group|holdings|australia|au)\b/gi, " ")
    .replace(/[^a-z0-9 ]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = (searchParams.get("name") ?? "").trim();
  const guid = process.env.ABR_GUID;

  if (!name) {
    return NextResponse.json({ ok: false, reason: "no name given" });
  }

  if (!guid) {
    return NextResponse.json({
      ok: false,
      reason: "not configured",
      note: "The Australian Business Register needs a free GUID. Register one at abr.business.gov.au/Tools/WebServices and put it in ABR_GUID.",
    });
  }

  try {
    const q = searchable(name) || name;
    const res = await fetch(
      `${ABR}/MatchingNames.aspx?name=${encodeURIComponent(q)}&guid=${guid}&maxResults=10`,
      { headers: { accept: "application/json" }, cache: "no-store" },
    );
    if (!res.ok) throw new Error(`The register answered ${res.status}`);

    const body = unwrap(await res.text()) as { Names?: AbrName[] };
    const names = (body.Names ?? []).filter((n) => n.IsCurrent !== false);

    if (!names.length) {
      return NextResponse.json({
        ok: true,
        record: null,
        note: `No current entry on the Australian Business Register for "${q}". The name in the article may be a trading name that was never registered, or the article may have shortened it.`,
      });
    }

    /* The register's own score, then prefer an entity in a state we sell into,
       because a same named company in Perth is a different company. */
    const OURS = ["VIC", "NSW", "QLD"];
    const best =
      names.find((n) => n.State && OURS.includes(n.State)) ?? names[0];

    if (!best.Abn) {
      return NextResponse.json({ ok: true, record: null, note: "" });
    }

    const dRes = await fetch(
      `${ABR}/AbnDetails.aspx?abn=${best.Abn}&guid=${guid}`,
      { headers: { accept: "application/json" }, cache: "no-store" },
    );
    const d = unwrap(await dRes.text()) as AbrDetails;

    const record: CompanyRecord = {
      abn: d.Abn ?? best.Abn ?? null,
      acn: d.Acn || null,
      legalName: d.EntityName ?? best.Name ?? null,
      tradingNames: [...(d.BusinessName ?? []), ...(d.TradingName ?? [])].filter(
        Boolean,
      ),
      entityType: d.EntityTypeName ?? null,
      abnStatus: d.AbnStatus ?? null,
      abnFrom: d.AbnStatusEffectiveFrom ?? null,
      gstFrom: d.Gst ?? null,
      state: d.AddressState ?? best.State ?? null,
      postcode: d.AddressPostcode ?? best.Postcode ?? null,
      matchNote:
        names.length > 1
          ? `Matched "${q}" against ${names.length} current entries and took the ${
              best.State && OURS.includes(best.State)
                ? `one registered in ${best.State}`
                : "closest name"
            }. Worth checking before you quote the ABN on a call.`
          : `One current entry on the register matched "${q}".`,
      registerUrl: d.Abn
        ? `https://abr.business.gov.au/ABN/View?abn=${d.Abn}`
        : null,
    };

    return NextResponse.json({ ok: true, record, note: "" });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      reason: error instanceof Error ? error.message : "The lookup failed",
    });
  }
}
