// TK-06 part 2: run the three example journeys on the local synthetic demo in
// Chromium and publish only the TK-05 redacted report. Fails if any journey
// does not complete, so a broken demo can't pass quietly.
import { chromium } from '@playwright/test'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { runJourney } from '../src/runner/run.mts'
import { classify } from '../src/result/classify.ts'
import { renderMarkdown, type ReportEntry } from '../src/report/render.ts'

const ROUTES = ['submit', 'recovery', 'cancel']
const TOKENS = { answer: 'Synthetic demo answer' }

const entries: ReportEntry[] = []
const browser = await chromium.launch()
try {
  for (const route of ROUTES) {
    const contract = JSON.parse(readFileSync(`contracts/examples/${route}.json`, 'utf8'))
    const context = await browser.newContext({ serviceWorkers: 'block' })
    try {
      const run = await runJourney(context, contract, { rootDir: process.cwd(), tokens: TOKENS })
      entries.push({ declared: run.declared, result: classify(run.observation, run.declared) })
    } finally {
      await context.close()
    }
  }
} finally {
  await browser.close()
}

const markdown = renderMarkdown(entries)
mkdirSync('ci-out', { recursive: true })
writeFileSync('ci-out/demo-report.md', markdown)
const heading = '### Local demo journeys\n\nThe three example journeys run once on the synthetic demo form.\n\n'
const body = markdown.replace(/^# TaskKeys journey report\n\n/, '')
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, heading + body + '\n')
process.stdout.write(heading + body)

const completed = entries.filter((e) => (e.result as { status?: string }).status === 'completed').length
process.exitCode = completed === ROUTES.length ? 0 : 1
