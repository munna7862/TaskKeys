// Keyboard routes for TK-02 fixture validation. Fixture-local until the TK-01
// contract defines the journey format; checkpoint names come from fixtures.json.
import { expect, type Page } from '@playwright/test'
import { manifest, settleFocus, SYNTHETIC_ANSWER, type RouteId } from './fixture'

export type Step =
  | { press: string; expect: string }
  | { type: 'answer'; expect: string }

export const ROUTES: Record<RouteId, Step[]> = {
  submit: [
    { press: 'Tab', expect: 'topic_field' },
    { type: 'answer', expect: 'topic_field' },
    { press: 'Tab', expect: 'clear_button' },
    { press: 'Tab', expect: 'submit_button' },
    { press: 'Enter', expect: 'confirmation' },
  ],
  recovery: [
    { press: 'Tab', expect: 'topic_field' },
    { press: 'Tab', expect: 'clear_button' },
    { press: 'Tab', expect: 'submit_button' },
    { press: 'Enter', expect: 'correct_button' },
    { press: 'Enter', expect: 'topic_field' },
    { type: 'answer', expect: 'topic_field' },
    { press: 'Tab', expect: 'clear_button' },
    { press: 'Tab', expect: 'submit_button' },
    { press: 'Enter', expect: 'confirmation' },
  ],
  cancel: [
    { press: 'Tab', expect: 'topic_field' },
    { type: 'answer', expect: 'topic_field' },
    { press: 'Tab', expect: 'clear_button' },
    { press: 'Enter', expect: 'keep_button' },
    { press: 'Enter', expect: 'clear_button' },
    { press: 'Tab', expect: 'submit_button' },
    { press: 'Enter', expect: 'confirmation' },
  ],
}

export interface RouteResult {
  completed: boolean
  step?: number
  firstDivergence?: string
  observed?: string
}

/** Run a route with real key events and stop at the first divergent checkpoint. */
export async function runKeyboardRoute(page: Page, route: RouteId): Promise<RouteResult> {
  const steps = ROUTES[route]
  for (let i = 0; i < steps.length; i++) {
    const step = steps[i]
    if ('press' in step) await page.keyboard.press(step.press)
    else await page.keyboard.type(SYNTHETIC_ANSWER)
    const observed = await settleFocus(page, step.expect)
    if (observed !== step.expect) return { completed: false, step: i + 1, firstDivergence: step.expect, observed }
    // Focus matched by id; also confirm it by role and accessible name.
    const cp = manifest.checkpoints[step.expect]
    await expect(page.getByRole(cp.role as Parameters<Page['getByRole']>[0], { name: cp.name })).toBeFocused()
    if (step.expect === 'correct_button') await expect(page.getByRole('dialog', { name: 'Please enter a topic' })).toBeVisible()
    if (step.expect === 'keep_button') await expect(page.getByRole('dialog', { name: 'Clear your answer?' })).toBeVisible()
  }
  await expect(page.getByRole('status', { name: manifest.checkpoints.confirmation.name })).toBeVisible()
  return { completed: true }
}

/** After a divergence, press Tab up to `limit` times; true if `target` ever receives focus. */
export async function reachableByTab(page: Page, target: string, limit = 12): Promise<boolean> {
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab')
    if ((await settleFocus(page, target, 300)) === target) return true
  }
  return false
}
