import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  timeout: 15_000,
  use: {
    baseURL: 'http://localhost:3100',
    // Set PLAYWRIGHT_CHROMIUM to use a browser that is already installed.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined },
  },
  webServer: {
    command: 'npm run build && npm run start -- -p 3100',
    url: 'http://localhost:3100/board',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
