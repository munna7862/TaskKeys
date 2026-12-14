# TaskKeys

**Keep essential forms usable by keyboard.** Rank 1 of 5. The prototype estimate is 48 hours, or about 6 weeks at eight hours a week, excluding partner delays and field observation.

> Can someone correct a mistake and finish an application without touching a mouse?

This folder contains an editable plan and a small logic example. No real deployment or pilot has taken place.

## Try the example

Classify a run from named checkpoints and a final confirmation. Distinguish a verified blocker, an incomplete run and a completed journey.

With Node.js installed, open this folder in a terminal and run the following command. The example has no external dependencies. Read [the tests](rule.test.mjs) for synthetic inputs and expected outputs.

~~~sh
node --test rule.test.mjs
~~~


## Optional browser exercise

Open [demo.html](demo.html) in a desktop browser. The default form deliberately removes the correction button from the tab order. Leave the answer empty and activate Submit. With the mouse, select Correct answer, enter Space and submit again. Reload the broken version. Repeat with just Tab, Enter and typing. Switch to the repaired version and try the keyboard path again.

The expected difference is that the mouse can reach the visible correction control in both versions. The broken keyboard sequence should miss the correction, and the repaired form should restore focus to the field. The ordinary UI code restores focus after a correction. The keyboard test never forces focus.

The optional automated exercise requires the Playwright package and its Chromium browser. In a clean, unpacked copy of this folder with Node and npm, run the following commands if those dependencies are missing. The install steps require network access. The exercise itself uses a local file.

~~~sh
npm init -y
npm install --save-dev playwright
npx playwright install chromium
node demo.cjs
~~~

The test expects the seeded defect on the broken keyboard path, checks both mouse paths and attempts the repaired keyboard route 30 times. The default is the browser installed by Playwright. Set CHROMIUM_PATH only for an existing, compatible local Chromium binary.

**Verification status.** Static HTML and JavaScript checks passed and both form handlers ran with simulated elements. The browser run was unavailable during preparation. Actual keyboard focus, mouse operation and the 30 repetitions remain unverified. This demonstration does not cover all the planned pilot fixtures or prove WCAG conformance.

## Product brief

### The problem in practice

Imagine a scholarship form. A student submits an incomplete answer. The error dialog opens, but Tab cycles behind it. The new design passed the usual click test. The student still cannot send the application.

### What the evidence supports

WebAIM found detectable WCAG failures on 95.9% of the million home pages it tested in February 2026. This measures a broad accessibility problem. It cannot tell us how many applications fail. Keyboard access matters to blind users and people with some mobility impairments. [01, 02]

### How the intervention works

A maintainer writes down the steps a person needs to finish. The test runs them with real keyboard events on every change. A failure names the first missed step. A fix must restore the final confirmation, and a keyboard user checks the result.

### What already exists

Playwright already integrates with axe. The wcag-playwright-suite repository also checks keyboard reachability and focus order. Test a narrower promise against both tools and a handwritten test. Can a team explain a failed task and retain its regression test with less work? [04, 05]

### First release and limits

Start with one synthetic, single-page application form in Chromium. Cover submission, a recoverable error and a cancellable dialog. Leave screen-reader output, arbitrary websites, cross-origin frames and conformance claims outside the first release. [03]

### Why it ranks here

You can build the first failing example yourself. Your Playwright and CI experience shortens the path to a useful pull request. The hard part is persuading teams to keep the test enabled.

## Implementation

### Architecture

A TypeScript library for Playwright Test, a tiny local demo and a Markdown reporter. Use a separate optional axe scan. Run the keyboard test against an app the team owns or has permission to test.

### Minimum data model

Journey has an ID, start page, ordered actions and a final assertion. Each step has a key or a text token, an expected focus target and a timeout. Results contain step IDs, status and elapsed time. Keep actual inputs and page text out of reports.

### Decision rules

Use page.keyboard for navigation and typing. Assert focus with a role-based locator before typing. Do not call click(), focus() or fill() to skip a barrier. Compare the last business outcome as well as intermediate steps. A timeout alone is inconclusive until reproduced.

### Worked example

A test reaches the error dialog but cannot reach “Correct”. The report shows step 04, target correct_button, actual background_link. After a fix, Enter closes the dialog, focus returns to the field and the form reaches confirmation.

### Planned work

| Issue | Title | Hours | Predecessor | Acceptance criteria |
| --- | --- | --- | --- | --- |
| TK-01 | Define the failing task | 4 |  | Record a keyboard walkthrough, expected focus targets and confirmation with a maintainer. |
| TK-02 | Create paired fixtures | 6 | TK-01 | Provide working and broken variants for a dialog, error recovery and submit. |
| TK-03 | Drive keyboard steps | 8 | TK-02 | Run key and text tokens from page load without mouse or scripted focus jumps. |
| TK-04 | Check final outcomes | 6 | TK-03 | Fail the missing milestone and distinguish infrastructure timeouts from a reproduced failure. |
| TK-05 | Redact the report | 6 | TK-04 | Output only safe step identifiers, timings and status. Pass a planted-secret test. |
| TK-06 | Connect public CI | 6 | TK-05 | Run on the local demo with read-only permissions. Publish a short job summary without traces. |
| TK-07 | Test alternative implementations | 6 | TK-06 | Compare a manual script and axe with the same fixtures. Repeat clean runs and log noise. |
| TK-08 | Package the pilot | 6 | TK-07 | Supply a short integration guide, one copyable journey and rollback instructions for a partner. |

