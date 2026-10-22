import { NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * THE BRIEF, AS A PDF.
 *
 * A real PDF with selectable text, drawn server side, rather than a screenshot
 * of a web page. That distinction is the whole reason this route exists instead
 * of a print stylesheet. Somebody is going to forward this to a partner who
 * will search it for a company name, paste the ABN into a CRM and quote the
 * evidence line in an email. None of that works on an image.
 *
 * The page is deliberately plain. Every line on it came from a register or from
 * a decision a person made in the app, and there is a sources block at the
 * bottom with the URL, so anybody reading it can check the claim themselves
 * rather than taking our word for it.
 */

interface Body {
  title: string;
  subtitle: string;
  /** Ordered blocks. A heading, then its lines. */
  sections: { heading: string; lines: string[] }[];
  footer: string;
}

const PAGE = { w: 595.28, h: 841.89 }; /* A4 portrait, points */
const M = 56; /* margin */

const INK = rgb(0.063, 0.094, 0.125); /* #101820 */
const MUTED = rgb(0.486, 0.467, 0.42); /* #7c776b */
const OLIVE = rgb(0.361, 0.38, 0.196); /* #5c6132 */
const LINE = rgb(0.863, 0.855, 0.816); /* #dcdad0 */

/**
 * Wraps a line to the column width.
 *
 * pdf-lib does not wrap. Without this every evidence quote runs off the right
 * edge of the page and the document is useless, which is worth a helper.
 */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

/** Strips anything the WinAnsi standard fonts cannot draw. */
function safe(s: string): string {
  return s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, ",")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E\n]/g, " ");
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Body;

    const doc = await PDFDocument.create();
    const regular = await doc.embedFont(StandardFonts.Helvetica);
    const bold = await doc.embedFont(StandardFonts.HelveticaBold);
    const col = PAGE.w - M * 2;

    let page = doc.addPage([PAGE.w, PAGE.h]);
    let y = PAGE.h - M;

    /** Adds a page when the next block will not fit, so nothing is clipped. */
    function room(need: number) {
      if (y - need > M + 24) return;
      page = doc.addPage([PAGE.w, PAGE.h]);
      y = PAGE.h - M;
    }

    function text(
      s: string,
      opts: { size: number; font: PDFFont; color: typeof INK; gap?: number },
    ) {
      const lines = wrap(safe(s), opts.font, opts.size, col);
      const lead = opts.size * 1.42;
      room(lines.length * lead);
      for (const l of lines) {
        page.drawText(l, {
          x: M,
          y,
          size: opts.size,
          font: opts.font,
          color: opts.color,
        });
        y -= lead;
      }
      y -= opts.gap ?? 0;
    }

    function rule(gap = 10) {
      room(gap + 6);
      page.drawLine({
        start: { x: M, y: y + 4 },
        end: { x: PAGE.w - M, y: y + 4 },
        thickness: 0.6,
        color: LINE,
      });
      y -= gap;
    }

    /* ------------------------------------------------------------- the head */
    text("MATTINGLY TRIGGERS", {
      size: 8,
      font: bold,
      color: OLIVE,
      gap: 6,
    });
    text(body.title, { size: 20, font: bold, color: INK, gap: 4 });
    text(body.subtitle, { size: 9.5, font: regular, color: MUTED, gap: 8 });
    rule(14);

    /* --------------------------------------------------------- the sections */
    for (const s of body.sections) {
      if (!s.lines.length) continue;
      room(46);
      text(s.heading.toUpperCase(), {
        size: 8,
        font: bold,
        color: OLIVE,
        gap: 4,
      });
      for (const l of s.lines) {
        text(l, { size: 9.5, font: regular, color: INK, gap: 2 });
      }
      y -= 10;
    }

    /* ------------------------------------------------------------ the foot */
    rule(12);
    text(body.footer, { size: 7.5, font: regular, color: MUTED });

    const bytes = await doc.save();
    const name = safe(body.title)
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase();

    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${name || "brief"}.pdf"`,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "The brief failed",
      },
      { status: 500 },
    );
  }
}
