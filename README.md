# TaskKeys

**Keep essential web tasks usable by keyboard.**

TaskKeys is an early-stage open-source accessibility testing project. The goal is to complement Playwright and axe-core with repeatable, task-level evidence that someone can navigate, correct errors, and finish a defined web journey using only a keyboard.

The repository holds a small TypeScript library used inside Playwright Test: a journey contract, a keyboard-only runner, a result classifier, a redacted report, a synthetic application form with paired broken and repaired variants, and read-only CI. It is not a released npm package, a substitute for human accessibility testing, or a WCAG compliance certification.

## Why this matters

A form can look fine, pass automated scanning, and still prevent a keyboard user from finishing. TaskKeys will test the actual sequence of keyboard interactions and final business outcome, report the first inaccessible checkpoint, and distinguish reproduced barriers from inconclusive infrastructure failures.

## Getting started

Use Node.js 22.18 or newer.

```sh
npm ci
npm run test:unit                  # contract, classifier, report, CI policy and pilot checks
npx playwright install chromium firefox webkit
npm run test:fixtures              # full Chromium suite plus scoped Firefox and WebKit tests
npm run ci:demo                    # writes the redacted demo report to ci-out/demo-report.md
npm run build && npm run check:package   # builds dist/ and checks the would-be npm tarball (never publishes)
```

To try it on your own app, start with the [pilot integration guide](docs/pilot/INTEGRATION.md). The original starter (`rule.test.mjs`, [demo.html](demo.html)) is kept for reference.

## Plan and evidence

- [Master plan](MASTER_PLAN.md): problem, architecture, 48-hour engineering estimate, acceptance scenarios, privacy, and field pilot.
- [Development roadmap](ROADMAP.md): sequential PRs, ownership, verification, and exit criteria.
- [Backlog](backlog.csv) and [acceptance scenarios](acceptance.csv): stable IDs to link to test evidence.
- [Pilot protocol](PILOT.md): voluntary, consented evaluation; no field records in Git.
- [Contributor workflow](AGENTS.md): coordination, test gates, and privacy rules.
- [Pilot package](docs/pilot/INTEGRATION.md): integration guide, [rollback](docs/pilot/ROLLBACK.md) and [readiness checklist](docs/pilot/READINESS.md).
- [CI](docs/ci.md) and [TK-07 comparison](fixtures/COMPARISON.md): what the public job runs and what the seeded comparison showed.

**Current status (technical validation only):** TK-01 to TK-13 are implemented and merged with required GitHub CI green; see the [roadmap](ROADMAP.md#status) for PRs and evidence. Evidence comes from one synthetic fixture in headless Chromium and one internal run on the owner's own practice app with synthetic data ([BuggyBooks pilot](docs/pilot/BUGGYBOOKS.md)). No partner pilot, maintainer agreement, keyboard-user evaluation or npm release has happened, and none of the field criteria in the roadmap are met yet.

No AI API, server, paid service, or sensitive data is required for the prototype. Only run against an application you own or have permission to test.

Firefox and WebKit run keyboard.spec.ts, recovery.spec.mts, report.spec.mts, document-focus.spec.mts and error-semantics.spec.mts only. Check each engine job separately for synthetic keyboard results. Platform Tab settings may differ. Launch or setup failures provide no barrier evidence. The Chromium comparison and pilot results do not transfer to other engines.

In the repeated Tab probe Firefox and WebKit also focused the named error dialog itself. This is an in-dialog stop, separate from the required initial Correct answer focus and the separate activation tests. Chromium retains its original expectation.
