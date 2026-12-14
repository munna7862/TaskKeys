// TK-08: the copyable partner test, run here against the repaired demo served
// on loopback as if it were the partner's own app. The block between the
// pilot-snippet markers is copied verbatim into docs/pilot/INTEGRATION.md
// (tests/unit/pilot-journey.test.ts checks that it stays identical).
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { runJourney } from '../../src/runner/run.mts'
import { classify } from '../../src/result/classify.ts'
import { renderMarkdown } from '../../src/report/render.ts'

const page = readFileSync(new URL('../../fixtures/application-form.html', import.meta.url), 'utf8')
const server = createServer((_req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8')
  res.end(page)
})
let APP_ORIGIN = ''
test.beforeAll(async () => {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (typeof address !== 'object' || !address) throw new Error('server')
  APP_ORIGIN = `http://127.0.0.1:${address.port}`
})
test.afterAll(async () => {
  await new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections() })
})
function loadJourney() {
  const journey = JSON.parse(readFileSync(new URL('../../docs/pilot/journey.json', import.meta.url), 'utf8'))
  // The copyable journey names a placeholder origin; point it at this test server.
  journey.start.url = `${APP_ORIGIN}${new URL(journey.start.url).pathname}`
  return journey
}

// pilot-snippet:start
test('apply_submit is keyboard-completable', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    const run = await runJourney(context, loadJourney(), {
      rootDir: process.cwd(),
      allowedOrigins: [APP_ORIGIN],
      tokens: { answer: 'Synthetic pilot answer' },
    })
    const result = classify(run.observation, run.declared)
    console.log(renderMarkdown([{ declared: run.declared, result }]))
    expect(result.status).toBe('completed')
  } finally {
    await context.close()
  }
})
// pilot-snippet:end

test('the copyable journey reports a seeded focus barrier as review, without private values', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  try {
    const journey = loadJourney()
    journey.start.url += '?variant=missing-confirmation'
    const run = await runJourney(context, journey, {
      rootDir: process.cwd(),
      allowedOrigins: [APP_ORIGIN],
      tokens: { answer: 'Synthetic pilot answer' },
    })
    const result = classify(run.observation, run.declared)
    expect(result).toMatchObject({ journeyId: 'apply_submit', status: 'review', reason: 'focus_mismatch', step: 'submit_valid' })
    const report = renderMarkdown([{ declared: run.declared, result }])
    for (const bad of ['Synthetic pilot answer', '127.0.0.1', 'missing-confirmation', 'Which topic']) expect(report).not.toContain(bad)
  } finally {
    await context.close()
  }
})
