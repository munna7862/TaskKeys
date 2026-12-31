import { defineConfig, devices } from '@playwright/test'

// TK-02 fixture proof. Scoped cross-engine checks, local files and synthetic loopback servers.
// Traces, screenshots and videos stay off so no page content leaves the run.
export default defineConfig({
  testDir: 'tests',
  testMatch: ['**/fixtures/*.spec.ts', '**/runner/*.spec.mts', '**/outcomes/*.spec.mts', '**/pilot/*.spec.mts'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // In CI nothing is printed: the JSON file stays on the runner and only its
  // counts reach the job summary. Rerun locally for readable failures.
  reporter: process.env.CI ? [['json', { outputFile: 'ci-out/browser.json' }]] : 'list',
  use: {
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    actionTimeout: 4000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(['firefox', 'webkit'] as const).map(browserName => ({
      name: browserName, use: { browserName },
      testMatch: [
        '**/fixtures/keyboard.spec.ts', '**/runner/recovery.spec.mts', '**/runner/report.spec.mts',
        '**/runner/document-focus.spec.mts', '**/runner/error-semantics.spec.mts',
      ],
    })),
  ],
})
