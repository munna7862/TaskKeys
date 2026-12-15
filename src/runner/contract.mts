import { readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { Ajv2020 } from 'ajv/dist/2020.js'
import type { FormatsPlugin } from 'ajv-formats'
const addFormats = createRequire(import.meta.url)('ajv-formats') as FormatsPlugin

export type Checkpoint = { role: string; name?: string; ordinal?: { index: number; count: number } }
export type Assertion =
  | { kind: 'visible'; checkpoint: string }
  | { kind: 'hidden'; checkpoint: string }
  | { kind: 'visible-text' | 'invalid-field' | 'live-text'; checkpoint: string; text: string }
type CommonStep = { id: string; expectFocus: string; timeoutMs: number; assertions?: Assertion[] }
export type Step = CommonStep & ({ kind: 'press'; key: string; expectPath?: string } | { kind: 'type'; token: string })
export type Journey = {
  version: '0.1'
  id: string
  start: { kind: 'local-fixture'; path: string; variant?: string } | { kind: 'owned-app'; url: string }
  timeoutMs: number
  checkpoints: Record<string, Checkpoint>
  steps: Step[]
  outcome: { checkpoint: string; text: string; timeoutMs: number; match?: 'visible-text' | 'live-text' }
}
export type DeclaredJourney = { id: string; stepIds: string[]; checkpointIds: string[] }
export type PrepareOptions = {
  rootDir: string
  tokens: Readonly<Record<string, string>>
  allowedOrigins?: readonly string[]
  comparisonKey?: string
  /**
   * TK-09, owned-app journeys only. What to do with an http(s) subresource
   * (image, font, stylesheet, script, fetch) requested directly from an origin
   * outside the allowed origins. 'fail' (default) voids the run. 'ignore'
   * aborts it at the route and lets the run continue. Off-origin navigations,
   * frames, popups, other schemes and any redirect that leaves the allowed
   * origins always void the run. Routing is a test guard, not an egress
   * firewall: a redirect hop may already have been sent when it is seen.
   */
  externalSubresources?: ExternalSubresources
  /**
   * TK-09, owned-app journeys only. 'fail' (default) voids the run on any WebSocket. 'allowed-origins'
   * lets a WebSocket through when its http(s) origin is an allowed origin
   * (for example a dev server's live reload or the app's own socket.io).
   */
  webSockets?: WebSocketPolicy
}
export type ExternalSubresources = 'fail' | 'ignore'
export type WebSocketPolicy = 'fail' | 'allowed-origins'
export type PreparedJourney = {
  journey: Journey
  declared: DeclaredJourney
  url: URL
  origins: ReadonlySet<string>
  tokenValues: ReadonlyMap<string, string>
  comparisonKey?: string
  externalSubresources: ExternalSubresources
  webSockets: WebSocketPolicy
}
export type PrepareResult =
  | { ok: true; value: PreparedJourney }
  | { ok: false; reason: 'invalid_contract' | 'missing_token'; declared?: DeclaredJourney }
const ajv = new Ajv2020({ strict: true, ownProperties: true })
addFormats(ajv)
const schema = JSON.parse(readFileSync(new URL('../../contracts/journey.schema.json', import.meta.url), 'utf8'))
const validate = ajv.compile<Journey>(schema)
const INTERNAL_KEY = /^[A-Za-z0-9._:-]{1,128}$/
const MAX_TOKEN_LENGTH = 4096
const invalid = (): PrepareResult => ({ ok: false, reason: 'invalid_contract' })
const missing = (declared: DeclaredJourney): PrepareResult => ({ ok: false, reason: 'missing_token', declared })

// Contract data is JSON, not a class, getter, callback or non-finite JS number.
// Copy before validating; bound traversal so malformed callers can't force unbounded work.
function copyJson(input: unknown): unknown {
  const seen = new Set<object>()
  let nodes = 0
  let chars = 0
  function copy(value: unknown, depth: number): unknown {
    if (++nodes > 8192 || depth > 16) throw new Error('invalid')
    if (typeof value === 'string') {
      chars += value.length
      if (chars > 256 * 1024) throw new Error('invalid')
      return value
    }
    if (value === null || typeof value === 'boolean') return value
    if (typeof value === 'number' && Number.isFinite(value)) return value
    if (typeof value !== 'object' || value === null || seen.has(value)) throw new Error('invalid')
    seen.add(value)
    const descriptors = Object.getOwnPropertyDescriptors(value)
    const keys = Reflect.ownKeys(descriptors)
    if (keys.some(key => typeof key !== 'string')) throw new Error('invalid')
    if (Array.isArray(value)) {
      if (value.length > 128 || keys.length !== value.length + 1) throw new Error('invalid')
      const result: unknown[] = []
      for (let i = 0; i < value.length; i++) {
        const d = Object.getOwnPropertyDescriptor(value, String(i))
        if (!d || !('value' in d) || !d.enumerable) throw new Error('invalid')
        result.push(copy(d.value, depth + 1))
      }
      seen.delete(value)
      return result
    }
    const proto = Object.getPrototypeOf(value)
    if (proto !== Object.prototype && proto !== null) throw new Error('invalid')
    const result: Record<string, unknown> = Object.create(null)
    for (const key of keys) {
      if (typeof key !== 'string') throw new Error('invalid')
      const d = Object.getOwnPropertyDescriptor(value, key)
      if (!d || !('value' in d) || !d.enumerable || key === '__proto__') throw new Error('invalid')
      chars += key.length
      if (chars > 256 * 1024) throw new Error('invalid')
      result[key] = copy(d.value, depth + 1)
    }
    seen.delete(value)
    return result
  }
  return copy(input, 0)
}

function withinRoot(root: string, file: string): boolean {
  const rel = relative(root, file)
  return rel !== '' && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel)
}
function canonicalOrigin(input: string): string | undefined {
  try {
    const u = new URL(input)
    if ((u.protocol !== 'http:' && u.protocol !== 'https:') || u.username || u.password || u.pathname !== '/' || u.search || u.hash) return
    return u.origin
  } catch { return }
}

