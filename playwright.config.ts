import { defineConfig } from '@playwright/test'
import { existsSync } from 'node:fs'
const systemChrome =
  process.platform === 'win32' &&
  existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
    ? 'chrome'
    : undefined
export default defineConfig({
  testDir: 'tests/browser',
  timeout: 60000,
  expect: { timeout: 10000 },
  workers: 2,
  fullyParallel: true,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    channel: process.env.AGENTDOCK_BROWSER_CHANNEL || systemChrome || undefined,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
})
