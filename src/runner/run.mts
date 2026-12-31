import { randomUUID } from 'node:crypto'
import { performance } from 'node:perf_hooks'
import type { BrowserContext, Locator, Page, Request, Route } from 'playwright'
import type { DeclaredJourney, RunObservation, StepObservation } from '../result/types.ts'
import { prepareJourney, type Assertion, type PreparedJourney, type PrepareOptions } from './contract.mts'

export interface JourneyRun {
  declared: DeclaredJourney
  observation: RunObservation
}

class DeadlineReached extends Error {}
class NavigationChanged extends Error {}
const timedOut = (error: unknown) => error instanceof DeadlineReached || (error instanceof Error && error.name === 'TimeoutError')
const now = () => performance.now()
const remaining = (deadline: number) => Math.max(0, deadline - now())
const elapsed = (start: number) => Math.max(0, now() - start)
const normalText = (text: string) => text.trim().replace(/\s+/gu, ' ')
const UNKNOWN: DeclaredJourney = { id: 'unknown_journey', stepIds: [], checkpointIds: [] }
const TICK_MS = 50

async function bounded<T>(work: () => Promise<T>, deadline: number): Promise<T> {
  const ms = remaining(deadline)
  if (ms <= 0) throw new DeadlineReached()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const value = await Promise.race([
      work(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new DeadlineReached()), ms) }),
    ])
    if (remaining(deadline) <= 0) throw new DeadlineReached()
    return value
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

const sameDocument = (a: URL, b: URL) =>
  a.protocol === b.protocol && a.origin === b.origin && a.pathname === b.pathname && a.search === b.search

function allowedRequest(url: string, prep: PreparedJourney): boolean {
  try {
    const request = new URL(url)
    if (request.protocol === 'file:') return prep.url.protocol === 'file:' && sameDocument(request, prep.url)
    if (request.protocol === 'http:' || request.protocol === 'https:') return prep.origins.has(request.origin)
    // No resource network action for these in-document schemes.
    return request.protocol === 'data:' || request.protocol === 'about:' || request.protocol === 'blob:'
  } catch { return false }
}

/** http(s) origin a ws(s) URL would share; undefined for anything else. */
export function webSocketOrigin(url: string): string | undefined {
  try {
    const u = new URL(url)
    if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return
    if (u.username || u.password) return
    return `${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}`
  } catch { return }
}

/**
 * TK-09: an off-origin request the run may abort and survive. Only a direct
 * http(s) subresource on an opted-in owned app. A redirect hop is never
 * ignorable: routes don't intercept redirects, so it may already have been
 * sent, and the run must not report a completion over it.
 */
function ignorable(request: Request, prep: PreparedJourney): boolean {
  if (prep.externalSubresources !== 'ignore' || request.isNavigationRequest() || request.redirectedFrom() !== null) return false
  try {
    const protocol = new URL(request.url()).protocol
    return protocol === 'http:' || protocol === 'https:'
  } catch { return false }
}

// Ordinal resolution is explicit and cardinality-guarded. Ordinary role/name
// checkpoints retain strict uniqueness; never pick the first of a duplicate.
async function resolveCheckpoint(page: Page, prep: PreparedJourney, id: string, deadline: number):
  Promise<{ kind: 'target'; target: Locator; cardinality?: { matches: Locator; count: number } } | { kind: 'absent' | 'ambiguous' | 'pending_ordinal' }> {
  const checkpoint = prep.journey.checkpoints[id]
  const matches = page.getByRole(checkpoint.role as Parameters<Page['getByRole']>[0],
    checkpoint.name === undefined ? {} : { name: checkpoint.name, exact: true })
  const count = await bounded(() => matches.count(), deadline)
  if (checkpoint.ordinal) {
    if (count !== checkpoint.ordinal.count) return { kind: 'pending_ordinal' }
    return { kind: 'target', target: matches.nth(checkpoint.ordinal.index), cardinality: { matches, count: checkpoint.ordinal.count } }
  }
  if (count > 1) return { kind: 'ambiguous' }
  return count === 1 ? { kind: 'target', target: matches } : { kind: 'absent' }
}

