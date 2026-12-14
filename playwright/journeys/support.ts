import { expect, test, type Page } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join } from 'path';

/** Dev gateway: the site, /manager and /sourcing share this origin. */
export const base = process.env.DOMUS_DEV_URL || 'https://domustech-app-dev.vercel.app';
const identityUrl = process.env.E2E_IDENTITY_URL || 'https://domus-identity.vercel.app';
const tenant = process.env.E2E_TENANT || 'domus';

/** Identity test sessions know two account types; the e2e broker also holds the Manager modules. */
const accounts = {
  broker: { email: process.env.E2E_BROKER_EMAIL || 'e2e-broker@e2e.domustech.test', cookie: 'session' },
  customer: { email: process.env.E2E_CUSTOMER_EMAIL || 'e2e-owner@e2e.domustech.test', cookie: 'customer_session' },
} as const;

export type AccountKind = keyof typeof accounts;

/** One page of a journey: where to go and the h1 that proves the right page rendered. */
export interface PageStep {
  label: string;
  path: string;
  heading: string | RegExp;
}

/** The identity test session: its token also authenticates direct calls to the product APIs. */
export interface TestSession { token: string; user_id: string; account_type: string }

/**
 * Signs the browser in through the identity test-session route and returns the session. Fails the test when it
 * cannot. `tenantSlug` picks another dev tenant of the same account (default: E2E_TENANT).
 */
export async function login(page: Page, kind: AccountKind, tenantSlug: string = tenant): Promise<TestSession> {
  const secret = process.env.E2E_LOGIN_SECRET?.trim();
  if (!secret) throw new Error('E2E_LOGIN_SECRET is required for the protected journeys');
  const account = accounts[kind];
  const response = await fetch(`${identityUrl}/v1/test/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-E2E-Secret': secret },
    body: JSON.stringify({ tenant_slug: tenantSlug, email: account.email, account_type: kind }),
  });
  if (!response.ok) throw new Error(`identity test session failed: HTTP ${response.status} ${await response.text()}`);
  const session = (await response.json()) as Partial<TestSession>;
  if (!session.token || !session.user_id || session.account_type !== kind) throw new Error('identity test session returned an unexpected body');
  await page.context().addCookies([{
    name: account.cookie, value: session.token, url: base, httpOnly: true, secure: base.startsWith('https:'), sameSite: 'Lax',
  }]);
  return session as TestSession;
}

/** Full-page screenshot under playwright/reports/screenshots/<journey>/, also attached to the HTML report. */
export async function shot(page: Page, journey: string, index: number, label: string): Promise<void> {
  const dir = join(process.cwd(), 'playwright', 'reports', 'screenshots', journey);
  mkdirSync(dir, { recursive: true });
  const name = `${String(index).padStart(3, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;
  const body = await page.screenshot({ path: join(dir, name), fullPage: true });
  await test.info().attach(name, { body, contentType: 'image/png' });
}

/** Opens the page, checks the answer, the h1 and that no sign-in or not-found page came back, then shoots it. */
export async function visitPage(page: Page, journey: string, index: number, step: PageStep): Promise<void> {
  await test.step(step.label, async () => {
    const response = await page.goto(base + step.path, { waitUntil: 'domcontentloaded' });
    expect(response?.status(), `${step.path} HTTP status`).toBeLessThan(400);
    await expect(page, `${step.path} must not redirect to sign-in`).not.toHaveURL(/\/(sign-in|login|entrar)(\/|\?|$)/);
    await expect(page.getByRole('heading', { level: 1 }).first()).toHaveText(step.heading);
    await expect(page.getByText('Página não encontrada')).toHaveCount(0);
    // Client lists load after the h1: shoot the page with its data, not the loading state.
    await page.waitForLoadState('networkidle');
    await expect(page.getByText(/^Carregando/)).toHaveCount(0, { timeout: 30_000 });
    await shot(page, journey, index, step.label);
  });
}

/** Runs every step of a journey in order. */
export async function visitAll(page: Page, journey: string, steps: PageStep[]): Promise<void> {
  for (const [i, step] of steps.entries()) await visitPage(page, journey, i + 1, step);
}
