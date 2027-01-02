import { defineConfig } from '@playwright/test'

const url = 'http://localhost:3100'

export default defineConfig({
  testDir: 'tests/e2e',
  // The tests share one database and follow one family through setup.
  workers: 1,
  timeout: 20_000,
  globalSetup: './tests/e2e/setup.ts',
  use: {
    baseURL: url,
    timezoneId: 'America/Los_Angeles',
    // Set PLAYWRIGHT_CHROMIUM to use a browser that is already installed.
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM || undefined },
  },
  webServer: {
    command: 'npm run build && npm run start -- -p 3100',
    url: `${url}/sign-in`,
    timeout: 120_000,
    env: {
      DATABASE_URL: process.env.DATABASE_URL ?? '',
      BETTER_AUTH_URL: url,
      BETTER_AUTH_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
      TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
      GOOGLE_CLIENT_ID: 'test-client',
      GOOGLE_CLIENT_SECRET: 'test-secret',
      EMAIL_OUTBOX_FILE: '.outbox.e2e.jsonl',
      PUSH_OUTBOX_FILE: '.push.e2e.jsonl',
    },
  },
})