/** Prepare a private, validated snapshot. No browser or local environment-file reads. */
export function prepareJourney(input: unknown, options: PrepareOptions): PrepareResult {
  try {
    const data = copyJson(input)
    if (!validate(data)) return invalid()
    const journey = data
    const stepIds = journey.steps.map(s => s.id)
    const checkpointIds = Object.keys(journey.checkpoints)
    const hasCheckpoint = (id: string) => Object.hasOwn(journey.checkpoints, id)
    if (new Set(stepIds).size !== stepIds.length || !hasCheckpoint(journey.outcome.checkpoint)) return invalid()
    if (Object.values(journey.checkpoints).some(c => c.ordinal !== undefined && c.ordinal.index >= c.ordinal.count)) return invalid()
    if (options.comparisonKey !== undefined && !INTERNAL_KEY.test(options.comparisonKey)) return invalid()
    // Strict: only an absent option means the default; null or any other value is invalid.
    const externalSubresources = options.externalSubresources === undefined ? 'fail' : options.externalSubresources
    const webSockets = options.webSockets === undefined ? 'fail' : options.webSockets
    if (externalSubresources !== 'fail' && externalSubresources !== 'ignore') return invalid()
    if (webSockets !== 'fail' && webSockets !== 'allowed-origins') return invalid()
    // Relaxations exist for real owned apps only; local fixtures stay fully offline.
    if (journey.start.kind !== 'owned-app' && (externalSubresources !== 'fail' || webSockets !== 'fail')) return invalid()
    const declared = { id: journey.id, stepIds, checkpointIds }
    if (journey.steps.some(step =>
      (!(step.kind === 'press' && step.expectFocus === '@document') && !hasCheckpoint(step.expectFocus)) ||
      (step.assertions ?? []).some(a => !hasCheckpoint(a.checkpoint)))) return invalid()
    // TK-12 semantic assertions use declared IDs but not user-supplied selectors.
    const liveRoles = new Set(['status', 'alert', 'live-region'])
    const fieldRoles = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton', 'checkbox', 'radio', 'switch', 'slider'])
    const validLive = (c: Checkpoint) => liveRoles.has(c.role) && c.name === undefined && c.ordinal === undefined
    if (Object.values(journey.checkpoints).some(c => c.role === 'live-region' && !validLive(c))) return invalid()
    for (const step of journey.steps) {
      if (step.expectFocus !== '@document' && journey.checkpoints[step.expectFocus].role === 'live-region') return invalid()
      for (const assertion of step.assertions ?? []) {
        const checkpoint = journey.checkpoints[assertion.checkpoint]
        if (assertion.kind === 'live-text' ? !validLive(checkpoint) : checkpoint.role === 'live-region') return invalid()
        if (assertion.kind === 'invalid-field' && !fieldRoles.has(checkpoint.role)) return invalid()
      }
    }
    const outcomeTarget = journey.checkpoints[journey.outcome.checkpoint]
    if (journey.outcome.match === 'live-text' ? !validLive(outcomeTarget) : outcomeTarget.role === 'live-region') return invalid()
    if (journey.start.kind !== 'owned-app' && journey.steps.some(step => step.kind === 'press' && step.expectPath !== undefined)) return invalid()
    const tokenValues = new Map<string, string>()
    for (const step of journey.steps) {
      if (step.kind === 'type' && !tokenValues.has(step.token)) {
        const d = Object.getOwnPropertyDescriptor(options.tokens, step.token)
        if (!d || !('value' in d) || typeof d.value !== 'string' || d.value.length > MAX_TOKEN_LENGTH || /[\u0000-\u001f\u007f]/u.test(d.value)) return missing(declared)
        tokenValues.set(step.token, d.value)
      }
    }
    let url: URL
    const origins = new Set<string>()
    if (journey.start.kind === 'local-fixture') {
      const root = realpathSync(options.rootDir)
      const path = realpathSync(resolve(root, journey.start.path))
      if (!statSync(root).isDirectory() || !withinRoot(root, path) || !statSync(path).isFile()) return invalid()
      // Reject symlinks ending in non-HTML files even when they stay beneath the root.
      if (!/\.html$/i.test(path)) return invalid()
      url = pathToFileURL(path)
      if (journey.start.variant !== undefined) url.searchParams.set('variant', journey.start.variant)
    } else {
      url = new URL(journey.start.url)
      if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return invalid()
      for (const candidate of options.allowedOrigins ?? []) {
        const origin = canonicalOrigin(candidate)
        if (!origin) return invalid()
        origins.add(origin)
      }
      if (!origins.has(url.origin)) return invalid()
      let declaredPath = url.pathname
      for (const step of journey.steps) {
        if (step.kind !== 'press' || step.expectPath === undefined) continue
        // Schema restricts paths to canonical ASCII segments; a transition
        // must declare a different pathname, not simply bless the current one.
        const target = new URL(step.expectPath, url.origin)
        if (target.origin !== url.origin || target.pathname !== step.expectPath ||
            target.search || target.hash || target.pathname === declaredPath) return invalid()
        declaredPath = target.pathname
      }
    }
    return {
      ok: true,
      value: { journey, declared, url, origins, tokenValues, externalSubresources, webSockets, ...(options.comparisonKey === undefined ? {} : { comparisonKey: options.comparisonKey }) },
    }
  } catch { return invalid() }
}
