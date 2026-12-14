import { strict as assert } from 'node:assert'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { playwrightConfigViolations, workflowViolations } from '../../src/ci/policy.ts'

const SAFE = `name: tests
on:
  pull_request:
permissions:
  contents: read
jobs:
  t:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567 # v4
        with:
          persist-credentials: false
      - run: npm ci
`

test('every workflow in the repo is read-only, pinned and secret-free', () => {
  const dir = '.github/workflows'
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))
  assert.ok(files.length > 0)
  for (const f of files) assert.deepEqual(workflowViolations(readFileSync(`${dir}/${f}`, 'utf8')), [], f)
})

test('playwright config keeps traces, screenshots and video off with no retries', () => {
  assert.deepEqual(playwrightConfigViolations(readFileSync('playwright.config.ts', 'utf8')), [])
})

test('the safe baseline passes', () => {
  assert.deepEqual(workflowViolations(SAFE), [])
})

test('planted unsafe workflows are each caught', () => {
  const step = (extra: string) => SAFE + extra
  const cases: Array<[string, string]> = [
    [SAFE.replace('contents: read', 'contents: write'), 'write_or_broad_permission'],
    [SAFE.replace('permissions:\n  contents: read', 'permissions: write-all'), 'write_or_broad_permission'],
    [SAFE.replace('permissions:\n  contents: read', 'permissions: read-all'), 'write_or_broad_permission'],
    [SAFE.replace('    runs-on:', '    permissions: { contents: write }\n    runs-on:'), 'unrecognized_permissions'],
    [SAFE.replace('    runs-on:', '    permissions: { contents: read }\n    runs-on:'), 'unrecognized_permissions'],
    [SAFE.replace('    runs-on:', '    permissions:\n      contents: write\n    runs-on:'), 'write_or_broad_permission'],
    [SAFE.replace('    runs-on:', '    permissions:\n      id-token: ${{ x }}\n    runs-on:'), 'unrecognized_permissions'],
    [SAFE.replace('  contents: read', '  contents: read\n  issues: read'), 'top_level_not_read_only'],
    [SAFE.replace('  pull_request:', '  pull_request_target:'), 'pull_request_target'],
    [SAFE.replace('  pull_request:', '  workflow_run:'), 'workflow_run'],
    [step('      - run: echo ${{ secrets.PLANTED_TOKEN }}\n'), 'uses_secrets'],
    [step("      - run: echo ${{ secrets['PLANTED_TOKEN'] }}\n"), 'uses_secrets'],
    [step('      - run: echo ${{ github.token }}\n'), 'uses_secrets'],
    [step('      - run: echo "prefix # ${{ secrets.PLANTED_TOKEN }}"\n'), 'uses_secrets'],
    [step('      - run: echo ok # ${{ secrets.PLANTED_TOKEN }}\n'), 'uses_secrets'],
    [step('      - run: echo "$GITHUB_TOKEN"\n'), 'uses_secrets'],
    [step('      - uses: actions/setup-node@0123456789abcdef0123456789abcdef01234567\n        with:\n          cache: npm\n'), 'publishes_files'],
    [step('      - uses: actions/upload-artifact@0123456789abcdef0123456789abcdef01234567\n'), 'publishes_files'],
    [step('      - uses: actions/cache@0123456789abcdef0123456789abcdef01234567\n'), 'publishes_files'],
    [step('      - run: npm publish\n'), 'publishes_package'],
    [SAFE.replace(/@[0-9a-f]{40}/, '@v4'), 'unpinned_action'],
    [SAFE.replace('          persist-credentials: false\n', ''), 'persisted_credentials'],
    // A second checkout needs its own persist-credentials: false.
    [step('      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567\n      - run: git log\n'), 'persisted_credentials'],
    [step('      - name: second\n        uses: actions/checkout@0123456789abcdef0123456789abcdef01234567\n        with:\n          fetch-depth: 0\n'), 'persisted_credentials'],
    [SAFE.replace('permissions:\n  contents: read\n', ''), 'top_level_not_read_only'],
  ]
  for (const [text, want] of cases) assert.ok(workflowViolations(text).includes(want), `${want}\n${workflowViolations(text)}`)
  // A second checkout with its own setting is fine; an empty inline map is fine.
  assert.deepEqual(workflowViolations(step('      - name: second\n        uses: actions/checkout@0123456789abcdef0123456789abcdef01234567\n        with:\n          persist-credentials: false\n')), [])
  assert.deepEqual(workflowViolations(SAFE.replace('    runs-on:', '    permissions: {}\n    runs-on:')), [])
})

test('planted unsafe playwright settings are each caught', () => {
  const ok = "reporter: process.env.CI ? [['json', { outputFile: 'ci-out/browser.json' }]] : 'list',\n  retries: 0,\n  use: { trace: 'off', screenshot: 'off', video: 'off' },\n  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],"
  assert.deepEqual(playwrightConfigViolations(ok), [])
  const cases: Array<[string, string]> = [
    [ok.replace("trace: 'off'", "trace: 'on'"), 'trace_not_off'],
    [ok.replace(", video: 'off'", ''), 'video_not_off'],
    [ok.replace("screenshot: 'off'", 'screenshot: mode'), 'screenshot_not_off'],
    // A project override after the top-level off.
    [ok.replace("use: { ...devices['Desktop Chrome'] }", "use: { ...devices['Desktop Chrome'], trace: 'on', screenshot: 'only-on-failure' }"), 'trace_not_off'],
    [ok.replace("use: { ...devices['Desktop Chrome'] }", "use: { ...devices['Desktop Chrome'], screenshot: 'on' }"), 'screenshot_not_off'],
    [ok.replace('retries: 0', 'retries: 2'), 'retries_hide_flakes'],
    [ok.replace('retries: 0', 'retries: process.env.CI ? 2 : 0'), 'retries_hide_flakes'],
    [ok.replace("[['json'", "[['html'], ['json'"), 'html_report'],
    [ok.replace("[['json'", "[['list'], ['json'"), 'ci_reporter_prints_details'],
    [ok.replace("[['json'", "[['github'], ['json'"), 'ci_reporter_prints_details'],
    [ok.replace("'ci-out/browser.json'", "'/tmp/browser.json'"), 'report_outside_ci_out'],
  ]
  for (const [text, want] of cases) assert.ok(playwrightConfigViolations(text).includes(want), `${want}\n${playwrightConfigViolations(text)}`)
})

test('CI runs the same unit files as npm run test:unit, writing TAP only to a local file', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
  const files = (s: string) => s.split(' ').filter((p) => !p.startsWith('-') && p !== 'node')
  assert.deepEqual(files(scripts['test:unit:ci']), files(scripts['test:unit']))
  const flags = scripts['test:unit:ci'].split(' ').filter((p) => p.startsWith('--test-reporter'))
  assert.deepEqual(flags, ['--test-reporter=tap', '--test-reporter-destination=ci-out/unit.tap'])
})
