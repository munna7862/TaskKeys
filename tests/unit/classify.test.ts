// TK-04 part 1: unit tests for result classification. Synthetic observations only.
import test from 'node:test'
import assert from 'node:assert/strict'
import { classify } from '../../src/result/classify.ts'
import type { DeclaredJourney, RunObservation, StepObservation } from '../../src/result/types.ts'

const journey: DeclaredJourney = {
  id: 'recovery',
  stepIds: ['reach_topic', 'reach_submit', 'submit_empty', 'correct_empty', 'submit_valid'],
  checkpointIds: ['topic_field', 'submit_button', 'correct_button', 'confirmation'],
}

const passed = (id: string): StepObservation => ({ id, result: 'passed', elapsedMs: 40 })
const allPassed = () => journey.stepIds.map(passed)

function run(overrides: Partial<RunObservation> = {}): RunObservation {
  return { journeyId: 'recovery', contract: 'valid', setup: 'ok', steps: allPassed(), outcome: 'seen', elapsedMs: 812.4, ...overrides }
}

function divergedAt(index: number, step: Partial<StepObservation>): RunObservation {
  const steps = journey.stepIds.slice(0, index).map(passed)
  steps.push({ id: journey.stepIds[index], result: 'focus_mismatch', elapsedMs: 1500, ...step })
  return run({ steps, outcome: 'not_reached' })
}

test('completed needs every declared step and the positive outcome', () => {
  assert.deepEqual(classify(run(), journey), { journeyId: 'recovery', status: 'completed', elapsedMs: 812 })
})

test('all steps passing without the outcome is never completed (false success)', () => {
  assert.deepEqual(classify(run({ outcome: 'missing' }), journey), {
    journeyId: 'recovery', status: 'review', reason: 'outcome_missing', elapsedMs: 812,
  })
})

test('an outcome timeout is inconclusive, not a barrier', () => {
  assert.equal(classify(run({ outcome: 'timeout' }), journey).status, 'inconclusive')
  assert.equal(classify(run({ outcome: 'timeout' }), journey).reason, 'outcome_timeout')
})

test('first focus divergence is review with the step and declared target', () => {
  assert.deepEqual(classify(divergedAt(2, { observed: 'submit_button' }), journey), {
    journeyId: 'recovery', status: 'review', reason: 'focus_mismatch', step: 'submit_empty', observed: 'submit_button', elapsedMs: 812,
  })
})

test('assertion divergence is review', () => {
  const result = classify(divergedAt(3, { result: 'assertion_mismatch', observed: 'topic_field' }), journey)
  assert.equal(result.status, 'review')
  assert.equal(result.reason, 'assertion_mismatch')
  assert.equal(result.step, 'correct_empty')
})

test('a step timeout without a verified mismatch is inconclusive', () => {
  assert.deepEqual(classify(divergedAt(1, { result: 'timeout' }), journey), {
    journeyId: 'recovery', status: 'inconclusive', reason: 'step_timeout', step: 'reach_submit', elapsedMs: 812,
  })
})

test('infrastructure and contract problems are inconclusive with fixed reasons', () => {
  const cases: [RunObservation, string][] = [
    [run({ contract: 'invalid', steps: [], outcome: 'not_reached' }), 'invalid_contract'],
    [run({ contract: 'missing_token', steps: [], outcome: 'not_reached' }), 'missing_token'],
    [run({ setup: 'timeout', steps: [], outcome: 'not_reached' }), 'setup_timeout'],
    [run({ setup: 'error', steps: [], outcome: 'not_reached' }), 'browser_error'],
    [divergedAt(0, { result: 'ambiguous' }), 'ambiguous_checkpoint'],
    [divergedAt(0, { result: 'browser_error' }), 'browser_error'],
    [divergedAt(4, { result: 'navigated' }), 'unexpected_navigation'],
  ]
  for (const [observation, reason] of cases) {
    const result = classify(observation, journey)
    assert.equal(result.status, 'inconclusive', reason)
    assert.equal(result.reason, reason)
  }
})

