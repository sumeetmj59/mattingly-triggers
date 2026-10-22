import { fmtDayAndDate } from "./format";
import type { Signal } from "./types";

/**
 * THE OPENING LINE.
 *
 * This used to live inside the finding page, which was fine while one screen
 * used it. The weekly digest needs the same sentence against the same company,
 * and two copies of a sentence a partner reads down a phone is exactly the kind
 * of thing that agrees today and disagrees by Christmas. So it lives here once.
 *
 * It is an opening, not a pitch. Every version below states where we saw the
 * event, names the date we saw it, and offers a conversation. Nothing in it
 * claims to know their revenue, their systems or their problem, because no
 * public register told us any of those things.
 */
export function openingFor(s: Signal): string {
  const when = fmtDayAndDate(s.publishedAt);
  const where =
    s.location && !/not stated/i.test(s.location) ? ` in ${s.location}` : "";

  /* A finding that names nobody cannot open with a name, and putting the
     placeholder into a sentence somebody is going to read down a phone would be
     worse than saying plainly that the name is in the article. */
  if (s.companyBasis === "none") {
    return `This item names no company, so there is no opening line to build yet. Open the original, published ${when}, and the name is usually in the first paragraph. Once you have it the angle is the event itself.`;
  }

  switch (s.type) {
    case "DEAL":
      return `I saw on ${when} that ownership at ${s.company}${where} has changed. The first hundred days after a deal is usually when the systems and the reporting get looked at properly, and that is the work we do.`;
    case "PRESSURE":
      return `I saw the notice published on ${when} about ${s.company}${where}. We work with industrial businesses when cash and cost are the live question, and I wanted to offer a conversation rather than a pitch.`;
    case "GROWTH":
      return `I saw on ${when} that ${s.company}${where} is adding capacity. The systems behind that usually get stretched before anybody plans for it, which is the point we tend to be useful.`;
    case "PEOPLE":
      return `I saw on ${when} that ${s.company}${where} has a new person in the seat. New leaders are usually looking for a first win in the first quarter, and we are quick at finding those.`;
  }
}
