import { defineConfig, devices } from '@playwright/test'

// TK-02 fixture proof. Chromium only, local file fixtures, no network.
// Traces, screenshots and videos stay off so no page content leaves the run.
export default defineConfig({
  testDir: 'tests',
  testMatch: ['**/fixtures/*.spec.ts', '**/runner/*.spec.mts', '**/outcomes/*.spec.mts'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: {
    serviceWorkers: 'block',
    trace: 'off',
    screenshot: 'off',
    video: 'off',
    actionTimeout: 4000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