// A locator is lazy: re-check an opted-in count after probing so a changing
// group does not produce a pass merely because the initial count was right.
async function cardinalityStillMatches(resolved: { cardinality?: { matches: Locator; count: number } }, deadline: number): Promise<boolean> {
  return !resolved.cardinality || await bounded(() => resolved.cardinality!.matches.count(), deadline) === resolved.cardinality.count
}

type Probe = 'passed' | 'ambiguous' | 'pending_ordinal' | 'wrong'
type CheckResult = { result: 'passed' | 'ambiguous' | 'timeout' } | { result: 'focus_mismatch'; observed: string } | { result: 'assertion_mismatch' }

async function observeTarget(page: Page, prep: PreparedJourney, deadline: number): Promise<string> {
  const noFocus = await bounded(() => page.evaluate(() => {
    const active = document.activeElement
    return !document.hasFocus() || !active || active === document.body || active === document.documentElement
  }), deadline)
  if (noFocus) return 'no_focus'
  const focused = page.locator(':focus')
  const matching: string[] = []
  for (const id of prep.declared.checkpointIds) {
    // This synthetic checkpoint describes a semantic region, never focus identity.
    if (prep.journey.checkpoints[id].role === 'live-region') continue
    const resolved = await resolveCheckpoint(page, prep, id, deadline)
    if (resolved.kind === 'target' && await bounded(() => resolved.target.and(focused).count(), deadline) === 1 &&
        await cardinalityStillMatches(resolved, deadline)) matching.push(id)
    if (matching.length > 1) return 'undeclared'
  }
  return matching.length === 1 ? matching[0] : 'undeclared'
}

async function waitTick(deadline: number): Promise<void> {
  const ms = Math.min(TICK_MS, remaining(deadline))
  if (ms > 0) await new Promise<void>(resolve => setTimeout(resolve, ms))
}

async function waitForFocus(page: Page, prep: PreparedJourney, id: string, deadline: number, guard: () => void, routeReady: () => boolean = () => true): Promise<CheckResult> {
  let last: string | undefined
  let consecutive = 0
  let ordinalPending = false
  while (remaining(deadline) > 0) {
    guard()
    try {
      if (!routeReady()) {
        last = undefined; consecutive = 0; ordinalPending = false
        await waitTick(deadline)
        continue
      }
      if (id === '@document') {
        const state = await bounded(() => page.evaluate(() => {
          if (!document.hasFocus()) return 'lost'
          const element = document.activeElement
          return element === document.body || element === document.documentElement ? 'document' : 'element'
        }), deadline)
        if (state === 'document') {
          guard()
          return { result: 'passed' }
        }
        // A lost browser/window is not proof of a focused document or a barrier.
        if (state === 'lost') { last = undefined; consecutive = 0 }
        else {
          const observed = await observeTarget(page, prep, deadline)
          if (observed === 'no_focus') { last = undefined; consecutive = 0 }
          else if (observed === last) consecutive++
          else { last = observed; consecutive = 1 }
        }
        await waitTick(deadline)
        continue
      }
      const resolved = await resolveCheckpoint(page, prep, id, deadline)
      if (resolved.kind === 'ambiguous') return { result: 'ambiguous' }
      if (resolved.kind === 'pending_ordinal') {
        ordinalPending = true; last = undefined; consecutive = 0
        await waitTick(deadline)
        continue
      }
      ordinalPending = false
      if (resolved.kind === 'target' && await bounded(() => resolved.target.isVisible(), deadline) &&
          await bounded(() => resolved.target.and(page.locator(':focus')).count(), deadline) === 1) {
        if (!await cardinalityStillMatches(resolved, deadline)) {
          ordinalPending = true; last = undefined; consecutive = 0
          await waitTick(deadline)
          continue
        }
        guard()
        return { result: 'passed' }
      }
      const observed = await observeTarget(page, prep, deadline)
      if (observed === last) consecutive++
      else { last = observed; consecutive = 1 }
      await waitTick(deadline)
    } catch (error) {
      if (!timedOut(error)) throw error
      break
    }
  }
  guard()
  if (ordinalPending) return { result: 'ambiguous' }
  return last !== undefined && consecutive >= 2
    ? { result: 'focus_mismatch', observed: last }
    : { result: 'timeout' }
}

