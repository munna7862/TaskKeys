import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { runJourney } from '../../src/runner/run.mts'
import type { Journey } from '../../src/runner/contract.mts'
import { classify } from '../../src/result/classify.ts'

for (const variant of ['repaired', 'skipped-correction', 'missing-confirmation', 'wrong-outcome']) {
  test('repeat empty submission: ' + variant, async ({ context, browserName }) => {
    const journey: Journey = JSON.parse(readFileSync(new URL('../../contracts/examples/recovery.json', import.meta.url), 'utf8'))
    if (journey.start.kind !== 'local-fixture') throw Error('fixture required')
    if (variant === 'wrong-outcome') journey.outcome.text = 'Different success'
    else journey.start.variant = variant
    const repeat = journey.steps.slice(1, 5).map(step => ({ ...step, id: 'repeat_' + step.id }))
    journey.steps.splice(5, 0, ...repeat)
    const { observation, declared } = await runJourney(context, journey, {
      rootDir: process.cwd(), comparisonKey: browserName, tokens: { answer: 'Synthetic topic' },
    })
    expect(observation.setup).toBe('ok')
    const stop = variant === 'skipped-correction' ? 'submit_empty'
      : variant === 'missing-confirmation' ? 'submit_valid' : undefined
    const expected = stop ? journey.steps.slice(0, journey.steps.findIndex(s => s.id === stop) + 1) : journey.steps
    expect(observation.steps.map(s => [s.id, s.result])).toEqual(
      expected.map(s => [s.id, s.id === stop ? 'focus_mismatch' : 'passed']))
    expect(observation.outcome).toBe(stop ? 'not_reached' : variant === 'wrong-outcome' ? 'missing' : 'seen')
    expect(classify(observation, declared).status).toBe(variant === 'repaired' ? 'completed' : 'review')
  })
}
