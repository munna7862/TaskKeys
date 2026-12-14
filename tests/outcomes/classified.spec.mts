// TK-04 part 2: real Chromium runner output classified end to end.
// Each run gets its own fresh context, as the runner requires.
import { test, expect, type Browser } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { runJourney } from '../../src/runner/run.mts'
import type { Journey } from '../../src/runner/contract.mts'
import { classify } from '../../src/result/classify.ts'

const TOKEN = 'Synthetic outcome answer'
const example = (route: string): Journey =>
  JSON.parse(readFileSync(new URL(`../../contracts/examples/${route}.json`, import.meta.url), 'utf8'))
const withVariant = (route: string, variant: string): Journey => {
  const j = example(route)
  if (j.start.kind !== 'local-fixture') throw new Error('example is not a local fixture')
  j.start.variant = variant
  return j
}

async function run(browser: Browser, journey: Journey, extra: { comparisonKey?: string; allowedOrigins?: string[] } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    return await runJourney(context, journey, { rootDir: process.cwd(), tokens: { answer: TOKEN }, ...extra })
  } finally {
    await context.close()
  }
}

const noPrivateFields = (result: unknown) => {
  const text = JSON.stringify(result)
  for (const bad of [TOKEN, 'runId', 'comparisonKey', 'assertionIndex', 'file:', 'http']) expect(text).not.toContain(bad)
}

for (const route of ['submit', 'recovery', 'cancel']) {
  for (const variant of ['repaired', 'benign-footer']) {
    test(`TK-04 ${route} on ${variant} classifies as completed`, async ({ browser }) => {
      const { observation, declared } = await run(browser, withVariant(route, variant))
      const result = classify(observation, declared)
      expect(result).toMatchObject({ journeyId: route, status: 'completed' })
      expect(result.reason).toBeUndefined()
      noPrivateFields(result)
    })
  }
}

const SEEDED: Array<[route: string, variant: string, step: string, observed: string]> = [
  ['recovery', 'skipped-correction', 'submit_empty', 'submit_button'],
  ['recovery', 'escaped-dialog', 'submit_empty', 'submit_button'],
  ['cancel', 'no-focus-restore', 'keep_answer', 'no_focus'],
  ['submit', 'missing-confirmation', 'submit_valid', 'no_focus'],
]

for (const [route, variant, step, observed] of SEEDED) {
  test(`TK-04 ${variant} is review once and blocker only when an independent run reproduces it`, async ({ browser }) => {
    const first = await run(browser, withVariant(route, variant), { comparisonKey: `seed.${variant}` })
    const single = classify(first.observation, first.declared)
    expect(single).toMatchObject({ journeyId: route, status: 'review', reason: 'focus_mismatch', step, observed })
    noPrivateFields(single)

    // Same object is not independent evidence.
    expect(classify(first.observation, first.declared, { reproduction: first.observation }).status).toBe('review')

    const second = await run(browser, withVariant(route, variant), { comparisonKey: `seed.${variant}` })
    const reproduced = classify(first.observation, first.declared, { reproduction: second.observation })
    expect(reproduced).toMatchObject({ status: 'blocker', reason: 'focus_mismatch', step, observed })
    noPrivateFields(reproduced)

    // A run under another comparison key is not the same controlled comparison.
    const other = await run(browser, withVariant(route, variant), { comparisonKey: 'another.context' })
    expect(classify(first.observation, first.declared, { reproduction: other.observation }).status).toBe('review')
  })
}

test('TK-04 a repaired run never upgrades a seeded review to blocker', async ({ browser }) => {
  const seeded = await run(browser, withVariant('cancel', 'no-focus-restore'), { comparisonKey: 'mixed' })
  const repaired = await run(browser, withVariant('cancel', 'repaired'), { comparisonKey: 'mixed' })
  expect(classify(seeded.observation, seeded.declared, { reproduction: repaired.observation }).status).toBe('review')
})

test('TK-04 every keyboard step passes but the confirmation text is wrong: review, outcome_missing', async ({ browser }) => {
  const journey = withVariant('submit', 'repaired')
  journey.outcome.text = 'A different synthetic confirmation'
  const { observation, declared } = await run(browser, journey)
  expect(classify(observation, declared)).toMatchObject({ status: 'review', reason: 'outcome_missing' })
})

test('TK-04 slow setup is inconclusive, never a keyboard finding', async ({ browser }) => {
  const server = createServer((_req, res) => {
    const timer = setTimeout(() => res.end('<!doctype html><title>Late</title>'), 1500)
    res.on('close', () => clearTimeout(timer))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (typeof address !== 'object' || !address) throw new Error('server')
  const origin = `http://127.0.0.1:${address.port}`
  try {
    const journey = example('submit')
    journey.start = { kind: 'owned-app', url: `${origin}/form` }
    journey.timeoutMs = 300
    const { observation, declared } = await run(browser, journey, { allowedOrigins: [origin] })
    const result = classify(observation, declared)
    expect(result).toMatchObject({ status: 'inconclusive', reason: 'setup_timeout' })
    noPrivateFields(result)
  } finally {
    await new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections() })
  }
})

test('TK-04 invalid contract and missing token classify as inconclusive before any browser work', async ({ browser }) => {
  const bad = example('submit')
  bad.steps[0].expectFocus = 'not_declared'
  const invalid = await run(browser, bad)
  expect(classify(invalid.observation, invalid.declared)).toMatchObject({ status: 'inconclusive', reason: 'invalid_contract' })

  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    const missing = await runJourney(context, example('submit'), { rootDir: process.cwd(), tokens: {} })
    expect(classify(missing.observation, missing.declared)).toMatchObject({ status: 'inconclusive', reason: 'missing_token' })
  } finally {
    await context.close()
  }
})
