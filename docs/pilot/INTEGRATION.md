# TaskKeys pilot: integration guide

TaskKeys checks that one named task in your app can be finished with the keyboard alone, step by step, and that it ends in a visible confirmation. This guide sets up one journey as an **advisory** check for a two-week pilot. It is early, unreleased software: there is no npm package yet.

Before you start, go through the [readiness checklist](READINESS.md).

It does not test screen readers, visible focus styling, reading order or WCAG conformance. Keep your human keyboard review.

## What you need

- Node.js 22.18 or later and `@playwright/test` 1.66 with Chromium.
- A test or staging copy of your app that you own, on an origin you can name, with **synthetic data only**. No production, no real personal records, no production credentials.
- About an hour to write one journey with someone who knows the task.

## Ground rules for the pilot

- **Synthetic data only.** Typed values come from tokens you pass at run time; use made-up values. A test submission may still create records in your test app, so clean those up under your own test-data rules.
- **Non-sensitive IDs.** Journey, step and checkpoint IDs appear in every report. Use plain task words like `reach_submit`, never names, emails, account numbers or anything else that encodes personal data.
- **Nothing captured.** Keep Playwright traces, screenshots and video `off`, add no retries, and don't upload test artifacts or raw logs for this job.
- **One fresh context per run**, created with `serviceWorkers: 'block'`, and closed afterwards. Journeys are single-document: an observed post-load main-document navigation (including a reload or form submission to the same URL) stops the run as `inconclusive`, not a keyboard barrier or completed task. Routed requests are aborted. Hash changes and explicitly declared same-document history transitions are supported; this guard covers events observed during the run, not every possible navigation.
- **The origin allowlist is a test guard, not a firewall.** TaskKeys refuses to start on an origin you didn't list and stops a run that requests one, but redirects and service workers can slip past browser routing. Run against a test environment with restricted outbound network access and no redirects to outside services.

## 1. Add TaskKeys to your repository

Copy these from a pinned TaskKeys commit into your repository, keeping the layout, for example under `vendor/taskkeys/`:

- `src/` (runner, classifier and report)
- `contracts/journey.schema.json`

Then add the two schema dependencies as exact dev dependencies:

```sh
npm install --save-dev --save-exact ajv@8.20.0 ajv-formats@3.0.1
```

Record the TaskKeys commit you copied in your pull request, so you can update or remove it later.

## 2. Write one journey

Start from [`journey.json`](journey.json). It is the demo's submit task as an `owned-app` journey:

- `start.url`: the page in your test app where the task begins. Its origin must also be passed in `allowedOrigins`; anything else is refused.
- `checkpoints`: each one is a role and an exact accessible name, found with Playwright's role query (`getByRole`). That's the browser's computed name, which is close to but not always what a given screen reader announces. Use the names your page really exposes; don't add test IDs or CSS.
- `steps`: the keys a keyboard user presses, in order, and where focus must land after each. Typed text is a named token (`answer`), and its synthetic value is passed when the test runs, never stored in the journey.
- `outcome`: the visible confirmation that proves the task finished. Focus alone isn't enough.

Walk the task by hand with the keyboard first and write down each stop. If a step needs the mouse today, that's your first finding, not something to work around in the journey.

## 3. Add the test

In a Playwright test file, define `APP_ORIGIN` as your test app's origin and `loadJourney()` to read your journey file. Then:

```ts
test('apply_submit is keyboard-completable', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    const run = await runJourney(context, loadJourney(), {
      rootDir: process.cwd(),
      allowedOrigins: [APP_ORIGIN],
      tokens: { answer: 'Synthetic pilot answer' },
    })
    const result = classify(run.observation, run.declared)
    console.log(renderMarkdown([{ declared: run.declared, result }]))
    expect(result.status).toBe('completed')
  } finally {
    await context.close()
  }
})
```

### Apps that load outside fonts or open live connections

By default a run stops as inconclusive the moment the page requests anything outside `allowedOrigins` or opens any WebSocket. Many real apps do both (web fonts, image CDNs, a dev server's live reload, socket.io). Two opt-in options let such an app run:

- `externalSubresources: 'ignore'`: an http(s) image, font, stylesheet, script or fetch requested directly from outside `allowedOrigins` is aborted at Playwright's route and the run carries on. An off-origin page load, frame or popup, any other scheme, and any redirect that leaves `allowedOrigins` still stop the run. Playwright routing is a test guard, not an egress firewall: a redirect hop may already have been sent by the time it is seen, so use a test copy of your app with synthetic data either way.
- `webSockets: 'allowed-origins'`: a WebSocket to one of `allowedOrigins` (for example `ws://127.0.0.1:5173` for Vite, or your API's socket.io) is let through. Any other WebSocket still stops the run.

Both default to `'fail'` and work only for `owned-app` journeys; local fixtures stay fully offline. Turn on only what your page needs, and note that an aborted font or image can change layout, so check the result by hand once.

This is the exact test that TaskKeys' own CI runs against its demo (`tests/pilot/partner-example.spec.mts`). Import `runJourney`, `classify` and `renderMarkdown` from your copy of `src/runner/run.mts`, `src/result/classify.ts` and `src/report/render.ts`.

The printed report holds only the journey ID, a status, a reason code, a step ID, a checkpoint ID and a time. It never contains the typed value, URLs or page text. It does end up in your CI logs, which your CI keeps under its own retention policy, so another reason to keep IDs non-sensitive.

## 4. Read the result

| Status | Meaning | What to do |
| --- | --- | --- |
| `completed` | Every step and the confirmation passed. | Nothing. |
| `review` | One run stopped at the named step. | Try that step by hand with the keyboard. |
| `blocker` | Two independent runs stopped at the same step and target. | A reproducible task-level signal. Have a person confirm it with the keyboard before treating it as a barrier, then fix it. |
| `inconclusive` | Setup, timeout, navigation or contract problem. | Fix the test environment; it says nothing about accessibility. |

None of these is proof that the page is or isn't accessible; they're evidence about one declared task in Chromium. A verified divergence in a single run can only give `review` (not `blocker`). `blocker` needs a second fresh run under the same comparison key, as in `tests/outcomes/classified.spec.mts`.

## 5. Keep it advisory for two weeks

Run the test in CI but don't block merges on it for the first two weeks (for example, mark the job `continue-on-error: true`, or run it in a separate non-required workflow). Don't add retries; a flaky check is turned off, not hidden. Record the counts in your private copy of the pilot worksheet in [`PILOT.md`](../../PILOT.md).

To remove it, see [ROLLBACK.md](ROLLBACK.md).
