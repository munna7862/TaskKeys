import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { prepareJourney } from '../../src/runner/contract.mts'

const journey = () => JSON.parse(readFileSync('docs/pilot/journey.json', 'utf8'))

test('the copyable pilot journey is a valid owned-app contract for its placeholder origin', () => {
  const result = prepareJourney(journey(), {
    rootDir: process.cwd(),
    allowedOrigins: ['http://127.0.0.1:4173'],
    tokens: { answer: 'Synthetic pilot answer' },
  })
  assert.ok(result.ok)
  assert.equal(result.value.declared.id, 'apply_submit')
  assert.equal(result.value.journey.start.kind, 'owned-app')
})

test('the copyable pilot journey is refused without an explicitly allowed origin', () => {
  const result = prepareJourney(journey(), { rootDir: process.cwd(), tokens: { answer: 'x' } })
  assert.deepEqual(result, { ok: false, reason: 'invalid_contract' })
})

test('the integration guide shows exactly the test code that CI runs', () => {
  const spec = readFileSync('tests/pilot/partner-example.spec.mts', 'utf8')
  const m = spec.match(/\/\/ pilot-snippet:start\n([\s\S]*?)\/\/ pilot-snippet:end/)
  assert.ok(m, 'snippet markers missing')
  const guide = readFileSync('docs/pilot/INTEGRATION.md', 'utf8')
  assert.ok(guide.includes('```ts\n' + m[1] + '```'), 'INTEGRATION.md snippet differs from the pilot spec')
})
