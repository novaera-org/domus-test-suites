import { type Page } from '@playwright/test';

export async function loginAsBroker(page: Page) {
  await page.goto('/pt-BR/sign-in');
  await page.screenshot({ path: 'playwright/reports/screenshots/auth/login-page.png', fullPage: true });

  // TODO: adjust selectors to real UI
  // await page.fill('input[name="email"]', 'broker@test.domus');
  // await page.fill('input[name="password"]', process.env.E2E_BROKER_PASSWORD || '');
  // await page.click('button[type="submit"]');
}