// TK-12: existential exact-text match on live regions. Unrelated notifications
// never select an arbitrary first/ordinal element. Only the boolean/code leaves
// the browser, not DOM text. This checks markup, not actual AT speech.
async function probeLiveText(page: Page, prep: PreparedJourney, id: string, text: string, deadline: number): Promise<Probe> {
  const role = prep.journey.checkpoints[id].role
  const regions = role === 'live-region'
    // ARIA token values are case-insensitive in browsers.
    ? page.locator('[aria-live="polite" i],[aria-live="assertive" i]')
    : page.getByRole(role as 'status' | 'alert')
  return bounded(() => regions.evaluateAll((elements, expected) => {
    if (elements.length > 128) return 'ambiguous' as const
    const normalize = (s: string) => s.trim().replace(/\s+/gu, ' ')
    for (const element of elements) {
      if (!(element instanceof HTMLElement)) continue
      // closest() stops at shadow roots and skips slot assignment. Follow
      // rendered ancestry to honor an excluded host or shadow-tree wrapper.
      let ancestor: Element | null = element
      let excluded = false
      while (ancestor) {
        if (ancestor.matches('[aria-hidden="true" i],[inert]')) { excluded = true; break }
        const parent: Element | null = ancestor.assignedSlot ?? ancestor.parentElement
        if (parent) { ancestor = parent; continue }
        const nodeRoot: Node = ancestor.getRootNode()
        ancestor = nodeRoot instanceof ShadowRoot ? nodeRoot.host : null
      }
      if (excluded) continue
      if (element.closest('[aria-live]')?.getAttribute('aria-live')?.trim().toLowerCase() === 'off') continue
      const bounds = element.getBoundingClientRect()
      if (bounds.width <= 0 || bounds.height <= 0 || getComputedStyle(element).visibility !== 'visible') continue
      if (normalize(element.innerText) === normalize(expected)) return 'passed' as const
    }
    return 'wrong' as const
  }, text), deadline)
}

// The selected field must be explicitly invalid and associated with a real,
// visible description or error message (aria-describedby or aria-errormessage,
// TK-15) whose normalized rendered text matches exactly. Unlinked text,
// duplicate IDs and hidden descriptions do not prove the association.
async function probeInvalidField(target: Locator, expected: string, deadline: number): Promise<boolean> {
  return bounded(() => target.evaluate((field, text) => {
    if (field.getAttribute('aria-invalid')?.trim().toLowerCase() !== 'true') return false
    const ids: string[] = []
    for (const name of ['aria-describedby', 'aria-errormessage']) {
      const raw = field.getAttribute(name)
      if (!raw) continue
      if (raw.length > 2048) return false
      ids.push(...raw.trim().split(/\s+/u))
    }
    if (ids.length === 0 || ids.length > 64) return false
    const root = field.getRootNode()
    if (!(root instanceof Document || root instanceof ShadowRoot)) return false
    const normalize = (s: string) => s.trim().replace(/\s+/gu, ' ')
    for (const id of ids) {
      if (!id) continue
      const matches = root.querySelectorAll('#' + CSS.escape(id))
      if (matches.length !== 1) continue
      const element = matches[0]
      if (element === field) continue
      if (!(element instanceof HTMLElement)) continue
      // closest() stops at shadow roots and skips slot assignment. Follow
      // rendered ancestry to honor an excluded host or shadow-tree wrapper.
      let ancestor: Element | null = element
      let excluded = false
      while (ancestor) {
        if (ancestor.matches('[aria-hidden="true" i],[inert]')) { excluded = true; break }
        const parent: Element | null = ancestor.assignedSlot ?? ancestor.parentElement
        if (parent) { ancestor = parent; continue }
        const nodeRoot: Node = ancestor.getRootNode()
        ancestor = nodeRoot instanceof ShadowRoot ? nodeRoot.host : null
      }
      if (excluded) continue
      const bounds = element.getBoundingClientRect()
      if (bounds.width <= 0 || bounds.height <= 0 || getComputedStyle(element).visibility !== 'visible') continue
      if (normalize(element.innerText) === normalize(text)) return true
    }
    return false
  }, expected, { timeout: Math.max(1, remaining(deadline)) }), deadline)
}

