// Appends the counts-only summary to $GITHUB_STEP_SUMMARY (or prints it locally).
import { appendFileSync, readFileSync } from 'node:fs'
import { browserCounts, renderSummary, unitCounts } from '../src/ci/summary.ts'

const read = (path: string): string | undefined => {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return undefined
  }
}

const text = renderSummary(
  unitCounts(read('ci-out/unit.tap')),
  browserCounts(read('ci-out/browser.json')),
)
const target = process.env.GITHUB_STEP_SUMMARY
if (target) appendFileSync(target, text)
else process.stdout.write(text)
