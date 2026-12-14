// TK-06: build a CI job summary from test counts only.
// Inputs are local result files; the output holds bounded integers and fixed
// words, never test names, file paths, URLs, error text or page content.

export interface Counts {
  passed: number
  failed: number
  skipped: number
}

const MAX_COUNT = 1_000_000
const count = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= MAX_COUNT ? v : undefined

/** Re-checks a Counts value at the render boundary; anything odd is "not run". */
function normalize(c: unknown): Counts | undefined {
  if (!c || typeof c !== 'object') return undefined
  const { passed, failed, skipped } = c as Record<string, unknown>
  const p = count(passed)
  const f = count(failed)
  const s = count(skipped)
  return p === undefined || f === undefined || s === undefined ? undefined : { passed: p, failed: f, skipped: s }
}

const sum = (...parts: Array<number | undefined>): number | undefined =>
  parts.some((x) => x === undefined) ? undefined : count(parts.reduce<number>((a, b) => a + b!, 0))

/** Reads only the summary lines that `node --test` writes at the end of TAP output. */
export function unitCounts(tap: string | undefined): Counts | undefined {
  if (typeof tap !== 'string') return undefined
  const read = (key: string): number | undefined => {
    const all = [...tap.matchAll(new RegExp(`^# ${key} (\\d{1,7})$`, 'gm'))]
    return all.length === 1 ? count(Number(all[0][1])) : undefined
  }
  return normalize({
    passed: read('pass'),
    failed: sum(read('fail'), read('cancelled')),
    skipped: sum(read('skipped'), read('todo')),
  })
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
  const s = stats as Record<string, unknown>
  return normalize({
    passed: count(s.expected),
    failed: sum(count(s.unexpected), count(s.flaky)),
    skipped: count(s.skipped),
  })
}

const row = (suite: string, raw: unknown): string => {
  const c = normalize(raw)
  return c ? `| ${suite} | ${c.passed} | ${c.failed} | ${c.skipped} |` : `| ${suite} | not run | not run | not run |`
}

export function renderSummary(unit: unknown, browser: unknown): string {
  return [
    '### TaskKeys test counts',
    '',
    '| Suite | Passed | Failed | Skipped |',
    '|---|---|---|---|',
    row('Unit', unit),
    row('Chromium fixtures', browser),
    '',
    'Counts only. CI prints no test names, diagnostics, traces, screenshots or page content; rerun locally to read failures.',
    '',
  ].join('\n')
}
