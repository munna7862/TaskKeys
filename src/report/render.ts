// TK-05: report boundary for task-level classifier results. No I/O or page data.
import { REASONS, RESERVED_IDS, STATUSES, FIXED_TARGETS } from '../result/types.ts'
import type { DeclaredJourney, JourneyResult, ReasonCode, ResultStatus } from '../result/types.ts'

export type ReportEntry = { declared: DeclaredJourney; result: unknown }
export type JourneyReport = {
  schemaVersion: '1'
  counts: Record<ResultStatus, number>
  runs: JourneyResult[]
}
const MAX_RUNS = 1000
const MAX_ELAPSED = 24 * 60 * 60 * 1000
const ID = /^[a-z][a-z0-9_]{0,63}$/
const reserved = new Set<string>(RESERVED_IDS)
const divergenceReasons = new Set<ReasonCode>(['focus_mismatch','assertion_mismatch','outcome_missing'])
const fallback = (): JourneyResult => ({ journeyId:'unknown_journey',status:'inconclusive',reason:'invalid_observation',elapsedMs:0 })

const record = (value: unknown): value is object => typeof value === 'object' && value !== null && !Array.isArray(value)
// Read own data properties only, never a getter or inherited value.
function own(value: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(value,key)
  return descriptor && 'value' in descriptor ? descriptor.value : undefined
}
const safeId = (value:unknown): value is string => typeof value==='string' && ID.test(value) && !reserved.has(value)
function safeIds(value: unknown,max: number): string[] | undefined {
  if (!Array.isArray(value) || value.length < 1 || value.length > max) return
  const result: string[] = []
  for (let i=0;i<value.length;i++) {
    const id=own(value,String(i))
    if(!safeId(id))return
    result.push(id)
  }
  return new Set(result).size===result.length ? result : undefined
}
function normalize(entry:unknown): JourneyResult {
  try {
    if(!record(entry))return fallback()
    const declared=own(entry,'declared'), result=own(entry,'result')
    if(!record(declared)||!record(result))return fallback()
    const id=own(declared,'id')
    const stepIds=safeIds(own(declared,'stepIds'),128)
    const checkpointIds=safeIds(own(declared,'checkpointIds'),64)
    if(!safeId(id)||!stepIds||!checkpointIds) {
      // Preserve the classifier's fixed invalid-contract result without echoing
      // any invalid declaration or unexpected result fields.
      if(own(result,'journeyId')==='unknown_journey' && own(result,'status')==='inconclusive' && own(result,'reason')==='invalid_contract') {
        return {...fallback(),reason:'invalid_contract'}
      }
      return fallback()
    }
    if(own(result,'journeyId')!==id)return fallback()

    const status=own(result,'status')
    const reason=own(result,'reason')
    const step=own(result,'step')
    const observed=own(result,'observed')
    const elapsedMs=own(result,'elapsedMs')
    if(!(STATUSES as readonly unknown[]).includes(status) ||
      typeof elapsedMs!=='number'||!Number.isInteger(elapsedMs)||elapsedMs<0||elapsedMs>MAX_ELAPSED)return fallback()
    if(step!==undefined && (typeof step!=='string'||!stepIds.includes(step)))return fallback()
    if(observed!==undefined && (typeof observed!=='string'||(!checkpointIds.includes(observed)&&!(FIXED_TARGETS as readonly string[]).includes(observed))))return fallback()

    if(status==='completed') {
      if(reason!==undefined||step!==undefined||observed!==undefined)return fallback()
      return {journeyId:id,status:'completed',elapsedMs}
    }
    if(!(REASONS as readonly unknown[]).includes(reason))return fallback()
    const code=reason as ReasonCode
    if(status==='inconclusive') {
      if(divergenceReasons.has(code)||observed!==undefined)return fallback()
    } else {
      if(!divergenceReasons.has(code))return fallback()
      if(code==='outcome_missing' && (step!==undefined||observed!==undefined))return fallback()
      if(code!=='outcome_missing' && step===undefined)return fallback()
      if(code==='focus_mismatch' && observed===undefined)return fallback()
      if(status==='blocker' && observed==='undeclared')return fallback()
    }
    // Do not spread result; only these six safe fields leave the boundary.
    return {journeyId:id,status:status as ResultStatus,reason:code,
      ...(step===undefined?{}:{step: step as string}),
      ...(observed===undefined?{}:{observed:observed as string}),elapsedMs}
  } catch { return fallback() }
}

/**
 * Create a bounded report from classified observations and their declarations.
 * Shape validation is not proof of execution; use the trusted classifier output.
 * IDs must be non-sensitive, explicit contract IDs, never encoded personal data.
 */
export function buildReport(entries: readonly ReportEntry[]): JourneyReport {
  if(!Array.isArray(entries)||entries.length>MAX_RUNS) throw new Error('Invalid report entry count')
  const runs: JourneyResult[]=[]
  const counts: Record<ResultStatus,number>={completed:0,review:0,blocker:0,inconclusive:0}
  for(let i=0;i<entries.length;i++){
    const result=normalize(own(entries,String(i)))
    runs.push(result);counts[result.status]++
  }
  return {schemaVersion:'1',counts,runs}
}
export function renderJson(entries:readonly ReportEntry[]):string {
  return JSON.stringify(buildReport(entries),null,2)+'\n'
}
export function renderMarkdown(entries:readonly ReportEntry[]):string {
  const {counts,runs}=buildReport(entries)
  const lines=[
    '# TaskKeys journey report',
    '',
    `Completed: ${counts.completed} · Review: ${counts.review} · Blocker: ${counts.blocker} · Inconclusive: ${counts.inconclusive}`,
    '',
    'Task-level evidence for the declared journeys only. Not a WCAG conformance claim or human accessibility evaluation.',
    '',
    '| Journey | Status | Reason | Step | Observed checkpoint | Elapsed (ms) |',
    '| --- | --- | --- | --- | --- | ---: |',
    ...runs.map(r=>`| ${r.journeyId} | ${r.status} | ${r.reason ?? '—'} | ${r.step ?? '—'} | ${r.observed ?? '—'} | ${r.elapsedMs} |`),
    ...(runs.length===0?['','No journeys reported; no passing result is implied.']:[]),
  ]
  return lines.join('\n')+'\n'
}
