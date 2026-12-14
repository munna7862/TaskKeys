// TK-04 part 1: classify one keyboard journey run without echoing page data.
//
// completed     every declared step passed and the positive outcome was seen
// review        a verified first divergence (focus, assertion or missing outcome)
// blocker       the same first divergence reproduced in an independent run
//               (for an assertion: the same assertion index and checkpoint)
// inconclusive  anything else: bad contract or token, setup or step timeout,
//               ambiguous target, browser error, navigation, malformed input
//
// A timeout alone is never a barrier. Inputs are treated as untrusted: only IDs
// that match the declared journey and fixed codes are copied into a result.

import {
  FIXED_TARGETS, OUTCOMES, RESERVED_IDS, STEP_RESULTS,
  type DeclaredJourney, type JourneyResult, type ReasonCode, type RunObservation, type StepObservation,
} from './types.ts'

const SAFE_ID = /^[a-z][a-z0-9_]{0,63}$/
const UNKNOWN_JOURNEY = 'unknown_journey'
const MAX_ELAPSED_MS = 24 * 60 * 60 * 1000

export interface ClassifyOptions {
  /** A second, independent run of the same journey on a fresh setup. */
  reproduction?: unknown
}

const PROVENANCE = /^[A-Za-z0-9._:-]{1,128}$/
const isSafeId = (value: unknown): value is string =>
  typeof value === 'string' && SAFE_ID.test(value) && !(RESERVED_IDS as readonly string[]).includes(value)
const unique = (values: readonly string[]) => new Set(values).size === values.length
const isElapsed = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_ELAPSED_MS
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function validDeclared(declared: DeclaredJourney): boolean {
  if (!isObject(declared) || !isSafeId(declared.id)) return false
  if (!Array.isArray(declared.stepIds) || declared.stepIds.length === 0 || !declared.stepIds.every(isSafeId)) return false
  if (!unique(declared.stepIds)) return false
  return Array.isArray(declared.checkpointIds) && declared.checkpointIds.every(isSafeId) && unique(declared.checkpointIds)
}

function safeTarget(observed: unknown, declared: DeclaredJourney): string {
  if (typeof observed !== 'string') return 'undeclared'
  if (declared.checkpointIds.includes(observed)) return observed
  return (FIXED_TARGETS as readonly string[]).includes(observed) ? observed : 'undeclared'
}

/** Validate a raw observation against the declared journey; undefined if malformed. */
function parse(raw: unknown, declared: DeclaredJourney): RunObservation | undefined {
  if (!isObject(raw) || raw.journeyId !== declared.id) return undefined
  if (!['valid', 'invalid', 'missing_token'].includes(raw.contract as string)) return undefined
  if (!['ok', 'timeout', 'error', 'not_started'].includes(raw.setup as string)) return undefined
  // A run starts only from a valid contract with every token resolved.
  if ((raw.contract === 'valid') === (raw.setup === 'not_started')) return undefined
  if (!(OUTCOMES as readonly string[]).includes(raw.outcome as string)) return undefined
  if (!isElapsed(raw.elapsedMs) || !Array.isArray(raw.steps)) return undefined
  if (raw.steps.length > declared.stepIds.length) return undefined
  for (const key of ['runId', 'comparisonKey'] as const) {
    if (raw[key] !== undefined && (typeof raw[key] !== 'string' || !PROVENANCE.test(raw[key] as string))) return undefined
  }
  const steps: StepObservation[] = []
  for (let i = 0; i < raw.steps.length; i++) {
    const step = raw.steps[i]
    if (!isObject(step) || step.id !== declared.stepIds[i]) return undefined
    if (!(STEP_RESULTS as readonly string[]).includes(step.result as string) || !isElapsed(step.elapsedMs)) return undefined
    // Steps stop at the first result that is not `passed`.
    if (step.result !== 'passed' && i !== raw.steps.length - 1) return undefined
    // A focus mismatch must say what held focus; without it nothing was verified.
    if (step.result === 'focus_mismatch' && typeof step.observed !== 'string') return undefined
    // Assertion detail is optional, but must be well formed when present.
    if (step.assertionIndex !== undefined && !(step.result === 'assertion_mismatch' && Number.isInteger(step.assertionIndex) && (step.assertionIndex as number) >= 1 && (step.assertionIndex as number) <= 8)) return undefined
    if (step.expected !== undefined && !(step.result === 'assertion_mismatch' && declared.checkpointIds.includes(step.expected as string))) return undefined
    steps.push({
      id: step.id as string, result: step.result as StepObservation['result'], observed: step.observed as string | undefined,
      assertionIndex: step.assertionIndex as number | undefined, expected: step.expected as string | undefined, elapsedMs: step.elapsedMs,
    })
  }
  return {
    journeyId: declared.id,
    runId: raw.runId as string | undefined,
    comparisonKey: raw.comparisonKey as string | undefined,
    contract: raw.contract as RunObservation['contract'],
    setup: raw.setup as RunObservation['setup'],
    steps,
    outcome: raw.outcome as RunObservation['outcome'],
    elapsedMs: raw.elapsedMs,
  }
}

