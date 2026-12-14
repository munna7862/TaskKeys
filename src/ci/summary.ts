// TK-06: build a CI job summary from test counts only.
// Inputs are local result files; the output holds integers and fixed words,
// never test names, file paths, URLs, error text or page content.

export interface Counts {
  passed: number
  failed: number
  skipped: number
}

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0

/** Reads the summary lines that `node --test` writes at the end of TAP output. */
export function unitCounts(tap: string | undefined): Counts | undefined {
  if (typeof tap !== 'string') return undefined
  const read = (key: string): number | undefined => {
    const m = tap.match(new RegExp(`^# ${key} (\\d+)$`, 'm'))
    return m ? Number(m[1]) : undefined
  }
  const pass = read('pass')
  const fail = read('fail')
  const cancelled = read('cancelled')
  const skipped = read('skipped')
  const todo = read('todo')
  if (![pass, fail, cancelled, skipped, todo].every(isCount)) return undefined
  return { passed: pass!, failed: fail! + cancelled!, skipped: skipped! + todo! }
}

/** Reads `stats` from Playwright's JSON reporter; flaky runs count as failed. */
export function browserCounts(json: string | undefined): Counts | undefined {
  if (typeof json !== 'string') return undefined
  let stats: unknown
  try {
    stats = (JSON.parse(json) as { stats?: unknown })?.stats
  } catch {
    return undefined
  }
  if (!stats || typeof stats !== 'object') return undefined
  const { expected, unexpected, flaky, skipped } = stats as Record<string, unknown>
  if (![expected, unexpected, flaky, skipped].every(isCount)) return undefined
  return {
    passed: expected as number,
    failed: (unexpected as number) + (flaky as number),
    skipped: skipped as number,
  }
}

const row = (suite: string, c: Counts | undefined): string =>
  c ? `| ${suite} | ${c.passed} | ${c.failed} | ${c.skipped} |` : `| ${suite} | not run | not run | not run |`

export function renderSummary(unit: Counts | undefined, browser: Counts | undefined): string {
  return [
    '### TaskKeys test counts',
    '',
    '| Suite | Passed | Failed | Skipped |',
    '|---|---|---|---|',
    row('Unit', unit),
    row('Chromium fixtures', browser),
    '',
    'Counts only. No traces, screenshots, videos, test names or page content are published.',
    '',
  ].join('\n')
}
