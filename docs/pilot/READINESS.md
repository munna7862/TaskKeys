# TaskKeys pilot: readiness checklist

Use this before a partner team turns the check on, and again before anyone considers making it a required (blocking) check. Tick only what was actually shown, and link the evidence.

## Technical readiness (TaskKeys itself)

These are checked in this repository's CI on synthetic fixtures only.

- [ ] The partner's TaskKeys copy is pinned to one commit whose CI was green.
- [ ] The three example journeys complete on the repaired demo (the "Local demo journeys" table in the job summary).
- [ ] Every seeded regression is reported at the expected step (`tests/outcomes/classified.spec.mts`, plus TK-07 comparison evidence).
- [ ] 30 fresh repaired runs show zero false blocks (TK-07).
- [ ] The planted-secret checks pass: no typed value, URL or page text in any report.

## Partner readiness

- [ ] A named person owns the journey and its expected focus, with a fallback and a way to stop the pilot (see [`PILOT.md`](../../PILOT.md)).
- [ ] The journey was walked by hand with a keyboard and agreed with someone who knows the task.
- [ ] The test runs against a test or staging copy with synthetic data only, on an origin listed in `allowedOrigins`.
- [ ] CI runs it as advisory (non-blocking) for the first two weeks, with no retries.
- [ ] Everyone knows how to remove it: [ROLLBACK.md](ROLLBACK.md).

## Before making it blocking

- [ ] All of the technical items above are ticked with linked evidence.
- [ ] Two weeks of advisory runs with no false blocks on the partner's journey.
- [ ] Any `blocker` found was reproduced independently, fixed by the maintainer and confirmed by a keyboard user.

## Not covered, whatever this checklist says

Screen-reader output, visible focus styling, reading order, other browsers than Chromium, and WCAG conformance. Keep human keyboard and assistive-technology review.
