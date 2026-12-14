# TK-02 paired fixtures

`application-form.html` is one synthetic, local-only practice form. Pick a variant with `?variant=<id>` (no parameter means `repaired`; an unknown ID removes the form and shows an alert, so a typo cannot pass as the repaired page); [`fixtures.json`](fixtures.json) lists every variant, its seeded defect and the expected keyboard and mouse outcomes for each route.

| Variant | Seeded defect | Keyboard result |
|---|---|---|
| `repaired` | none | submit, recovery and cancel complete |
| `skipped-correction` | error dialog not modal; Correct answer removed from the tab order | recovery blocked at `correct_button` |
| `escaped-dialog` | error dialog not modal; Tab reaches the page behind it first | recovery diverges at `correct_button`, still reachable later |
| `no-focus-restore` | cancelling the clear dialog drops focus to the page body | cancel diverges at `clear_button` |
| `missing-confirmation` | the form hides with no confirmation (false success) | no route reaches `confirmation`, mouse included |
| `benign-footer` | none; an unrelated footer link is added after the form | same as `repaired` |
| `cancel-clears-answer` | Keep silently clears the answer despite restoring focus | cancel fails to reach `confirmation` |
| `unnamed-topic-field` | visible label loses its association with the textbox | role/name checkpoint `topic_field` cannot be verified |

On success the form is replaced by a focusable heading, the `confirmation` checkpoint (`#done`), and a separate polite `status` region (`#announce`) receives the same text. Focus never moves to the status region, and its text is checked separately from focus.

Outcome words here are fixture expectations, not the TK-04 classifier. Checkpoint IDs match the merged TK-01 contract. A bounded script blocked on a semantic checkpoint is not a claim that every possible keyboard route is impossible. See [TK-07 comparison and stability evidence](COMPARISON.md) for six independently verified seeded cases, separate axe measurements, and the 30 clean repeat results.

Run the proof in Chromium (needs `npm ci` and `npx playwright install chromium`):

```sh
npm run test:fixtures
```

The keyboard specs use only `page.keyboard` and read-only focus checks; `policy.spec.ts` fails if they call click, fill, focus or similar shortcuts. Mouse calls live only in `mouse.spec.ts`, which proves pointer completion for relevant seeded keyboard/semantic defects and no confirmation for the missing-confirmation case. Cancellation-specific outcomes are separately checked by keyboard. Traces, screenshots and videos are off. This is a synthetic regression fixture: it does not show WCAG conformance or cover screen readers.

## CI (TK-06 part 1)

The `tests` workflow is read-only: top-level `contents: read`, no secrets, `github.token` or `GITHUB_TOKEN` anywhere in the file (comments and quoted text included), no `pull_request_target` or `workflow_run`, actions pinned to commit SHAs, every checkout without stored credentials, and nothing uploaded or cached (no dependency cache either).

CI prints no test names or failure diagnostics. Unit results go to `ci-out/unit.tap` and Chromium results to `ci-out/browser.json`, both on the runner only, and the job summary and log show just pass, fail and skip counts, on failure too. To read a failure, rerun `npm test` locally, where the normal readable reporters are used.

`tests/unit/ci-policy.test.ts` is a drift check on known literal forms of the workflow and `playwright.config.ts`, tested against planted unsafe examples. It is strict (unrecognised permission syntax, any `trace`, `screenshot` or `video` value other than `'off'` at any level, retries, or printing reporters in CI all fail), but it is not a YAML parser or a security boundary.
