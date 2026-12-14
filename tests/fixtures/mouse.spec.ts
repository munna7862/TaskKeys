// TK-02: mouse comparison, isolated to fixture validation. It shows each seeded
// keyboard defect is keyboard-specific (the mouse still finishes) and that
// missing-confirmation fails for every input method.
import { test, expect } from '@playwright/test'
import { announcement, checkpointLocator, manifest, openVariant, SYNTHETIC_ANSWER } from './fixture'

const fieldName = manifest.checkpoints.topic_field.name

for (const variant of manifest.variants) {
  test.describe(`mouse: ${variant.id}`, () => {
    test(`submit -> ${variant.mouse.submit}`, async ({ page }) => {
      await openVariant(page, variant.id)
      await page.getByRole('textbox', { name: fieldName }).fill(SYNTHETIC_ANSWER)
      await page.getByRole('button', { name: 'Submit' }).click()
      const status = checkpointLocator(page, 'confirmation')
      await expect(status).toHaveCount(1)
      const done = variant.mouse.submit === 'completed'
      if (done) await expect(status).toBeVisible()
      else await expect(status).toBeHidden()
      await expect(announcement(page)).toHaveText(done ? manifest.announcement.text : '')
    })

    test(`recovery -> ${variant.mouse.recovery}`, async ({ page }) => {
      await openVariant(page, variant.id)
      await page.getByRole('button', { name: 'Submit' }).click()
      await expect(page.getByRole('dialog', { name: 'Please enter a topic' })).toBeVisible()
      await page.getByRole('button', { name: 'Correct answer' }).click()
      await page.getByRole('textbox', { name: fieldName }).fill(SYNTHETIC_ANSWER)
      await page.getByRole('button', { name: 'Submit' }).click()
      const status = checkpointLocator(page, 'confirmation')
      await expect(status).toHaveCount(1)
      const done = variant.mouse.recovery === 'completed'
      if (done) await expect(status).toBeVisible()
      else await expect(status).toBeHidden()
      await expect(announcement(page)).toHaveText(done ? manifest.announcement.text : '')
    })
  })
}