const STEP_REASON: Record<Exclude<StepObservation['result'], 'passed'>, ReasonCode> = {
  focus_mismatch: 'focus_mismatch',
  assertion_mismatch: 'assertion_mismatch',
  timeout: 'step_timeout',
  ambiguous: 'ambiguous_checkpoint',
  browser_error: 'browser_error',
  navigated: 'unexpected_navigation',
}

/** Classify one run on its own, before any reproduction is considered. */
function single(raw: unknown, declared: DeclaredJourney): JourneyResult {
  const run = parse(raw, declared)
  const id = declared.id
  if (!run) return { journeyId: id, status: 'inconclusive', reason: 'invalid_observation', elapsedMs: 0 }
  const elapsedMs = Math.round(run.elapsedMs)
  const inconclusive = (reason: ReasonCode, step?: string): JourneyResult =>
    step ? { journeyId: id, status: 'inconclusive', reason, step, elapsedMs } : { journeyId: id, status: 'inconclusive', reason, elapsedMs }

  if (run.contract === 'invalid') return inconclusive('invalid_contract')
  if (run.contract === 'missing_token') return inconclusive('missing_token')
  if (run.setup === 'timeout') return inconclusive('setup_timeout')
  if (run.setup === 'error') return inconclusive('browser_error')

  const last = run.steps[run.steps.length - 1]
  if (last && last.result !== 'passed') {
    if (run.outcome !== 'not_reached') return inconclusive('invalid_observation')
    const reason = STEP_REASON[last.result]
    if (last.result === 'focus_mismatch' || last.result === 'assertion_mismatch') {
      const result: JourneyResult = { journeyId: id, status: 'review', reason, step: last.id, elapsedMs }
      if (last.observed !== undefined) result.observed = safeTarget(last.observed, declared)
      return result
    }
    return inconclusive(reason, last.id)
  }

  // Every reported step passed: the run must have covered every declared step.
  if (run.steps.length !== declared.stepIds.length) return inconclusive('invalid_observation')
  switch (run.outcome) {
    case 'seen': return { journeyId: id, status: 'completed', elapsedMs }
    case 'missing': return { journeyId: id, status: 'review', reason: 'outcome_missing', elapsedMs }
    case 'timeout': return inconclusive('outcome_timeout')
    default: return inconclusive('invalid_observation')
  }
}

/** Same verified first divergence: step, reason and a target that is not redacted. */
const sameDivergence = (a: JourneyResult, b: JourneyResult) =>
  a.status === 'review' && b.status === 'review' && a.reason === b.reason && a.step === b.step &&
  a.observed === b.observed && a.observed !== 'undeclared'

/** Both runs name the same failed assertion (index and declared checkpoint). */
function sameAssertion(a: unknown, b: unknown, declared: DeclaredJourney): boolean {
  const lastA = parse(a, declared)?.steps.at(-1)
  const lastB = parse(b, declared)?.steps.at(-1)
  if (!lastA || !lastB || lastA.assertionIndex === undefined || lastA.expected === undefined) return false
  return lastA.assertionIndex === lastB.assertionIndex && lastA.expected === lastB.expected
}

/** Two distinct runs under the same comparison conditions, as declared by the caller. */
function independent(first: unknown, second: unknown): boolean {
  if (first === second || !isObject(first) || !isObject(second)) return false
  const ids = [first.runId, second.runId, first.comparisonKey, second.comparisonKey]
  if (!ids.every(v => typeof v === 'string' && PROVENANCE.test(v))) return false
  return first.runId !== second.runId && first.comparisonKey === second.comparisonKey
}

/**
 * Classify a run. A `review` becomes a `blocker` only when a reproduction with a
 * different `runId` and the same `comparisonKey` shows the same first divergence
 * (step, reason and a declared or `no_focus` target). Provenance is never reported.
 */
export function classify(observation: unknown, declared: DeclaredJourney, options: ClassifyOptions = {}): JourneyResult {
  if (!validDeclared(declared)) return { journeyId: UNKNOWN_JOURNEY, status: 'inconclusive', reason: 'invalid_contract', elapsedMs: 0 }
  const first = single(observation, declared)
  if (first.status !== 'review' || options.reproduction === undefined) return first
  if (!independent(observation, options.reproduction)) return first
  const second = single(options.reproduction, declared)
  if (!sameDivergence(first, second)) return first
  if (first.reason === 'assertion_mismatch' && !sameAssertion(observation, options.reproduction, declared)) return first
  return { ...first, status: 'blocker' }
}
