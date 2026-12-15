# BuggyBooks technical pilot

An internal dogfood run of TaskKeys on the owner's own practice shop, BuggyBooks, run locally with synthetic data. It is **not** the partner pilot in [PILOT.md](../../PILOT.md): no external team, maintainer agreement or keyboard user took part.

## Setup

- BuggyBooks at commit `82e7631`, unchanged, run locally (backend `127.0.0.1:4000`, Vite frontend `127.0.0.1:5173`), chaos defaults.
- A new synthetic `pilot_` user for each run. Form values are fictional (`Synthetic`, `Pilot`, `1 Example Way`, `Testville`, an all-zero test card). Payment is simulated inside BuggyBooks; nothing is bought.
- Chrome for Testing headless shell 160.0.8195.19, Playwright 1.66.
- Journeys pass `externalSubresources: "ignore"` and `webSockets: "allowed-origins"` (TK-09), because the app loads web fonts and images from other origins and keeps two WebSockets open.
- Run tallies are kept by the person who ran them. No DOM dumps, screenshots, tokens or user records are stored here.

## First run (TaskKeys `a513546`, before TK-09 to TK-13)

Every journey was `inconclusive / browser_error`: the runner correctly refused the off-origin fonts, images and WebSockets, so it could not test the app at all. A local relaxed copy showed what the gaps were: repeated identical controls could not be told apart, an expected focus reset after a route change always read as review, error semantics could not be asserted, and the package could not be built or imported.

## Retest (TaskKeys `e7378f4`, after TK-09 to TK-13)

| Journey | What it checks | Runs | Result | Correct? |
|---|---|---:|---|---|
| Shipping form with a City correction | control path | 20 | completed 20/20 | yes, no false alarm |
| Cart → Checkout → shipping → payment | `@document` + `expectPath` (TK-11) | 5 | completed 5/5 | yes |
| Book page, Add to Cart | focus after Enter | 3 | review, focus lost 3/3 | yes, real problem |
| Catalog, first of 8 Add to Cart | `ordinal` (TK-10) | 3 | review, focus lost 3/3 | yes, real problem |
| Catalog, Add to Cart with expected focus reset | outcome `match: "live-text"` (TK-12) | 5 | completed 5/5 | yes, unaffected by the random promotion status |
| City left empty, Next Step | `invalid-field` (TK-12) | 3 | review 3/3 | yes, error has no `aria-invalid` or description link |
| City left empty, Next Step | `live-text` on an alert (TK-12) | 3 | review 3/3 | yes, error is not in a live region |
| Full checkout to confirmation | focus at Review & Confirm | 3 | review 3/3 | yes, the app skips Review & Confirm |
| Shipping form with BuggyBooks' orphaned-label chaos mode | names of fields | 3 | review 3/3 | yes |
| Shipping form without the TK-09 options | fail-closed default | 2 | inconclusive 2/2 | yes, as designed |

False alarms: none in 41 runs of the control journey (11 in the first run on the relaxed copy, 30 since TK-09 merged).

## What TaskKeys still does not cover

- Problems on controls a journey never visits, such as the cart's remove button named only "✕", or a link wrapped around a button. Use axe-core or a manual review for those.
- Screen-reader speech. `invalid-field` and `live-text` check the markup and rendered text, not what a screen reader says.
- Other browsers than Chromium.

## Found in BuggyBooks, reported to its owner

On the payment step, Next Step submits the order and skips Review & Confirm, with keyboard and mouse alike. It is not in the app's list of intentional bugs. Not changed here.
