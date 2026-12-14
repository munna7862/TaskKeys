# TK-07: paired synthetic comparison

Measured in headless Chromium **160.0.8195.19**, Playwright **1.66.0**, Node 24, with `@axe-core/playwright@4.14.1` and `axe-core@4.14.1`. See `tests/runner/comparison.spec.mts` to reproduce. Each method uses a fresh browser context; the axe scan is separate from the task runner and consumes only violation rule identifiers. No page text, HTML, screenshot, trace or raw token is reported.

## Six planted cases

"Plain Playwright caught" means the independent hand-written keyboard route stopped at the expected first checkpoint with the expected observed focus, not any arbitrary test error. TaskKeys single-run `review` means a verified divergent step, not a claim that every possible keyboard route is impossible; a `blocker` requires separate equivalent-run reproduction under the classifier policy. The axe column lists WCAG rule IDs returned by separate scans of the initial and stopped page states.

| Seeded variant | Route | Plain Playwright | TaskKeys single run | Axe initial / at stop |
| --- | --- | --- | --- | --- |
| skipped-correction | recovery | caught | review, submit_empty | none / none |
| escaped-dialog | recovery | caught | review, submit_empty | none / none |
| no-focus-restore | cancel | caught | review, keep_answer | none / none |
| missing-confirmation | submit | caught | review, submit_valid | none / none |
| cancel-clears-answer | cancel | caught | review, submit_valid | none / none |
| unnamed-topic-field | submit | caught | review, reach_topic (undeclared target) | label / label |

The last case retains a visually presented label and focusable textbox, but removes its programmatic accessible name. An unnamed focused control is not the declared semantic checkpoint. The cancel case restores focus correctly but silently erases the entered text; submitting then displays the error dialog instead of the intended confirmation.

**Local targeted result:** 6/6 distinct seeds detected by both journey approaches at the declared divergence; the separate axe scans found the unlabeled field. The repaired plain Playwright controls pass for all three routes, and repaired axe scans returned no rules at the sampled states. No universal WCAG score or claim of superiority follows. Axe assesses the page state; it is complementary to verification of task completion. A hand-written Playwright test is a strong alternative. TaskKeys' intended value is declarative per-task contracts and redacted, structured diagnosis rather than proving more than the same well-written manual script.

## Stability

Ten fresh contexts each for repaired submit, recovery and cancel: **30/30 completed, zero false reviews, blockers or inconclusive results**, one local targeted run with the locked versions above. The comparison suite itself reported 9/9 tests green (6 seed tests and 3 groups of 10 clean repetitions). The 30 clean runs are the contents of those three tests, not 30 additional test cases. Benign-footer, infrastructure setup timeout and synthetic privacy are independently verified by their respective suites, not counted as seeded barriers.

Reproduce with `npm ci`, `npx playwright install chromium`, then `npx playwright test tests/runner/comparison.spec.mts`. The regular CI suite discovers these tests; its job summary is counts-only. Rule IDs in test annotations are synthetic local evidence and never uploaded as raw page data.

## Limits

This is one controlled Chromium fixture, not proof of real users' accessibility or WCAG conformance, nor a cross-browser or screen-reader assessment. Actual diagnostic/setup-time benefit and field adoption must be measured with a willing maintainer and keyboard user. Do not enable a blocking job on a partner's real app until the separately consented pilot demonstrates reliable outcomes; keep other accessibility tools and human checks in place.
