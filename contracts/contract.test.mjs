// Contract design validation; the actual runtime semantic validator is TK-03.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const schema = read('./journey.schema.json')
const ajv = new Ajv2020({ strict: true, allErrors: true })
addFormats(ajv)
const validate = ajv.compile(schema)
const routes = ['submit', 'recovery', 'cancel']
const examples = routes.map(route => read(`./examples/${route}.json`))

for (const route of examples) {
  test(`TK-01: ${route.id} matches schema with unique referenced step IDs`, () => {
    assert.equal(validate(route), true, 'valid schema example')
    const ids = route.steps.map(step => step.id)
    assert.equal(new Set(ids).size, ids.length)
    assert.ok(Object.hasOwn(route.checkpoints, route.outcome.checkpoint))
    for (const step of route.steps) {
      assert.ok(Object.hasOwn(route.checkpoints, step.expectFocus))
      for (const assertion of step.assertions ?? []) {
        assert.ok(Object.hasOwn(route.checkpoints, assertion.checkpoint))
      }
    }
  })
}

const invalid = [
  ['mouse action', d => { d.steps[0].kind = 'click' }],
  ['raw input', d => { d.steps[1].value = 'synthetic-secret' }],
  ['unsafe key', d => { d.steps[0].key = 'Control+L' }],
  ['invalid ID', d => { d.id = 'Bad id' }],
  ['invalid timeout', d => { d.timeoutMs = 0 }],
  ['missing final outcome', d => { delete d.outcome }],
  ['path traversal', d => { d.start.path = '../private.html' }],
  ['unsupported version', d => { d.version = '0.2' }],
  ['arbitrary locator', d => { d.checkpoints.topic_field.selector = '#topic' }],
  ['unknown property', d => { d.debug = true }],
  ['empty final text', d => { d.outcome.text = '' }],
  ['unsupported role', d => { d.checkpoints.topic_field.role = 'invalidrole' }],
  ['unsafe token name', d => { d.steps[1].token = 'constructor' }],
  ['URL userinfo', d => { d.start = { kind: 'owned-app', url: 'https://fake:synthetic@example.invalid/form' } }],
  ['malformed URL', d => { d.start = { kind: 'owned-app', url: 'https:///form' } }],
  ['reserved checkpoint code', d => { d.checkpoints.no_focus = { role: 'button' } }],
  ['reserved journey code', d => { d.id = 'unknown_journey' }],
]
for (const [label, mutate] of invalid) {
  test(`TK-01: schema rejects ${label}`, () => {
    const input = structuredClone(examples[0])
    mutate(input)
    assert.equal(validate(input), false)
  })
}

test('TK-01: accepted contract roles/names agree with TK-02 fixture manifest', () => {
  const manifest = read('../fixtures/fixtures.json')
  for (const journey of examples) {
    assert.ok(Object.hasOwn(manifest.routes, journey.id))
    assert.equal(journey.start.path, manifest.fixture)
    assert.ok(manifest.variants.some(v => v.id === journey.start.variant))
    for (const [id, checkpoint] of Object.entries(journey.checkpoints)) {
      const actual = manifest.checkpoints[id]
      assert.ok(actual, 'checkpoint exists')
      assert.equal(actual.role, checkpoint.role)
      assert.equal(actual.name, checkpoint.name)
    }
  }
})
