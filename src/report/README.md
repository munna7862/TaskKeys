# TK-05 counts and redacted task evidence

`buildReport`, `renderJson` and `renderMarkdown` consume a classified journey result with its declared IDs. Use the result of TK-04's classifier, not the page or a raw observation:

```ts
const entry = { declared: run.declared, result: classify(run.observation, run.declared) }
const json = renderJson([entry])
const markdown = renderMarkdown([entry])
```

The report has a fixed schema version, counts by status, and safe per-run journey/step/checkpoint IDs, status, allowlisted reason and bounded rounded elapsed milliseconds. Unknown fields are discarded; malformed entries are represented as a fixed inconclusive result. Zero entries does not imply a pass. Limit is 1000 runs per report; split larger batches. Never encode personal or secret data in the caller-declared IDs. The renderer validates output shape, not the authenticity of execution; use the actual classifier rather than arbitrary fabricated results.

No token values, route URLs, label text, raw IDs, HTML, exceptions, trace/video/screenshot, internal run/comparison IDs or assertion provenance are returned. Rendering performs no network or file writes. Markdown uses fixed columns and snake_case validated identifiers.

Reports describe only the declared journey and exact test conditions; a passed journey is not page conformance, screen-reader verification or independently validated field impact. Local synthetic tests and the consenting external pilot remain separate.
