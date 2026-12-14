// TK-04 result types. A runner observation goes in; a safe journey result comes out.
// Only declared IDs, fixed codes, status and rounded timings ever reach a result.

export const STEP_RESULTS = ['passed', 'focus_mismatch', 'assertion_mismatch', 'timeout', 'ambiguous', 'browser_error', 'navigated'] as const
export type StepResult = (typeof STEP_RESULTS)[number]

export const OUTCOMES = ['seen', 'missing', 'timeout', 'not_reached'] as const
export type OutcomeObservation = (typeof OUTCOMES)[number]

/** Fixed codes a runner may report as the focused target besides a declared checkpoint ID. */
export const FIXED_TARGETS = ['no_focus', 'undeclared'] as const
export type FixedTarget = (typeof FIXED_TARGETS)[number]

/** IDs a journey may not declare: fixed codes, the unknown-journey code and prototype names. */
export const RESERVED_IDS = ['no_focus', 'undeclared', 'unknown_journey', 'constructor', 'prototype', '__proto__'] as const

export interface StepObservation {
  id: string
  result: StepResult
  /** Declared checkpoint ID or a fixed target code. Anything else is reported as `undeclared`. */
  observed?: string
  /** Internal, never reported: which assertion of the step failed (1-based) and its declared checkpoint. */
  assertionIndex?: number
  expected?: string
  elapsedMs: number
}

/** What a TK-03 runner reports for one run. Steps stop at the first result that is not `passed`. */
export interface RunObservation {
  journeyId: string
  /**
   * Internal provenance, never reported. A blocker needs two runs with different
   * `runId`s and the same `comparisonKey`, which the caller derives from the same
   * journey, fixture variant, contract version, browser and synthetic inputs.
   * The classifier cannot prove the runs were physically independent.
   */
  runId?: string
  comparisonKey?: string
  contract: 'valid' | 'invalid' | 'missing_token'
  /** `not_started` exactly when the contract was invalid or a token was missing. */
  setup: 'ok' | 'timeout' | 'error' | 'not_started'
  steps: StepObservation[]
  outcome: OutcomeObservation
  elapsedMs: number
}

/** The parts of a journey contract the classifier needs. */
export interface DeclaredJourney {
  id: string
  stepIds: readonly string[]
  checkpointIds: readonly string[]
}

export const STATUSES = ['completed', 'review', 'blocker', 'inconclusive'] as const
export type ResultStatus = (typeof STATUSES)[number]

export const REASONS = [
  'focus_mismatch',
  'assertion_mismatch',
  'outcome_missing',
  'invalid_contract',
  'missing_token',
  'ambiguous_checkpoint',
  'setup_timeout',
  'step_timeout',
  'outcome_timeout',
  'browser_error',
  'unexpected_navigation',
  'invalid_observation',
] as const
export type ReasonCode = (typeof REASONS)[number]

export interface JourneyResult {
  journeyId: string
  status: ResultStatus
  reason?: ReasonCode
  /** Declared step ID of the first divergence. */
  step?: string
  /** Declared checkpoint ID or fixed target code focused at the divergence. */
  observed?: string
  elapsedMs: number
}
