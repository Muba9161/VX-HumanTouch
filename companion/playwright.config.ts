import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { E2E } from './sandbox/settings';

/**
 * Browser tests at phone and desktop widths. The companion runs against a
 * stand-in Forgejo, a fake root helper and its own test database (created and
 * seeded by e2e/global-setup.ts from TEST_DATABASE_URL). See "Checks" in README.md.
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: E2E.baseUrl,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'phone-375',
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, hasTouch: true },
    },
    {
      name: 'phone-412',
      use: { ...devices['Desktop Chrome'], viewport: { width: 412, height: 915 }, hasTouch: true },
    },
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `npx next dev --port ${E2E.port}`,
    cwd: path.resolve(__dirname),
    url: `${E2E.baseUrl}/connect.sh`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: E2E.serverEnv(),
  },
});
