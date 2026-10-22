# Triggers

An internal tool for Mattingly. It reads six Australian public registers every
morning, discards everything that fails five filters, and puts a named person
and a real calendar date against whatever is left.

Built one, pilot. Sample data, six screens, all working.

## Run it in VS Code

You need Node 18.18 or newer. Node 20 or 22 is what this was built on.

```bash
cd mattingly-triggers
npm install
npm run dev
```

Open http://localhost:3000. Pick a name on the sign in screen and the scan
console runs straight away.

Other commands:

```bash
npm run build      # production build, this is what Vercel runs
npm run start      # serve the production build locally
npm run typecheck  # tsc, no emit
npm run lint       # next lint
```

Recommended VS Code extensions: the official Tailwind CSS IntelliSense and
Prettier. Nothing else is required.

## The five screens plus two

| Route        | What it is |
| ------------ | ---------- |
| `/`          | Sign in. Dark, one decorative gradient, the only one in the product. |
| `/scan`      | The scan console. Six source cards, live counters, skippable. |
| `/today`     | The finite daily triage queue. Keyboard driven. Ends on purpose. |
| `/companies` | Found companies, grouped by category, sector, or where it sits. |
| `/archive`   | Everything ever found, with both clocks and the lag on every row. |
| `/digest`    | What goes to the partners on Friday, with the real email preview. |
| `/sources`   | The six registers, their queries, their volumes, their terms. |
| `/alerts`    | Who gets told, how fast, and when the scan runs. |

## The ideas this is built on

**Two clocks, and the gap between them.** Every signal carries `publishedAt`,
which is the source's clock, and `foundAt`, which is ours. The gap is the lag.
It is the entire value of the tool, so it appears on the feed row, in the
detail pane, on every archive line, and as a median at the top of the archive.
If that median ever climbs past a day, something is broken.

**No scoring.** Nothing in this product ranks a company by a number. Two
mechanisms replace it. Freshness says Fresh, Aging or Cold and is a statement
about the clock, not a judgement about the target. Stacked signals is a count
of facts, so three events on one company inside thirty days reads as three
facts rather than a score of eighty seven.

**A name and a date, always.** Claiming a signal requires both. There is no
option for this week, because this week is how a list of good companies quietly
becomes a list of missed ones.

**A feed that ends.** Today shows what this morning's scan found and nothing
else, with a real end of list state at the bottom. An infinite feed trains
people to stop looking. A finite one trains them to clear it.

**Evidence above interpretation.** The verbatim source text sits above our read
of it in every detail pane, with a link to the original. The tool earns trust
rather than asking for it.

**Dismissing is data.** The reason list is fixed and short. Free text cannot be
counted, and a reason that cannot be counted never improves the filters.

## Keyboard, on the Today feed

Single keys, no modifiers.

| Key | Does |
| --- | ---- |
| `j` | Next signal |
| `k` | Previous signal |
| `e` | Send to the Friday digest |
| `/` | Jump to the filter box |

Claim and dismiss open a dialog, because both write a name or a reason and
neither should be a one keystroke mistake.

## The six sources

Build order, and why.

1. **ACCC acquisitions register.** Free email alert, names acquirer and target,
   publishes within one business day. Terms clear. This one goes first.
2. **Trade press.** Seven RSS feeds, four on a shared platform so one parser
   covers those four. PKN Packaging has no working feed, subscribe by hand.
   Terms clear.
3. **ASIC published notices.** External administrator and controller
   appointments, winding up applications, schemes of arrangement. Free search,
   no login, company name and ACN on every notice. Terms clear.
4. **Planning and EPA registers.** PlanningAlerts across 255 councils including
   Greater Geelong, Hume, Melton and Brimbank. Plus NSW major projects, EPA
   Victoria permissions, NSW EPA POEO register. Terms clear.
5. **ASX announcements.** `asx.api.markitdigital.com` with GICS classification
   so the feed can be filtered to Industrials and Capital Goods. Undocumented
   internal API with no SLA, so build the fallback against
   `asx.com.au/asx/v2/statistics/todayAnns.do` which is plain HTML. The old
   `asx.com.au/asx/1/company/{CODE}/announcements` endpoint is dead and returns
   404.
6. **Google News Australia.** One RSS feed per sector per signal using
   `when:7d`. Noisiest of the six. The feed copyright text restricts it to
   personal, non commercial use, which is an open question with Andrew Maxwell
   due 31 August 2026. Google Alerts RSS on a Mattingly account is the safer
   route if that answer comes back no.

LinkedIn is deliberately excluded and always will be. It blocks automated
access and enforces it, and scraping it would put the Sales Navigator seat at
risk. Sales Navigator stays a manual tool used by a person after Triggers has
already said which company to look at.

