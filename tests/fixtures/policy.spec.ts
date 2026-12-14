// TK-02 guard: keyboard proof code must not skip barriers with mouse or
// scripted shortcuts. Mouse calls are allowed only in mouse.spec.ts.
import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const KEYBOARD_FILES = ['keyboard.spec.ts', 'routes.ts', 'fixture.ts']
const FORBIDDEN = [/\.click\(/, /\.dblclick\(/, /\.fill\(/, /\.focus\(/, /\.check\(/, /\.tap\(/, /\.dispatchEvent\(/, /\.selectOption\(/, /page\.mouse/, /\.setInputFiles\(/, /\$eval/, /innerHTML/, /\.value\s*=/]

for (const file of KEYBOARD_FILES) {
  test(`${file} uses keyboard events and read-only focus checks only`, () => {
    const source = readFileSync(join(__dirname, file), 'utf8')
      .split('\n')
      .filter(line => !line.trim().startsWith('//'))
      .join('\n')
    for (const pattern of FORBIDDEN) expect(source, `${file} must not match ${pattern}`).not.toMatch(pattern)
  })
}
