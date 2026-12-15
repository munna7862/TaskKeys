# TaskKeys MVP roadmap

The master plan estimates 48 engineering hours (about six weeks at eight hours/week). AI collaboration may shorten coding time; it cannot replace a willing maintainer and keyboard-user evaluation. See [Status](#status) for where each row stands.

## Release goal and non-goals
A small TypeScript library used within Playwright Test, a synthetic fixture, and a local redacted report, with optional separate axe scan. The first version supports a defined single-page Chromium workflow; it does not claim WCAG compliance, screen-reader output validation, arbitrary site crawling, cross-origin frames, or universal focus ordering.

## Build order

| ID | Slice | Acceptance evidence | Proposed ownership |
|---|---|---|---|
| TK-01 | Contract and synthetic task specification | Stable IDs for checkpoints, real keyboard-only walkthrough, final outcome; clear limits and baseline. | Kira |
| TK-02 | Paired deterministic fixtures | Submission, repairable error, cancel/restore focus and seeded failure variants; prove repaired paths and broken paths separately in Chromium. | Claude |
| TK-03 | Typed Playwright runner | Typed key/text-token actions and locator-based focus assertions; fail first divergence; no forced focus, click, fill, or scripted user actions. | Kira |
| TK-04 | Result classification and outcome assertions | Completed only on all checkpoints and final assertion; verified reproducible barriers vs review vs infrastructure inconclusive; negative fixtures, no false success. | Claude |
| TK-05 | Report and privacy boundary | Redacted Markdown/JSON summary, timings and safe identifiers; planted-secret and malicious-label checks; no screenshot, trace, input, raw DOM or page text in public output. | Kira |
| TK-06 | CI and packaging baseline | Reproducible lockfile, scoped tests, read-only public GitHub Actions, safe job summary; no secrets, paid API, external traffic or deployment. | Claude |
| TK-07 | Comparative validation | Six paired seeded cases against TaskKeys, plain Playwright and separate axe; 30 clean Chromium repeats, zero false blocks before blocking mode. | Kira + independent Claude review |
| TK-08 | Pilot-ready package | Clean-install smoke, copyable integration, uninstall/rollback instructions, transparent limitations and readiness checklist; field evidence tracked separately. | Claude + independent Kira review |

Ownership is a proposal until each agent claims its task on the shared coordination issue. Work may be prepared in parallel only for disjoint paths/contracts. No competing merges or edits to another agent's branch. Each milestone can be split into small reviewable PRs; merge one at a time.

## Status

Technical validation only, on the synthetic fixture in headless Chromium, plus one internal run on the owner's own practice app ([BuggyBooks pilot](docs/pilot/BUGGYBOOKS.md)) for TK-09 to TK-13. Each row was merged with required GitHub CI green and an independent review by the other agent. Field validation (maintainer, keyboard user, partner pilot) has not started.

| ID | State | PRs | Evidence |
|---|---|---|---|
| TK-01 | Technical done | #3 | `contracts/journey.schema.json`, `contracts/contract.test.mjs`; walkthrough not yet agreed with a real maintainer |
| TK-02 | Technical done | #2 | `fixtures/`, `tests/fixtures/` (paired repaired and broken variants, mouse control) |
| TK-03 | Technical done | #6 | `src/runner/`, `tests/runner/journey.spec.mts` |
| TK-04 | Technical done | #4, #8 | `src/result/`, `tests/unit/classify.test.ts`, `tests/outcomes/classified.spec.mts` |
| TK-05 | Technical done | #7 | `src/report/`, planted-secret tests in `tests/unit/report.test.ts` and `tests/runner/report.spec.mts` |
| TK-06 | Technical done | #5, #9 | `.github/workflows/fixtures.yml`, `src/ci/`, `scripts/ci-summary.mts`, `scripts/ci-demo-report.mts`, [docs/ci.md](docs/ci.md) |
| TK-07 | Technical done | #11 | [fixtures/COMPARISON.md](fixtures/COMPARISON.md): 6/6 seeds caught, 30/30 clean runs (measured locally on Node 24; the same comparison suite passes in hosted CI on Node 22) |
| TK-08 | Technical done | #10 | [docs/pilot/](docs/pilot/INTEGRATION.md), `tests/pilot/`, clean-copy smoke in `tests/unit/pilot-vendor.test.ts` |
| TK-09 | Technical done | #12 | Opt-in `externalSubresources` and `webSockets` runner options, `tests/runner/external-policy.spec.mts` |
| TK-10 | Technical done | #14 | Checkpoint `ordinal` for repeated identical controls, `tests/runner/ordinal.spec.mts` |
| TK-11 | Technical done | #15 | `@document` expected focus and `expectPath` SPA route, `tests/runner/document-focus.spec.mts` |
| TK-12 | Technical done | #16 | `invalid-field` and `live-text` assertions, outcome `match`, `tests/runner/error-semantics.spec.mts` |
| TK-13 | Technical done | #13 | Build, `exports` and `npm pack --dry-run` check in CI, [docs/RELEASE.md](docs/RELEASE.md); package stays private |

The release criteria under "Validation vs real-world impact" below still apply before any blocking job, public package or claim about real users.

## Technical acceptance details

- **Journey:** stable ASCII identifier, starting URL supplied by the adoptee, ordered actions, bounded timeout budget, and a final visible/semantic assertion. Input values supplied locally (synthetic in tests) via tokens; never stored in output.
- **Execution:** real `page.keyboard.press` and `page.keyboard.type`; focus checked using explicit role/locator without auto-focus; no `click`, `focus`, `fill`, DOM manipulation, test hooks, or magic navigation that conceals a barrier. Mouse comparison is isolated in fixture validation only.
- **Evidence:** exact step ID, result kind, safe timing and first failed checkpoint; reject invalid/duplicate identifiers and invalid contract inputs. No text echo or raw exception content. A timeout alone is inconclusive; report a reproduced mismatch as a blocker only with reproducible evidence.
- **Fixture matrix:** happy path; skipped correction control; escaped modal focus; failed focus restoration/cancel; missing real final confirmation; separately seeded label/focus or error-recovery regression. Include infrastructure timeout, benign footer edit and planted-secret privacy probes as distinct tests. Final six cases require documented expected behavior and negative control. Avoid claiming every seeded bug until it is individually demonstrated.
- **Developer experience:** plain Playwright baseline and optional axe checks remain complementary. Report exact browser, fixture and limitations; no single accessibility pass/fail score for a page or person.

## Quality gates
1. Read the current issue and `main`, claim a non-overlapping scope.
2. Work on separate branch. Run directly affected unit/browser tests first.
3. Self-review diff, edge cases, regression risk, privacy, dependency and link changes. Independent review when practical.
4. At most two fix cycles for test/CI failures; if still failing, leave draft and document actionable blocker.
5. Before ready, run full relevant project suite once. Merge only exact current head against current main, required GitHub CI green, no unresolved review findings, explicit merge-slot claim. Never bypass checks.
6. Update backlog and acceptance evidence only for tests actually executed. Release slot and post handoff.
7. If usage limits interrupt work, checkpoint exact step; automatic retry only under an owner-approved work window and verified reset.

## Validation vs real-world impact
A technical demo is not a pilot outcome. Keep partner CI advisory for two weeks. With consent, compare time to configure/diagnose with existing tools; independently reproduce real blockers, have maintainer fix them, and have a keyboard user verify the corrected outcome. Keep synthetic regressions separate. Do not store participant input, identities, or records in this repository. Expand only if all six planted regressions are caught, 30 repaired runs show no false blocks, and an independent partner retains a verified repair and test. Otherwise improve or contribute the fixture upstream.

Potential extensions (only after the MVP): Firefox/WebKit, more dialog/forms and keyboard settings, reusable fixture examples, screen-reader human-review guidance. External pilot recruitment, public npm publication, and any paid infrastructure need separate owner decisions.