async function probeAssertion(page: Page, prep: PreparedJourney, assertion: Assertion, deadline: number): Promise<Probe> {
  if (assertion.kind === 'live-text') return probeLiveText(page, prep, assertion.checkpoint, assertion.text, deadline)
  const resolved = await resolveCheckpoint(page, prep, assertion.checkpoint, deadline)
  if (resolved.kind === 'ambiguous' || resolved.kind === 'pending_ordinal') return resolved.kind
  if (resolved.kind === 'absent') return assertion.kind === 'hidden' ? 'passed' : 'wrong'
  if (resolved.kind !== 'target') return 'wrong'
  const { target } = resolved
  const finish = async (probe: Probe): Promise<Probe> =>
    await cardinalityStillMatches(resolved, deadline) ? probe : 'pending_ordinal'
  if (assertion.kind === 'hidden') {
    return finish(!await bounded(() => target.isVisible(), deadline) ? 'passed' : 'wrong')
  }
  if (!await bounded(() => target.isVisible(), deadline)) return finish('wrong')
  if (assertion.kind === 'visible') return finish('passed')
  if (assertion.kind === 'invalid-field') return finish(await probeInvalidField(target, assertion.text, deadline) && await bounded(() => target.isVisible(), deadline) ? 'passed' : 'wrong')
  const text = await bounded(() => target.innerText({ timeout: Math.max(1, remaining(deadline)) }), deadline)
  return finish(normalText(text) === normalText(assertion.text) && await bounded(() => target.isVisible(), deadline) ? 'passed' : 'wrong')
}

async function waitForAssertion(page: Page, prep: PreparedJourney, assertion: Assertion, deadline: number, guard: () => void): Promise<CheckResult> {
  let misses = 0
  let ordinalPending = false
  while (remaining(deadline) > 0) {
    guard()
    try {
      const result = await probeAssertion(page, prep, assertion, deadline)
      guard()
      if (result === 'passed' || result === 'ambiguous') return { result }
      ordinalPending = result === 'pending_ordinal'
      if (ordinalPending) misses = 0
      else misses++
      await waitTick(deadline)
    } catch (error) {
      if (!timedOut(error)) throw error
      break
    }
  }
  guard()
  if (ordinalPending) return { result: 'ambiguous' }
  return misses >= 2 ? { result: 'assertion_mismatch' } : { result: 'timeout' }
}

async function safeCleanup(work: () => Promise<unknown>) {
  try { await bounded(work, now() + 1000) } catch { /* cleanup must not echo browser errors */ }
}

/**
 * Execute a validated single-document journey with a fresh page in a dedicated,
 * empty context (create it with serviceWorkers: 'block'). The caller owns the
 * context, this function owns only pages/routes added during the run.
 * Never logs URLs, selectors, labels, user text or exceptions.
 */
