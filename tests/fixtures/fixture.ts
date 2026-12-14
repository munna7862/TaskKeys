// Shared fixture helpers for TK-02. Keyboard helpers here use only
// page.keyboard and read-only focus inspection: no click, fill, focus or
// DOM changes (see policy.spec.ts).
import { expect, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export type Outcome = 'completed' | 'blocked' | 'diverged' | 'no-confirmation'
export type RouteId = 'submit' | 'recovery' | 'cancel'
export interface Checkpoint { elementId: string; role: string; name: string }
export interface KeyboardExpectation { outcome: Outcome; firstDivergence?: string; observed?: string }
export interface Variant {
  id: string
  seededDefect: string | null
  keyboard: Record<RouteId, KeyboardExpectation>
  mouse: Record<'submit' | 'recovery', Outcome>
}
export interface Manifest {
  fixture: string
  announcement: { elementId: string; role: string; text: string }
  checkpoints: Record<string, Checkpoint>
  routes: Record<RouteId, string>
  variants: Variant[]
}

export const ROOT = join(__dirname, '..', '..')
export const manifest: Manifest = JSON.parse(readFileSync(join(ROOT, 'fixtures', 'fixtures.json'), 'utf8'))
export const fixtureUrl = (variant: string) =>
  pathToFileURL(join(ROOT, manifest.fixture)).href + '?variant=' + encodeURIComponent(variant)

// Synthetic answer used for every text token. Not real input.
export const SYNTHETIC_ANSWER = 'Space'

export async function openVariant(page: Page, variant: string) {
  await page.goto(fixtureUrl(variant))
  await expect(page.locator('html')).toHaveAttribute('data-variant', variant)
}

/** Locate a checkpoint by role and accessible name (hidden elements included, so absence is checkable). */
export function checkpointLocator(page: Page, checkpoint: string): Locator {
  const cp = manifest.checkpoints[checkpoint]
  return page.getByRole(cp.role as Parameters<Page['getByRole']>[0], { name: cp.name, exact: true, includeHidden: true })
}

/** The polite status announcement, matched by role; it takes no name from its text. */
export const announcement = (page: Page) => page.getByRole('status')

const PAGE_BODY = 'page_body'

/** Match actual focus to the declared role/name, not only a DOM ID. */
export async function focusedCheckpoint(page: Page): Promise<string> {
  const id = await page.evaluate(() => {
    const el = document.activeElement
    return !el || el === document.body || el === document.documentElement ? '' : el.id || el.tagName.toLowerCase()
  })
  if (!id) return PAGE_BODY
  const match = Object.entries(manifest.checkpoints).find(([, cp]) => cp.elementId === id)
  if (!match) return 'undeclared'
  // A focusable element that lost its accessible name is not the expected checkpoint.
  return await checkpointLocator(page, match[0]).and(page.locator(':focus')).count() === 1 ? match[0] : 'undeclared'
}

/** Wait briefly for focus to settle on `expected`; return what is focused. */
export async function settleFocus(page: Page, expected: string, timeout = 1500): Promise<string> {
  let observed = ''
  try {
    await expect
      .poll(async () => (observed = await focusedCheckpoint(page)), { timeout, intervals: [50, 100, 200] })
      .toBe(expected)
  } catch {
    // Not reached within the budget: report what holds focus instead.
  }
  return observed
}
