import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.DOMUS_DEV_URL || 'https://domustech-app-dev.vercel.app';

export default defineConfig({
  testDir: './playwright/journeys',
  timeout: 120_000,
  expect: {
    timeout: 15_000,
  },
  fullyParallel: false, // journeys should run sequentially for clear screenshots
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [
    ['line'],
    ['html', { outputFolder: 'playwright/reports/html-report', open: 'never' }],
    ['json', { outputFile: 'playwright/reports/results.json' }],
  ],
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'always',
    video: 'retain-on-failure',
    viewport: { width: 1440, height: 900 },
  },
  projects: [
    {
      name: 'owner-portal',
      testMatch: /owner-portal\.journey\.ts/,
    },
    {
      name: 'broker-portal',
      testMatch: /broker-(portal|search)\.journey\.ts/,
    },
    {
      name: 'sourcing-public',
      testMatch: /sourcing-public\.journey\.ts/,
    },
    {
      name: 'manager-cadastros',
      testMatch: /manager-cadastros\.journey\.ts/,
      use: { locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
    },
    {
      name: 'leasing',
      testMatch: /\/leasing\.journey\.ts$/,
      use: { locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
    },
    // Manager journeys: São Paulo dates, as the screens and the API compute them.
    ...['leasing-operations', 'erp', 'crm', 'manager-settings'].map((name) => ({
      name,
      testMatch: new RegExp(`/${name}\\.journey\\.ts$`),
      use: { locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' },
    })),
    {
      name: 'privacy',
      testMatch: /privacy\.journey\.ts/,
    },
    {
      name: 'public-pages',
      testMatch: /public-pages\.journey\.ts/,
    },
    {
      name: 'site-catalog',
      testMatch: /site-catalog\.journey\.ts/,
    },
    {
      name: 'site-guides',
      testMatch: /site-guides\.journey\.ts/,
    },
  ],
});
