# TK-03 keyboard runner

Use a fresh, empty Playwright BrowserContext with service workers blocked; the runner creates and closes its own page(s) and removes its request route. Do not share the context with another concurrent test. v0.1 is a single-document Chromium journey, not an arbitrary web crawler. An observed main-document navigation request after the initial load, including a reload or form submission to the same URL, stops the run as inconclusive; routed requests are aborted. Hash changes and explicitly declared same-document history transitions remain supported. This guard only covers events observed during the run, not every possible navigation.

```ts
const context = await browser.newContext({ serviceWorkers: 'block' })
try {
  const run = await runJourney(context, journey, {
    rootDir: process.cwd(),
    tokens: { answer: 'Space' }, // synthetic local values, not part of report
    comparisonKey: 'one-controlled-comparison',
  })
  // classify(run.observation, run.declared) in TK-04
} finally {
  await context.close()
}
```

Import `runJourney` from `src/runner/run.mts` for the current source-based prototype, not an npm package yet. Pass a contract from `contracts/examples/`. Runtime validates structural and cross-reference constraints before browser setup, requires token values before navigation, resolves local fixture realpaths inside the selected root, and uses explicit authorized HTTP(S) origins for an owned app. Each run gets a private execution ID; a comparison key is supplied by an independent-run coordinator. Neither should appear in public reporting.

The runner performs real keyboard events, verifies focus before typing, polls read-only expected focus and visible assertions within a shared deadline, stops at the first divergence and requires an independently checked positive visible final outcome. Missing/ambiguous observations and timeout are not automatically accessibility blockers. Context close/route cleanup still occurs for a timed-out call; cleanup is bounded separately from journey execution.

**Security boundary:** local synthetic fixtures block direct HTTP(S) requests and WebSockets; submitted owned-app origins must be authorized. Browser routing and redirect observation are test guards, not a complete network firewall. Playwright routes can miss redirect hops and service-worker requests; use a dedicated egress-restricted test environment for owned apps, no redirects to external services, no real personal records or production credentials. Do not make a sandbox, conformance or universal network-isolation claim. The HTTP and WebSocket guards do not allow the test to substitute mocked app behavior. No raw URL, token, DOM text, label, stack or trace is returned in a run observation.

The `live-text` and `invalid-field` probes check exact rendered text and the declared markup, not screen-reader speech. They reject candidates beneath `aria-hidden="true"` or `inert` ancestors, including open-shadow hosts (where the DOM exposes the ancestry) and assigned-slot wrappers. This narrow exclusion check is not a complete accessibility-tree or visibility model.

Run the focused browser proof with the repository Playwright configuration. Fixtures and runner unit tests remain separate from partner field validation.
