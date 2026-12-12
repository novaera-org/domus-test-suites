import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './journeys',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: [['html', { outputFolder: 'playwright/reports/html-report', open: 'never' }]],
  use: {
    baseURL: 'https://domustech-app-dev.vercel.app',
    screenshot: 'always',
    video: 'retain-on-failure',
    trace: 'on-first-retry',
    viewport: { width: 1440, height: 900 },
  },
  projects: [{ name: 'journeys', testMatch: '**/*.journey.ts' }],
});