See [backlog.csv](backlog.csv) for editable tickets in the suggested sequence. Use one issue per row. Close an issue only with linked evidence. A submitted example is a starting point for implementation.

### Acceptance scenarios

| Scenario | Title | Action or condition | Expected evidence |
| --- | --- | --- | --- |
| TK-QA-01 | Happy path | Tab to all controls, submit with Enter | The intended confirmation is visible and receives the expected focus. |
| TK-QA-02 | Wrong focus | Open the broken modal | Record the first divergent target even if the page still looks correct. |
| TK-QA-03 | Recovery | Send an invalid value and correct it | The keyboard reaches the error, the field and then success. |
| TK-QA-04 | False success | Show a submit button without confirmation | Never mark the journey complete. |
| TK-QA-05 | Timeout | Delay page startup beyond the budget | Mark inconclusive and show the setup phase. |
| TK-QA-06 | Privacy | Use a unique synthetic secret as input | No report, log or artifact contains that value. |
| TK-QA-07 | Benign edit | Add an unrelated footer after the form | A valid path stays green. Review a new optional link separately. |
| TK-QA-08 | Stability | Run the clean fixture 30 times | Zero false blocks before enabling a blocking job. |

All scenarios in [acceptance.csv](acceptance.csv) describe the intended full product. The small automated tests exercise a subset of its decision logic. Run the acceptance scenarios separately when the product exists.

## Field plan

### Find a partner

Recruit one maintainer of an open-source intake form and a willing keyboard user. Ask where they last got stuck. Agree on the expected route, accessible test format and recognition or compensation before asking for review.

### Establish a comparison

Run six paired, synthetic regressions through the current suite and through TaskKeys. Time setup and diagnosis. Repeat the clean path 30 times. Keep the first two weeks of partner CI advisory.

### Measure the outcome

Count independently reproduced blockers that a maintainer fixes and a keyboard user confirms, divided by all reproduced blockers. Record each step where the user still needed help. Keep seeded bugs separate.

### When to expand

Advance when all six planted failures are caught, 30 clean runs have zero false blocks and one external team keeps a verified fix and its test for two weeks. If no real bug is found, report only technical validation.

### Failure mode and stop rule

A green build can create false assurance. Label the exact task and browser covered. Keep human review of visible focus, reading order and assistive technology. Disable unreliable checks instead of hiding them with retries.

### If the pilot disappoints

If a plain Playwright test is equally quick to maintain, contribute the fixture and guide upstream. If the library earns repeat use, add Firefox and WebKit after checking platform-specific keyboard settings.

### Ownership and upkeep

Allow 2 hours a month for dependency upgrades and fixture reruns. The adopting team owns its journey and any changes to expected focus.

### Record a result

Use [pilot-counts.csv](pilot-counts.csv) as a **blank template**. Save a working copy privately outside Git before adding aggregate counts. Never commit field records. An empty cell means unknown. Record an explicit 0 for a measured zero. Skip ratios with zero or unknown denominators.

Use fixed_and_confirmed_by_user / reproduced_real_blockers. If the denominator is zero, record the rate as unknown. A single unresolved major barrier warrants discussion even with a high rate.

Use a short written decision at the end of the trial. Describe the comparison, missing data, costs and other explanations. Say what happened to people, whether anything went wrong and who will take the next action.

## A first request for Claude Pro or ChatGPT Plus

> Generate a paired HTML fixture with a working dialog and a keyboard regression. Write a Playwright test from page load to confirmation. Prohibit mouse, focus shortcuts and raw text in logs. Explain which user experience still needs a human check.

Provide only synthetic examples. Ask for a focused diff, one failing test and a local command to verify it. Review the code and rerun the test before merging.

## Sources and alternatives

01. [WebAIM  •  The WebAIM Million, February 2026](https://webaim.org/projects/million/)  
One million home pages. Automated results do not describe every page or task.

02. [W3C WAI  •  Understanding keyboard access](https://www.w3.org/WAI/WCAG22/Understanding/keyboard)  
Who benefits from keyboard operation and what the criterion covers.

03. [W3C WAI  •  Evaluating web accessibility](https://www.w3.org/WAI/test-evaluate/)  
Why automated findings need human evaluation.

04. [Playwright  •  Accessibility testing](https://playwright.dev/docs/accessibility-testing)  
Examples of state-specific scanning with axe and limits of automation.

05. [GitHub  •  msdordel / wcag-playwright-suite](https://github.com/msdordel/wcag-playwright-suite)  
A reference suite with keyboard, focus and tab-order checks.