test('blocker only when an independent run reproduces the same divergence', () => {
  const first = divergedAt(2, { observed: 'submit_button' })
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { observed: 'submit_button' }) }).status, 'blocker')
  // Different target, different step, a timeout or a completed rerun keep it at review.
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { observed: 'no_focus' }) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: divergedAt(1, { observed: 'submit_button' }) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { result: 'timeout' }) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: run() }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: { junk: true } }).status, 'review')
})

test('a missing outcome reproduced twice is a blocker', () => {
  assert.equal(classify(run({ outcome: 'missing' }), journey, { reproduction: run({ outcome: 'missing' }) }).status, 'blocker')
})

test('reproduction never upgrades a completed or inconclusive run', () => {
  assert.equal(classify(run(), journey, { reproduction: run({ outcome: 'missing' }) }).status, 'completed')
  const timedOut = divergedAt(1, { result: 'timeout' })
  assert.equal(classify(timedOut, journey, { reproduction: timedOut }).status, 'inconclusive')
})

test('malformed observations are inconclusive, never completed', () => {
  const bad: unknown[] = [
    null, 'completed', [], {},
    run({ journeyId: 'submit' }),
    run({ steps: allPassed().slice(0, 3) }), // stopped early with every step passed
    run({ steps: [...allPassed(), passed('extra_step')] }),
    run({ steps: allPassed().reverse() }),
    run({ steps: [passed('reach_topic'), { id: 'reach_submit', result: 'focus_mismatch', elapsedMs: 1 }, ...allPassed().slice(2)] }),
    run({ elapsedMs: -1 }),
    run({ elapsedMs: Number.NaN }),
    run({ outcome: 'not_reached' }),
    { ...run(), outcome: 'great' },
    { ...run(), contract: 'probably' },
    divergedAt(2, { result: 'clicked' as StepObservation['result'] }),
    { ...divergedAt(2, {}), outcome: 'seen' }, // a divergence cannot also complete
  ]
  for (const observation of bad) {
    const result = classify(observation, journey)
    assert.equal(result.status, 'inconclusive', JSON.stringify(observation)?.slice(0, 80))
    assert.equal(result.reason, 'invalid_observation')
  }
})

test('an invalid declared journey is inconclusive', () => {
  for (const declared of [
    { ...journey, id: 'Bad Id' },
    { ...journey, stepIds: [] },
    { ...journey, stepIds: ['a', 'a'] },
    { ...journey, checkpointIds: ['ok', '<script>'] },
  ]) {
    assert.deepEqual(classify(run(), declared), { journeyId: 'unknown_journey', status: 'inconclusive', reason: 'invalid_contract', elapsedMs: 0 })
  }
})

test('undeclared or unsafe targets collapse to a fixed code', () => {
  for (const observed of ['background_link', 'Submit', '<b>x</b>', undefined, 42]) {
    const result = classify(divergedAt(2, { observed: observed as string }), journey)
    assert.equal(result.observed, 'undeclared')
  }
  assert.equal(classify(divergedAt(2, { observed: 'no_focus' }), journey).observed, 'no_focus')
})

test('planted secrets in any field never reach the result (TK-QA-06 at classifier level)', () => {
  const secret = 'tk_planted_secret_7f3a9c'
  const probes: unknown[] = [
    divergedAt(2, { observed: secret }),
    { ...divergedAt(2, {}), note: secret, page: `<p>${secret}</p>` },
    run({ journeyId: secret }),
    { ...run(), steps: allPassed().map(s => ({ ...s, text: secret })) },
    { ...run(), outcome: 'missing', error: new Error(secret).stack },
  ]
  for (const observation of probes) {
    for (const reproduction of [undefined, observation]) {
      const out = JSON.stringify(classify(observation, journey, { reproduction }))
      assert.ok(!out.includes(secret), out)
      assert.ok(!out.includes('tk_planted'), out)
    }
  }
})

test('results contain only allowlisted keys', () => {
  const allowed = new Set(['journeyId', 'status', 'reason', 'step', 'observed', 'elapsedMs'])
  for (const observation of [run(), divergedAt(2, { observed: 'submit_button' }), run({ outcome: 'missing' }), { garbage: 1 }]) {
    for (const key of Object.keys(classify(observation, journey))) assert.ok(allowed.has(key), key)
  }
})