export async function runJourney(context: BrowserContext, contract: unknown, options: PrepareOptions): Promise<JourneyRun> {
  const started = now()
  const prepared = prepareJourney(contract, options)
  const runId = randomUUID()
  if (!prepared.ok) {
    const declared = prepared.declared ?? UNKNOWN
    return { declared, observation: {
      journeyId: declared.id, runId,
      contract: prepared.reason === 'missing_token' ? 'missing_token' : 'invalid',
      setup: 'not_started', steps: [], outcome: 'not_reached', elapsedMs: elapsed(started),
    } }
  }
  const prep = prepared.value
  const deadline = started + prep.journey.timeoutMs
  const observation: RunObservation = {
    journeyId: prep.declared.id, runId,
    ...(prep.comparisonKey === undefined ? {} : { comparisonKey: prep.comparisonKey }),
    contract: 'valid', setup: 'error', steps: [], outcome: 'not_reached', elapsedMs: 0,
  }
  const result = () => {
    observation.elapsedMs = elapsed(started)
    return { declared: prep.declared, observation }
  }
  // Dedicated context required so our route cannot affect other tests/pages.
  if (context.pages().length !== 0) return result()

  let page: Page | undefined
  let blocked = false
  let navigated = false
  let initialized = false
  let currentDocument = prep.url
  let expectedRoute: URL | undefined
  // The one declared route may be reached only during its press. Once reached,
  // returning to the previous path is also unexpected; hashes remain same-document.
  const inspectDocument = (actual: URL): boolean => {
    if (sameDocument(actual, currentDocument)) return true
    if (expectedRoute && sameDocument(actual, expectedRoute)) {
      currentDocument = expectedRoute
      return true
    }
    return false
  }
  const routeReady = () => !expectedRoute || sameDocument(currentDocument, expectedRoute)
  const isPostLoadMainNavigation = (request: Request) => {
    if (!initialized || !page || !request.isNavigationRequest()) return false
    try { return request.frame() === page.mainFrame() } catch { return true }
  }
  let registration: Promise<unknown> | undefined
  let creating: Promise<Page> | undefined
  const popups: Page[] = []
  const popup = (newPage: Page) => { popups.push(newPage); navigated = true }
  const onRoute = async (route: Route) => {
    try {
      const request = route.request()
      if (isPostLoadMainNavigation(request)) {
        // Any observed post-load main-frame navigation starts a different
        // document, even when the URL is unchanged. An opted-in SPA route
        // changes history instead and does not make a document request.
        blocked = true
        await route.abort()
      } else if (!allowedRequest(request.url(), prep)) {
        // TK-09: an ignored external subresource is aborted before it is sent;
        // navigations (main frame, frames) still void the run.
        if (!ignorable(request, prep)) blocked = true
        await route.abort()
      } else await route.continue()
    } catch { /* in-flight request may close with its page */ }
  }
  // Observe redirects as well as routed initial requests; routing is a test
  // guard, not an egress firewall (redirects/service workers are platform-dependent).
  const onRequest = (request: Request) => {
    if (isPostLoadMainNavigation(request) || (!allowedRequest(request.url(), prep) && !ignorable(request, prep))) blocked = true
  }
  const guard = () => {
    if (blocked || navigated) throw new NavigationChanged()
    if (page?.isClosed()) throw new Error('closed')
    if (initialized && page && !inspectDocument(new URL(page.url()))) throw new NavigationChanged()
  }
  try {
    registration = context.route('**/*', onRoute)
    await bounded(() => registration!, deadline)
    creating = context.newPage()
    page = await bounded(() => creating!, deadline)
    const activePage = page
    context.on('page', popup)
    context.on('request', onRequest)
    // v0.1 journeys are single-document interactions. By default no WebSocket
    // may open; TK-09 lets one through only to an allowed origin, on opt-in.
    await bounded(() => activePage.routeWebSocket('**/*', async socket => {
      const origin = webSocketOrigin(socket.url())
      if (prep.webSockets === 'allowed-origins' && origin !== undefined && prep.origins.has(origin)) {
        try { socket.connectToServer() } catch { /* page may already be closing */ }
        return
      }
      blocked = true
      try { await socket.close() } catch { /* page may already be closing */ }
    }), deadline)
    activePage.on('framenavigated', frame => {
      if (initialized && frame === activePage.mainFrame()) {
        try { if (!inspectDocument(new URL(frame.url()))) navigated = true }
        catch { navigated = true }
      }
    })
    const response = await bounded(() => activePage.goto(prep.url.href, {
      waitUntil: 'load', timeout: Math.max(1, remaining(deadline)),
    }), deadline)
    if (response && !response.ok()) return result()
    initialized = true
    guard()
    observation.setup = 'ok'
    for (const step of prep.journey.steps) {
      const stepStart = now()
      const stepDeadline = Math.min(deadline, stepStart + step.timeoutMs)
      let stepObservation: StepObservation
      try {
        guard()
        let check: CheckResult = { result:'passed' }
        if (step.kind === 'type') {
          check = await waitForFocus(activePage, prep, step.expectFocus, stepDeadline, guard)
          if (check.result === 'passed') {
            // Focus is verified before typing; never force focus.
            await bounded(() => activePage.keyboard.type(prep.tokenValues.get(step.token)!), stepDeadline)
          }
        } else {
          if (step.expectPath !== undefined) expectedRoute = new URL(step.expectPath, prep.url.origin)
          await bounded(() => activePage.keyboard.press(step.key), stepDeadline)
        }
        guard()
        if (check.result === 'passed') check = await waitForFocus(activePage, prep, step.expectFocus, stepDeadline, guard, routeReady)
        stepObservation = { id: step.id, result: check.result, elapsedMs: 0, ...(check.result === 'focus_mismatch' ? { observed: check.observed } : {}) }
        if (check.result === 'passed') {
          for (const [i, assertion] of (step.assertions ?? []).entries()) {
            const assertionResult = await waitForAssertion(activePage, prep, assertion, stepDeadline, guard)
            if (assertionResult.result !== 'passed') {
              stepObservation = { id:step.id, result:assertionResult.result, elapsedMs:0,
                ...(assertionResult.result === 'assertion_mismatch' ? { assertionIndex: i + 1, expected: assertion.checkpoint } : {}) }
              break
            }
          }
        }
      } catch (error) {
        // The keyboard/assertion call itself can reject as the navigation is
        // being aborted. Prefer the already-observed navigation over that
        // incidental browser error or timeout.
        stepObservation = { id:step.id, result: blocked || navigated || error instanceof NavigationChanged ? 'navigated' : timedOut(error) ? 'timeout' : 'browser_error', elapsedMs:0 }
      }
      expectedRoute = undefined
      stepObservation.elapsedMs = elapsed(stepStart)
      observation.steps.push(stepObservation)
      if (stepObservation.result !== 'passed') return result()
    }
    // Positive final business outcome is independent of the final focus checkpoint.
    const outcome = prep.journey.outcome
    const outcomeCheck = await waitForAssertion(activePage, prep, {
      kind:outcome.match ?? 'visible-text',checkpoint:outcome.checkpoint,text:outcome.text,
    }, Math.min(deadline, now() + outcome.timeoutMs), guard)
    guard()
    observation.outcome = outcomeCheck.result === 'passed' ? 'seen' : outcomeCheck.result === 'assertion_mismatch' ? 'missing' : 'timeout'
    return result()
  } catch (error) {
    if (observation.setup !== 'ok') {
      observation.setup = timedOut(error) ? 'timeout' : 'error'
    } else {
      // The existing classifier treats missing outcome observation as inconclusive.
      observation.outcome = blocked || navigated || error instanceof NavigationChanged ? 'not_reached' : timedOut(error) ? 'timeout' : 'not_reached'
    }
    return result()
  } finally {
    context.off('page', popup)
    context.off('request', onRequest)
    if (page) await safeCleanup(() => page!.close())
    else if (creating) void creating.then(p => safeCleanup(() => p.close())).catch(() => {})
    // The context started empty. Close any run-created popup, even one that
    // appeared in the gap during page cleanup; preserve the caller's context.
    for (const p of new Set([...popups, ...context.pages()])) if (!p.isClosed()) await safeCleanup(() => p.close())
    if (registration) {
      // If registration raced the deadline, remove it after it completes anyway.
      const removal = registration.then(() => context.unroute('**/*', onRoute))
      await safeCleanup(() => removal)
    }
  }
}
