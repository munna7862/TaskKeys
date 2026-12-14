import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { browserCounts, renderSummary, unitCounts } from '../../src/ci/summary.ts'

const TAP = 'TAP version 13\n# Subtest: secret-title https://example.invalid/x\nok 1 - secret-title\n# tests 48\n# suites 0\n# pass 47\n# fail 1\n# cancelled 0\n# skipped 0\n# todo 0\n# duration_ms 900\n'

test('unit counts come only from the TAP summary lines', () => {
  assert.deepEqual(unitCounts(TAP), { passed: 47, failed: 1, skipped: 0 })
  assert.equal(unitCounts('# pass 3\n'), undefined)
  assert.equal(unitCounts(undefined), undefined)
})

test('browser counts read stats only; flaky counts as failed; bad input is not run', () => {
  const json = JSON.stringify({
    stats: { expected: 40, unexpected: 1, flaky: 1, skipped: 0, duration: 1 },
    suites: [{ title: 'secret-title', specs: [{ file: '/private/path' }] }],
    errors: [{ message: 'PLANTED-SECRET-123' }],
  })
  assert.deepEqual(browserCounts(json), { passed: 40, failed: 2, skipped: 0 })
  assert.equal(browserCounts('{not json'), undefined)
  assert.equal(browserCounts(JSON.stringify({ stats: { expected: '40' } })), undefined)
  assert.equal(browserCounts(JSON.stringify({ stats: { expected: -1, unexpected: 0, flaky: 0, skipped: 0 } })), undefined)
})

test('summary holds counts and fixed words only, never planted content', () => {
  const json = JSON.stringify({
    stats: { expected: 42, unexpected: 0, flaky: 0, skipped: 0 },
    errors: [{ message: 'PLANTED-SECRET-123 https://example.invalid' }],
  })
  const text = renderSummary(unitCounts(TAP), browserCounts(json))
  assert.match(text, /\| Unit \| 47 \| 1 \| 0 \|/)
  assert.match(text, /\| Chromium fixtures \| 42 \| 0 \| 0 \|/)
  for (const bad of ['PLANTED', 'secret-title', 'example.invalid', '/private']) assert.ok(!text.includes(bad), bad)
  assert.match(renderSummary(undefined, undefined), /\| Unit \| not run \| not run \| not run \|/)
})

test('malformed or hostile counts render as not run, never raw input', () => {
  const planted = { passed: 'PLANTED_SECRET', failed: 0, skipped: 0 }
  const text = renderSummary(planted, { passed: 1e308, failed: 0, skipped: 0 })
  assert.ok(!text.includes('PLANTED'))
  assert.ok(!text.includes('e+308') && !text.includes('Infinity'))
  assert.match(text, /\| Unit \| not run \| not run \| not run \|/)
  assert.match(text, /\| Chromium fixtures \| not run \| not run \| not run \|/)
  assert.equal(browserCounts(JSON.stringify({ stats: { expected: 1, unexpected: 1e308, flaky: 1e308, skipped: 0 } })), undefined)
  assert.equal(browserCounts(JSON.stringify({ stats: { expected: 1.5, unexpected: 0, flaky: 0, skipped: 0 } })), undefined)
  assert.equal(browserCounts(JSON.stringify({ stats: null })), undefined)
  assert.equal(renderSummary(null, ['x']).includes('x |'), false)
})

test('TAP with repeated or oversized summary lines is not run', () => {
  assert.equal(unitCounts(TAP + '# pass 99\n'), undefined)
  assert.equal(unitCounts(TAP.replace('# pass 47', '# pass 99999999999')), undefined)
})
