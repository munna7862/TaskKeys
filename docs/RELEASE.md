# Releasing TaskKeys

TaskKeys is **not published**. `package.json` keeps `"private": true` on purpose, so `npm publish` refuses to run. Publishing is the owner's decision, made once the release gates below are met.

## What the package contains

`npm run build` compiles `src/` to `dist/` (ESM with type declarations). `npm run check:package` then imports the build through its public `exports`, validates an example contract with the bundled schema, and checks that `npm pack` would ship only:

- `dist/` (the library and its `.d.ts`/`.d.mts` files)
- `contracts/journey.schema.json` (also importable as `taskkeys/schema`)
- `package.json`, `README.md`, `LICENSE`

Fixtures, tests, scripts, pilot docs and anything ignored by git are never in the tarball. Both commands run in CI on every pull request.

Consumers import one entry point:

```ts
import { runJourney, classify, renderMarkdown } from 'taskkeys'
```

`@playwright/test` (1.66 or later, below 2) is a peer dependency; `ajv` and `ajv-formats` are runtime dependencies.

## Release gates (all must be true)

- [x] Post-pilot fixes TK-09 to TK-12 are merged with CI green (#12, #14, #15, #16).
- [x] The BuggyBooks pilot rerun flags the known problems in the declared journeys, with no false alarms in the sampled control runs ([BuggyBooks pilot](pilot/BUGGYBOOKS.md)). Problems on controls outside the journeys, such as the remove button named only "✕", are not covered.
- [ ] Feedback from at least one keyboard user has been reviewed.
- [ ] README status section and the roadmap are updated for the release.
- [ ] The owner has chosen the npm name/scope and who holds publish rights (with 2FA).

## Publishing (owner only, by hand)

1. Bump `version` in `package.json` if needed and update the changelog in the release PR.
2. In that same owner-approved PR, remove `"private": true` **and** change the `pkg.private` assertion in `scripts/check-package.mts`, which deliberately fails while the package is publishable. Merge it only with the owner's review and CI green.
3. On a clean checkout of `main`: `npm ci && npm run build && npm run check:package`.
4. Look at `npm pack --dry-run` one more time, then publish from your own machine.

No CI job publishes, and the CI policy check fails any workflow that tries to.
