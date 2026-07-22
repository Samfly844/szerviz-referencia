import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/global-setup.ts',
  globalTeardown: './tests/e2e/global-teardown.ts',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3000',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx prisma generate && npx next dev -p 3000',
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      // A teszt-user-ek sok egymást követő loginViaApi hívást indítanak (minden spec saját
      // beforeEach-je) — ez a normál login rate limitbe futna. Csak ezen a Playwright-indította
      // dev szerveren aktív, sosem az éles buildben vagy a fejlesztő saját `next dev`-jében.
      E2E_DISABLE_RATE_LIMIT: 'true',
    },
  },
});
