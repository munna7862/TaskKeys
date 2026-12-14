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
  return {
    journeyId: 'recovery', runId: 'run_a', comparisonKey: 'recovery:repaired:v0.1:chromium',
    contract: 'valid', setup: 'ok', steps: allPassed(), outcome: 'seen', elapsedMs: 812.4, ...overrides,
  }
}

function divergedAt(index: number, step: Partial<StepObservation>, overrides: Partial<RunObservation> = {}): RunObservation {
  const steps = journey.stepIds.slice(0, index).map(passed)
  steps.push({ id: journey.stepIds[index], result: 'focus_mismatch', observed: 'no_focus', elapsedMs: 1500, ...step })
  return run({ steps, outcome: 'not_reached', ...overrides })
}

/** An independent rerun: same comparison key, a different run ID. */
const rerun = { runId: 'run_b' }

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
    [run({ contract: 'invalid', setup: 'not_started', steps: [], outcome: 'not_reached' }), 'invalid_contract'],
    [run({ contract: 'missing_token', setup: 'not_started', steps: [], outcome: 'not_reached' }), 'missing_token'],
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
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { observed: 'submit_button' }, rerun) }).status, 'blocker')
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { observed: 'no_focus' }, rerun) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: divergedAt(1, { observed: 'submit_button' }, rerun) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { result: 'timeout' }, rerun) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: run(rerun) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: { junk: true } }).status, 'review')
})

test('no blocker without proof of a separate run under the same conditions', () => {
  const first = divergedAt(2, { observed: 'submit_button' })
  const same = (overrides: Partial<RunObservation>) => classify(first, journey, { reproduction: divergedAt(2, { observed: 'submit_button' }, overrides) }).status
  assert.equal(classify(first, journey, { reproduction: first }).status, 'review', 'the same object')
  assert.equal(same({}), 'review', 'the same run ID')
  assert.equal(same({ runId: 'run_b', comparisonKey: 'recovery:repaired:v0.1:firefox' }), 'review', 'different conditions')
  assert.equal(same({ runId: 'run_b', comparisonKey: undefined }), 'review', 'no comparison key')
  assert.equal(same({ runId: undefined }), 'review', 'no run ID')
  const unkeyed = divergedAt(2, { observed: 'submit_button' }, { runId: undefined, comparisonKey: undefined })
  assert.equal(classify(unkeyed, journey, { reproduction: divergedAt(2, { observed: 'submit_button' }, { runId: 'run_b', comparisonKey: undefined }) }).status, 'review')
})

test('a redacted target never upgrades to blocker', () => {
  const first = divergedAt(2, { observed: 'background_link' })
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { observed: 'footer_link' }, rerun) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: divergedAt(2, { observed: 'background_link' }, rerun) }).status, 'review')
})

test('a focus mismatch without an observed target is not a verified divergence', () => {
  const result = classify(divergedAt(2, { observed: undefined }), journey)
  assert.equal(result.status, 'inconclusive')
  assert.equal(result.reason, 'invalid_observation')
})

test('an assertion mismatch reproduces only with the same assertion index and checkpoint', () => {
  const at = (detail: Partial<StepObservation>, overrides: Partial<RunObservation> = {}) =>
    divergedAt(3, { result: 'assertion_mismatch', observed: undefined, ...detail }, overrides)
  const first = at({ assertionIndex: 1, expected: 'correct_button' })
  assert.deepEqual(classify(first, journey), { journeyId: 'recovery', status: 'review', reason: 'assertion_mismatch', step: 'correct_empty', elapsedMs: 812 })
  assert.equal(classify(first, journey, { reproduction: at({ assertionIndex: 1, expected: 'correct_button' }, rerun) }).status, 'blocker')
  assert.equal(classify(first, journey, { reproduction: at({ assertionIndex: 2, expected: 'correct_button' }, rerun) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: at({ assertionIndex: 1, expected: 'topic_field' }, rerun) }).status, 'review')
  assert.equal(classify(first, journey, { reproduction: at({}, rerun) }).status, 'review')
  // Without assertion detail there is nothing to compare, so it stays at review.
  assert.equal(classify(at({}), journey, { reproduction: at({}, rerun) }).status, 'review')
})

