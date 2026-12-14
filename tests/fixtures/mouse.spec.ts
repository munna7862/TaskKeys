// Mouse comparison, isolated to fixture validation. Pointer routes can still
// complete several keyboard/semantic defects. Missing confirmation fails for
// both; cancel-specific behavior is separately proved by keyboard.
import { test, expect, type Page } from '@playwright/test'
import { announcement, checkpointLocator, manifest, openVariant, SYNTHETIC_ANSWER } from './fixture'

const fieldName = manifest.checkpoints.topic_field.name
// Isolated mouse proof: an unlabeled field is still visually reachable in the fixture.
const mouseField = (page: Page, variant: string) => variant === 'unnamed-topic-field' ? page.locator('#topic') : page.getByRole('textbox', { name: fieldName })

for (const variant of manifest.variants) {
  test.describe(`mouse: ${variant.id}`, () => {
    test(`submit -> ${variant.mouse.submit}`, async ({ page }) => {
      await openVariant(page, variant.id)
      await mouseField(page, variant.id).fill(SYNTHETIC_ANSWER)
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
      await mouseField(page, variant.id).fill(SYNTHETIC_ANSWER)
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
