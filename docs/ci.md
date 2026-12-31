# CI

The `tests` workflow runs on pull requests and on pushes to `main`. It is read-only and prints no test content. `fixtures/README.md` lists the rules that `tests/unit/ci-policy.test.ts` enforces.

## Steps

1. Unit tests: TAP results go to `ci-out/unit.tap` on the runner only.
2. Chromium proof: fixtures, runner, classifier and report specs; results go to `ci-out/browser.json` on the runner only.
3. Local demo report (TK-06 part 2): `npm run ci:demo` runs the three example journeys (`submit`, `recovery`, `cancel`) once on the repaired synthetic demo form, classifies each run, and adds the TK-05 redacted Markdown report to the job summary. The report holds only journey ID, status, reason, step, observed checkpoint and elapsed time. The step fails unless all three journeys complete.
4. Job summary: pass, fail and skip counts for the unit and Chromium suites, written even when an earlier step fails.

Nothing is uploaded, cached or published. To read a failure, run `npm test` or `npm run ci:demo` locally.

The demo run is a smoke check of the pipeline on a synthetic page, not evidence about any real site and not a WCAG conformance claim.

## Firefox and WebKit

The two `keyboard` jobs each run the keyboard, recovery, report, document-focus and error-semantics specs with one worker. The document checks use synthetic loopback servers. They exercise declared SPA routes, document focus, blocked full navigations (including same-URL reloads and form submissions), and permitted hash changes and subresources. Coverage is limited to navigation observed during the journey.

The error-semantic checks use synthetic local files, including open-shadow and slotted candidates that must be rejected under aria-hidden or inert ancestry. They check declared markup and rendered text, not screen-reader speech.

To isolate document and error-semantic checks after `npm ci`:

```sh
npx playwright install firefox webkit
npm run test:fixtures -- --project=firefox --project=webkit --workers=1 document-focus.spec.mts error-semantics.spec.mts
```

Each engine job prints aggregate counts and, for failures, numeric case indices and assertion lines. The local command above selects only the document and error-semantic checks, so its case indices differ from the full job.