## Wiring a source live

Three steps, and nothing above them moves.

1. Write a fetch function in `src/lib/scan.ts` that returns `RawItem[]`
2. Register it in the `ADAPTERS` map in the same file
3. Flip `live` to `true` for that source in `src/lib/sources.ts` so the Sources
   page tells the truth

`acccAdapter` and `tradeAdapter` are already stubbed out with the real endpoint
notes in comments, ready for the fetch call to drop in. Every verified endpoint
and caveat is preserved in the LIVE WIRING NOTES block at the bottom of
`src/lib/sources.ts`.

## The daily scan

`vercel.json` holds the cron:

```json
{ "crons": [{ "path": "/api/cron/scan", "schedule": "0 20 * * *" }] }
```

That is 20:00 UTC, which is 6:00am Australian Eastern Standard Time. When
daylight saving starts in October, change it to `0 19 * * *`. That is the only
change required.

Set `CRON_SECRET` in the Vercel project environment variables and the endpoint
verifies the bearer token Vercel sends. With the variable unset the endpoint is
open, which is what makes local testing possible:

```bash
curl http://localhost:3000/api/cron/scan
```

Six in the morning is deliberate. ACCC publishes notifiable acquisitions within
one business day and the trade feeds refresh overnight, so a six o'clock read
means the team sees a deal on the same morning the register does.

## Alerts

Deal and Pressure interrupt people immediately. People and Growth wait for
Friday. That split is the difference between a tool the team reads and a tool
the team filters into a folder. Change it on `/alerts`, including who receives
what.

## Project shape

```
src/
  app/
    page.tsx                  sign in
    scan/page.tsx             the scan console
    (app)/
      layout.tsx              nav and the signed in shell
      today/page.tsx
      companies/page.tsx
      archive/page.tsx
      digest/page.tsx
      sources/page.tsx
      alerts/page.tsx
    api/cron/scan/route.ts    the cron endpoint
    globals.css               the whole design system
  components/
    Logo.tsx                  the three Mattingly marks
    Nav.tsx
    ui.tsx                    buttons, panels, tags, avatars
    signal.tsx                feed row, detail pane, claim and dismiss dialogs
  lib/
    types.ts                  the data contracts
    sources.ts                the six, their queries, live wiring notes
    seed.ts                   sample signals, team, settings, dismiss reasons
    scan.ts                   adapters, filters, the run
    format.ts                 dates, lag, freshness, stacked counts
    store.tsx                 context plus localStorage
public/brand/                 mark, horizontal, stacked, favicon
```

## Design rules held throughout

- Montserrat only, and never below 13px for body text. Montserrat is a display
  face and it falls apart small.
- Six type sizes: 11, 13, 15, 20, 28, 40.
- Exact brand hex codes only, all declared in the `@theme` block in
  `globals.css`. No component invents a colour.
- Olive `#5C6132` and orange `#D96C28` stay under five percent of the pixels on
  any screen. Panels are never filled with olive. This is what keeps an earthy
  palette expensive rather than muddy.
- Brick `#9B3B26` is the one non brand hue, used only for destructive and
  distress states, so brand orange is never overloaded as a warning colour.
- Hairline borders, not shadows. Shadow is reserved for things that genuinely
  float: dialogs and drawers.
- Light mode only inside the app. The two dark screens are sign in and the scan
  console, both of which are transitional and carry almost no data.
- Nothing animates for longer than 300ms except the scan choreography, which is
  the point of that screen and is skippable in one click.
- `prefers-reduced-motion` is honoured globally.
- No dash characters anywhere in text a person reads. `src/lib/format.ts` is
  the only place a date becomes a string, which keeps that enforceable in one
  file.

## Sample data

`src/lib/seed.ts` holds 18 signals across five states. Company names are
illustrative and are not real targets. They exist so the screens can be judged
on shape, density and workflow before a single live source is wired. Replace
the file entirely once the ACCC alert and the trade feeds are connected.

State lives in `localStorage` under `mattingly.triggers.v1` and is per browser.
The Reset control at the bottom of `/alerts` puts everything back, which is
what to press before a demo.

## Open items

| Item | Owner | Due |
| ---- | ----- | --- |
| Google News commercial use terms | Andrew Maxwell | 31 August 2026 |
| ACCC alert subscription per ANZSIC subdivision | Sumeet Jogdanker | Build one |
| Trade feed parser, four feeds share a platform | Sumeet Jogdanker | Build one |
| Microsoft 365 single sign on replaces the name picker | Zac Prinsloo | Before pilot ends |
| Server side store replaces localStorage | Zac Prinsloo | Before pilot ends |