test('assertion detail never reaches the result and must be well formed', () => {
  const out = JSON.stringify(classify(divergedAt(3, { result: 'assertion_mismatch', assertionIndex: 2, expected: 'topic_field' }), journey))
  assert.ok(!out.includes('assertionIndex') && !out.includes('expected'), out)
  for (const detail of [{ assertionIndex: 0 }, { assertionIndex: 9 }, { assertionIndex: 1.5 }, { expected: 'background_link' }, { expected: 'no_focus' }]) {
    assert.equal(classify(divergedAt(3, { result: 'assertion_mismatch', ...detail }), journey).reason, 'invalid_observation', JSON.stringify(detail))
  }
  assert.equal(classify(divergedAt(3, { observed: 'topic_field', assertionIndex: 1 }), journey).reason, 'invalid_observation', 'only assertion mismatches carry detail')
})

test('setup not_started goes with an invalid contract or missing token, and only then', () => {
  assert.equal(classify(run({ contract: 'invalid', steps: [], outcome: 'not_reached' }), journey).reason, 'invalid_observation')
  assert.equal(classify(run({ setup: 'not_started' }), journey).reason, 'invalid_observation')
})

test('a missing outcome reproduced in an independent run is a blocker', () => {
  assert.equal(classify(run({ outcome: 'missing' }), journey, { reproduction: run({ outcome: 'missing', ...rerun }) }).status, 'blocker')
  assert.equal(classify(run({ outcome: 'missing' }), journey, { reproduction: run({ outcome: 'missing' }) }).status, 'review')
})

test('reproduction never upgrades a completed or inconclusive run', () => {
  assert.equal(classify(run(), journey, { reproduction: run({ outcome: 'missing', ...rerun }) }).status, 'completed')
  const timedOut = divergedAt(1, { result: 'timeout' })
  assert.equal(classify(timedOut, journey, { reproduction: { ...timedOut, ...rerun } }).status, 'inconclusive')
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
    run({ runId: 'has spaces' }),
    run({ comparisonKey: 42 as unknown as string }),
    run({ runId: 'x'.repeat(129) }),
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
    { ...journey, checkpointIds: ['topic_field', 'topic_field'] },
    { ...journey, checkpointIds: ['no_focus'] },
    { ...journey, checkpointIds: ['undeclared'] },
    { ...journey, id: 'unknown_journey' },
    { ...journey, id: 'constructor' },
    { ...journey, stepIds: ['prototype'] },
    { ...journey, checkpointIds: ['__proto__'] },
  ]) {
    assert.deepEqual(classify(run(), declared), { journeyId: 'unknown_journey', status: 'inconclusive', reason: 'invalid_contract', elapsedMs: 0 })
  }
})

test('undeclared or unsafe targets collapse to a fixed code', () => {
  for (const observed of ['background_link', 'Submit', '<b>x</b>', '']) {
    const result = classify(divergedAt(2, { observed }), journey)
    assert.equal(result.status, 'review')
    assert.equal(result.observed, 'undeclared')
  }
  assert.equal(classify(divergedAt(2, { observed: 42 as unknown as string }), journey).reason, 'invalid_observation')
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
    for (const reproduction of [undefined, observation, { ...(observation as object), runId: 'run_b' }]) {
      const out = JSON.stringify(classify(observation, journey, { reproduction }))
      assert.ok(!out.includes(secret), out)
      assert.ok(!out.includes('tk_planted'), out)
    }
  }
})

test('results contain only allowlisted keys', () => {
  const allowed = new Set(['journeyId', 'status', 'reason', 'step', 'observed', 'elapsedMs'])
  const blocker = classify(run({ outcome: 'missing' }), journey, { reproduction: run({ outcome: 'missing', ...rerun }) })
  assert.equal(blocker.status, 'blocker')
  for (const result of [blocker, ...[run(), divergedAt(2, { observed: 'submit_button' }), run({ outcome: 'missing' }), { garbage: 1 }].map(o => classify(o, journey))]) {
    for (const key of Object.keys(result)) assert.ok(allowed.has(key), key)
    assert.ok(!JSON.stringify(result).includes('run_'), 'run IDs stay internal')
    assert.ok(!JSON.stringify(result).includes('chromium'), 'comparison keys stay internal')
  }
})
