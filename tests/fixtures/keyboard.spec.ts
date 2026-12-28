// TK-02: keyboard proof for every variant and route listed in fixtures.json.
// Real key events only; expectations come from the manifest, not the page.
import { test, expect } from '@playwright/test'
import { announcement, checkpointLocator, manifest, openVariant, settleFocus, SYNTHETIC_ANSWER, type RouteId } from './fixture'
import { runKeyboardRoute, reachableByTab } from './routes'

const ROUTE_IDS = Object.keys(manifest.routes) as RouteId[]

for (const variant of manifest.variants) {
  test.describe(`keyboard: ${variant.id}`, () => {
    for (const route of ROUTE_IDS) {
      const expected = variant.keyboard[route]
      test(`${route} -> ${expected.outcome}`, async ({ page }) => {
        await openVariant(page, variant.id)
        const result = await runKeyboardRoute(page, route)
        if (expected.outcome === 'completed') {
          expect(result).toEqual({ completed: true })
          return
        }
        expect(result.completed).toBe(false)
        expect(result.firstDivergence).toBe(expected.firstDivergence)
        expect(result.observed).toBe(expected.observed)
        const confirmation = checkpointLocator(page, 'confirmation')
        await expect(confirmation).toHaveCount(1)
        await expect(confirmation).toBeHidden()
        await expect(announcement(page)).toHaveText('')
        if (expected.outcome === 'blocked') {
          // Seeded barrier: the expected control never receives keyboard focus.
          expect(await reachableByTab(page, expected.firstDivergence!)).toBe(false)
          await expect(confirmation).toBeHidden()
        } else if (expected.outcome === 'diverged') {
          // Wrong focus, but the expected control is still reachable by Tab.
          expect(await reachableByTab(page, expected.firstDivergence!)).toBe(true)
        }
      })
    }
  })
}

test('repaired: Escape cancels the clear dialog and restores focus with the answer kept', async ({ page }) => {
  await openVariant(page, 'repaired')
  await page.keyboard.press('Tab')
  await page.keyboard.type(SYNTHETIC_ANSWER)
  await page.keyboard.press('Tab')
  expect(await settleFocus(page, 'clear_button')).toBe('clear_button')
  await page.keyboard.press('Enter')
  expect(await settleFocus(page, 'keep_button')).toBe('keep_button')
  await page.keyboard.press('Escape')
  expect(await settleFocus(page, 'clear_button')).toBe('clear_button')
  await expect(page.getByRole('dialog', { name: 'Clear your answer?' })).toBeHidden()
  await expect(page.getByRole('textbox', { name: manifest.checkpoints.topic_field.name })).toHaveValue(SYNTHETIC_ANSWER)
})

test('repaired: Escape closes the error dialog and returns focus to the field', async ({ page }) => {
  await openVariant(page, 'repaired')
  for (const key of ['Tab', 'Tab', 'Tab', 'Enter']) await page.keyboard.press(key)
  expect(await settleFocus(page, 'correct_button')).toBe('correct_button')
  await page.keyboard.press('Escape')
  expect(await settleFocus(page, 'topic_field')).toBe('topic_field')
  await expect(page.getByRole('dialog', { name: 'Please enter a topic' })).toBeHidden()
})

test('repaired: the modal error dialog keeps Tab inside the page dialog', async ({ page, browserName }) => {
  await openVariant(page, 'repaired')
  for (const key of ['Tab', 'Tab', 'Tab', 'Enter']) await page.keyboard.press(key)
  expect(await settleFocus(page, 'correct_button')).toBe('correct_button')
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('Tab')
    const observed = await settleFocus(page, 'correct_button', 300)
    // Firefox and WebKit may focus the named dialog itself between cycles.
    const inside = browserName === 'chromium' ? ['correct_button', 'page_body']
      : ['correct_button', 'page_body', 'error_dialog']
    expect(inside).toContain(observed)
    expect(observed).not.toBe('background_link')
  }
})

test('discard, recover from empty submission and finish', async ({ page }) => {
  await openVariant(page, 'repaired')
  const press = async (key: string, checkpoint: string) => {
    await page.keyboard.press(key)
    await expect(checkpointLocator(page, checkpoint)).toBeFocused()
  }
  await press('Tab', 'topic_field')
  await page.keyboard.type(SYNTHETIC_ANSWER)
  await press('Tab', 'clear_button')
  await press('Enter', 'keep_button')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Clear it' })).toBeFocused()
  await press('Shift+Tab', 'keep_button')
  await page.keyboard.press('Tab')
  await press('Enter', 'topic_field')
  await expect(checkpointLocator(page, 'topic_field')).toHaveValue('')
  await press('Tab', 'clear_button')
  await press('Tab', 'submit_button')
  await press('Enter', 'correct_button')
  await press('Enter', 'topic_field')
  await page.keyboard.type(SYNTHETIC_ANSWER)
  await press('Tab', 'clear_button')
  await press('Tab', 'submit_button')
  await press('Enter', 'confirmation')
  await expect(announcement(page)).toHaveText(manifest.announcement.text)
})
