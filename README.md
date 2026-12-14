# TaskKeys

**Keep essential web tasks usable by keyboard.**

TaskKeys is an early-stage open-source accessibility testing project. The goal is to complement Playwright and axe-core with repeatable, task-level evidence that someone can navigate, correct errors, and finish a defined web journey using only a keyboard.

This repository starts with a synthetic application form, a deliberately broken/repaired keyboard recovery exercise, and six unit tests for result classification. It is not a released framework, a substitute for human accessibility testing, or a WCAG compliance certification.

## Why this matters

A form can look fine, pass automated scanning, and still prevent a keyboard user from finishing. TaskKeys will test the actual sequence of keyboard interactions and final business outcome, report the first inaccessible checkpoint, and distinguish reproduced barriers from inconclusive infrastructure failures.

## Getting started

Use Node.js 22 or newer. The starter classification example has no external dependencies:

```sh
node --test rule.test.mjs
```

The optional [synthetic browser demo](demo.html) contains paired broken/repaired versions. Read the [master plan](MASTER_PLAN.md#optional-browser-exercise) for the local Chromium exercise. The starter is not the final TypeScript library.

## Plan and evidence

- [Master plan](MASTER_PLAN.md): problem, architecture, 48-hour engineering estimate, acceptance scenarios, privacy, and field pilot.
- [Development roadmap](ROADMAP.md): sequential PRs, ownership, verification, and exit criteria.
- [Backlog](backlog.csv) and [acceptance scenarios](acceptance.csv): stable IDs to link to test evidence.
- [Pilot protocol](PILOT.md): voluntary, consented evaluation; no field records in Git.
- [Contributor workflow](AGENTS.md): coordination, test gates, and privacy rules.

**Current status:** starter classification tests passed locally (6/6). Browser proof and framework implementation remain separate, unverified work. No partner pilot, user outcomes, or external service has been deployed.

No AI API, server, paid service, or sensitive data is required for the prototype. Only run against an application you own or have permission to test.
