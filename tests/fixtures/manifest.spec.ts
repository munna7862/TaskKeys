// TK-02: the manifest and the fixture page agree, and checkpoints resolve by role.
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkpointLocator, manifest, openVariant, fixtureUrl, ROOT } from './fixture'

const html = readFileSync(join(ROOT, manifest.fixture), 'utf8')

test('variant IDs match the page and are unique', () => {
  const ids = manifest.variants.map(v => v.id)
  expect(new Set(ids).size).toBe(ids.length)
  const list = html.match(/const VARIANTS = (\[[^\]]*\])/)
  expect(list, 'VARIANTS list in fixture page').not.toBeNull()
  expect(JSON.parse(list![1].replace(/'/g, '"'))).toEqual(ids)
})

test('checkpoint names are stable ASCII IDs that map to unique page elements', () => {
  const elementIds = new Set<string>()
  for (const [name, cp] of Object.entries(manifest.checkpoints)) {
    expect(name).toMatch(/^[a-z][a-z0-9_]*$/)
    expect(elementIds.has(cp.elementId)).toBe(false)
    elementIds.add(cp.elementId)
    expect(html.match(new RegExp(`id="${cp.elementId}"`, 'g')) ?? []).toHaveLength(1)
  }
})

test('each broken variant names its defect and a divergence; working variants have none', () => {
  for (const v of manifest.variants) {
    const routes = Object.values(v.keyboard)
    const broken = routes.some(r => r.outcome !== 'completed')
    expect(broken).toBe(v.seededDefect !== null)
    for (const r of routes) {
      if (r.outcome === 'completed') expect(r.firstDivergence).toBeUndefined()
      else expect(Object.keys(manifest.checkpoints)).toContain(r.firstDivergence)
    }
  }
  expect(manifest.variants.filter(v => v.seededDefect === null).length).toBeGreaterThan(0)
})

test('page checkpoints resolve by role and accessible name in Chromium', async ({ page }) => {
  await openVariant(page, 'repaired')
  for (const name of ['topic_field', 'clear_button', 'submit_button', 'confirmation']) {
    await expect(checkpointLocator(page, name)).toHaveAttribute('id', manifest.checkpoints[name].elementId)
  }
  await expect(page.getByRole('status')).toHaveAttribute('id', manifest.announcement.elementId)
  await expect(page.getByRole('status')).toHaveText('')
})

test('no variant means repaired', async ({ page }) => {
  await page.goto(fixtureUrl('').replace(/\?variant=$/, ''))
  await expect(page.locator('html')).toHaveAttribute('data-variant', 'repaired')
  await expect(checkpointLocator(page, 'submit_button')).toBeVisible()
})

test('an unknown variant fails closed: no form, an alert, nothing to complete', async ({ page }) => {
  await page.goto(fixtureUrl('repiared'))
  await expect(page.locator('html')).toHaveAttribute('data-variant', 'unknown')
  await expect(page.getByRole('alert')).toHaveText('Unknown fixture variant. Nothing to test on this page.')
  for (const name of Object.keys(manifest.checkpoints)) await expect(checkpointLocator(page, name)).toHaveCount(0)
})
