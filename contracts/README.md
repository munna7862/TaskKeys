# TK-01: journey contract v0.1 (proposed)

A journey says **what a keyboard user must be able to do**, not a list of elements to force into focus. This contract is a design artifact for the TK-02 fixture and TK-03 runner. It is not yet an executable browser library or proof of real accessibility.

## Synthetic task: practice application

Goal: enter a fictional topic, submit via keyboard and arrive at a truthful visible confirmation. Three routes:

| Route | Keys and expected focus in order |
| --- | --- |
| [submit](examples/submit.json) | Tab → topic; type token; Tab → clear; Tab → submit; Enter → confirmation |
| [recovery](examples/recovery.json) | Tab → topic; Tab → clear; Tab → submit; Enter → correct inside error dialog; Enter → topic; type token; Tab → clear; Tab → submit; Enter → confirmation |
| [cancel](examples/cancel.json) | Tab → topic; type token; Tab → clear; Enter → keep inside clear dialog; Enter → clear with answer retained; Tab → submit; Enter → confirmation |

The examples use the proposed TK-02 stable checkpoint IDs and local fixture route. The `confirmation` checkpoint uses a visible focusable heading on replacement of the form, subject to Claude's fixture implementation; a live status region's message text must not be treated as its accessible name or forcibly focused just to announce it. See [WAI-ARIA status](https://www.w3.org/TR/wai-aria-1.2/#status). The cancellation outcome verifies the retained answer by submitting successfully; browser fixture proof must also independently check that the answer was retained. The example fixtures are synthetic, not a partner-maintainer-approved real journey.

## Structure and validation

The machine-readable [JSON Schema, Draft 2020-12](journey.schema.json) is the fixed shape; unknown fields and arbitrary input actions are rejected. The future runtime validator **must validate before navigation** and enforce the following semantic constraints not expressed by JSON Schema alone.

- Version `0.1`; journey, step, checkpoint and input-token IDs use bounded lowercase ASCII snake_case, not private values, labels or page text. Reserve fixed observation codes `no_focus`, `undeclared` and `unknown_journey` so no declared ID can be confused with them. Require all step IDs unique. Repeated references to the same checkpoint are allowed.
- `start`: local fixture path relative to a selected, operator-controlled project root or an explicit authorized HTTP(S) owned-app URL. Path resolution must stay beneath the root even with symbolic links; reject traversal, arbitrary files, URLs with userinfo or embedded secrets. For an owned-app start, require explicit authorized origin(s) outside the contract, block navigation to undeclared origins, and do not send external network traffic from synthetic fixture runs. Do not read or copy .env files.
- `timeoutMs`: overall wall-clock ceiling includes setup, all steps and final outcome. Each step/assertion shares its step deadline; final outcome has its own timeout within the remaining overall budget. Never reset the budget during polling.
- A checkpoint is a role with an optional exact, explicitly supplied accessible name. Resolve using Playwright's role locator and exact name if present; verify uniqueness and visibility for positive assertions. A missing or ambiguous locator must not be forced with `.first()` or extra focus manipulation. A role with no name may be valid (e.g. status), but it still must uniquely identify the intended target. No raw CSS, XPath or arbitrary JavaScript.
- **Repeated controls (TK-10):** declare an explicit optional `"ordinal": { "index": 2, "count": 8 }` on a role/name checkpoint to identify the third of exactly eight matching controls in Playwright locator order. The zero-based index must be smaller than the expected count (1–128). If the count differs, the checkpoint is ambiguous/inconclusive, not an automatic first-match fallback. Use a stable unique accessible name where possible; positional identity assumes the intended order is stable. An ordinal is not suitable for a hidden assertion expecting the group's count to change; use an unambiguous non-ordinal checkpoint instead. No raw selectors, clicking, or focus manipulation are introduced.
- Each step is `press` (allowlisted key) or `type` (symbolic token). All step checkpoint references and final outcome refs must exist. Input tokens must resolve to explicitly provided local string values before executing. Reject missing, non-string or over-budget values; never report values. Start with synthetic token map `{answer: "Space"}`; it is supplied separately, never stored in the journey schema or output.
- For typing, first confirm that the unique expected target is already focused. Then issue real `page.keyboard.type` and confirm the same destination after typing. For a key, use real `page.keyboard.press` and check focus after the event; no click, fill, focus, mouse, page-side mutation, event injection or navigation shortcuts that conceal barriers. Poll read-only against the shared step deadline, never retry the user interaction itself as polling.
- Optional step assertions: visible, hidden, or visible exact text for a referenced checkpoint. Visible text equals normalized rendered text (trim/squash whitespace), never hidden DOM text; role/name selection and visible outcome text are distinct. Hidden allows absent/non-visible, but must not be used by itself as proof that a formerly available control was correctly dismissed. Pair with a prior positive observation when it matters.
- The final outcome is **positive**: exactly one visible role target with expected visible text, within remaining budget. Focus alone, button presence, disappearance of the form or a successful click is not completion. Even if every focus step passes, fail if the final business outcome does not. The synthetic routes deliberately expect focus on confirmation at the final step; other applications may instead keep a meaningful focused element while showing a success status, asserted separately.

## Execution result boundary (TK-04 and TK-05)

Produce only safe journey ID, ordered step IDs, bounded elapsed time, status and allowlisted reason code. Optional observed checkpoint ID may be emitted only if it maps unambiguously to a declared ID; unknown/ambiguous focus becomes a fixed code, never raw DOM IDs, selector, names or text. No exception stack, URL, actual token value, page copy, HTML, screenshot, video or trace in public reports.

- `completed`: all required steps and positive final outcome succeeded.
- `review`: a first focus or outcome divergence, with safe step ID; do not imply all keyboard routes are impossible.
- `blocker`: independent reproduction on fresh equivalent setup confirms the same divergence. A bounded run does not prove universal inaccessibility. Preserve evidence separately under the same journey, fixture/variant, implementation/browser conditions and chosen synthetic inputs. An execution coordinator must provide a distinct internal run ID for each actual attempt and a matching non-reportable comparison key bound to equivalent inputs and context. The classifier cannot verify physical independence on its own; without distinct run IDs and matching comparison context, keep review rather than upgrade. Never reuse a single observation as its own reproduction or hide a failure with retries.
- `inconclusive`: malformed contract, missing token, ambiguous positive locator, setup error, lost browser, unexpected navigation, timeout without verified mismatch or other infrastructure failure; no accessibility conclusion.

Distinguish a stable observed wrong checkpoint from a timeout with no reliable observation. Note first divergence only, with an allowlist such as `focus_mismatch`, `assertion_mismatch`, `outcome_missing`, `invalid_contract`, `missing_token`, `ambiguous_checkpoint`, `setup_timeout`, `step_timeout`, `outcome_timeout`, `browser_error`, `unexpected_navigation`, `invalid_observation`. The exact runtime result format will be implemented and independently tested in TK-03/04/05.

## Verification and boundaries

The three example routes are schema design and synthetic expectations. TK-02 must prove actual behavior in Chromium with an independent positive and negative fixture. TK-03/04 must enforce the structural and semantic checks above, check at least one wrong focus, missing confirmation and infrastructure timeout; TK-05 must plant a unique synthetic secret and ensure no report contains it. Until those tests exist and pass, do not mark the acceptance catalog fully automated. A keyboard test is not a WCAG certification or a screen reader test; human evaluation remains necessary.

Reproduce the schema and fixture-interface checks with `npm ci` then `node --test contracts/contract.test.mjs` (also included in `npm run test:unit`). The AJV Draft 2020-12 validator enables URI formats; semantic URL parsing, authorized origins and token handling must still be enforced by TK-03, not just JSON Schema.
