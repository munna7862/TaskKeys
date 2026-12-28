// Only numeric indices and counts. Never print test names, errors or page data.
import { readFileSync } from 'node:fs'

const { suites, stats } = JSON.parse(readFileSync('ci-out/browser.json', 'utf8'))
const { expected, unexpected, skipped, flaky, duration } = stats
console.log({ expected, unexpected, skipped, flaky, duration })
let index = 0
function visit(suite) {
  for (const spec of suite.specs) {
    index++
    if (!spec.ok) {
      const error = spec.tests[0]?.results[0]?.error
      const line = Number(error?.location?.line)
      console.log({ failedCase: index, assertionLine: Number.isSafeInteger(line) ? line : 0 })
    }
  }
  suite.suites?.forEach(visit)
}
suites.forEach(visit)
