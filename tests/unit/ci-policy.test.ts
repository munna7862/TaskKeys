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
  const cases: Array<[string, string]> = [
    [SAFE.replace('contents: read', 'contents: write'), 'write_permission'],
    [SAFE.replace('permissions:\n  contents: read', 'permissions: write-all'), 'broad_permissions'],
    [SAFE.replace('  pull_request:', '  pull_request_target:'), 'pull_request_target'],
    [SAFE.replace('  pull_request:', '  workflow_run:'), 'workflow_run'],
    [SAFE + '      - run: echo ${{ secrets.PLANTED_TOKEN }}\n', 'uses_secrets'],
    [SAFE + '      - uses: actions/upload-artifact@0123456789abcdef0123456789abcdef01234567\n', 'publishes_files'],
    [SAFE + '      - run: npm publish\n', 'publishes_package'],
    [SAFE.replace(/@[0-9a-f]{40}/, '@v4'), 'unpinned_action'],
    [SAFE.replace('          persist-credentials: false\n', ''), 'persisted_credentials'],
    [SAFE.replace('permissions:\n  contents: read\n', ''), 'missing_permissions'],
  ]
  for (const [text, want] of cases) assert.ok(workflowViolations(text).includes(want), want)
})

test('planted unsafe playwright settings are each caught', () => {
  const ok = "use: { trace: 'off', screenshot: 'off', video: 'off' }, retries: 0"
  assert.deepEqual(playwrightConfigViolations(ok), [])
  assert.deepEqual(playwrightConfigViolations(ok.replace("trace: 'off'", "trace: 'on'")), ['trace_not_off'])
  assert.deepEqual(playwrightConfigViolations(ok.replace(", video: 'off'", '')), ['video_not_off'])
  assert.deepEqual(playwrightConfigViolations(ok.replace('retries: 0', 'retries: 2')), ['retries_hide_flakes'])
  assert.deepEqual(playwrightConfigViolations(ok + ", reporter: 'html'"), ['html_report'])
})

test('CI runs the same unit files as npm run test:unit', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }
  const files = (s: string) => s.split(' ').filter((p) => !p.startsWith('-') && p !== 'node')
  assert.deepEqual(files(scripts['test:unit:ci']), files(scripts['test:unit']))
})
