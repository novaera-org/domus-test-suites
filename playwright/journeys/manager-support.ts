import { expect, test, type Locator, type Page } from '@playwright/test';
import { randomUUID } from 'crypto';
import { base, login, shot, visitPage } from './support';

export { base };

/** Manager web under the dev gateway, pt-BR. Paths for visitPage() start at the gateway origin. */
export const m = '/manager/pt-BR';
export const web = `${base}${m}`;

/** Unique per run: every record a Manager journey creates carries `[E2E] <runId>`. */
export const runId = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}-${Math.random().toString(36).slice(2, 6)}`;
export const label = (what: string): string => `[E2E] ${runId} ${what}`;

export interface CallOptions { body?: unknown; ifMatch?: number; idempotent?: boolean; expect?: number | number[] }

/**
 * Client of the Manager web BFF (`/manager/api/v1/...`), authenticated by the same session cookie as the browser.
 * Writes need `Origin` equal to the web origin; `ifMatch` sends `If-Match: "<rev>"`.
 */
export class ManagerApi {
  constructor(readonly token: string) {}

  async call<T = any>(method: string, path: string, options: CallOptions = {}): Promise<{ status: number; body: T }> {
    const headers: Record<string, string> = { Cookie: `session=${this.token}`, Origin: base, Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.ifMatch !== undefined) headers['If-Match'] = `"${options.ifMatch}"`;
    if (options.idempotent) headers['Idempotency-Key'] = randomUUID();
    const url = `${base}/manager/api/v1/${path.replace(/^\//, '')}`;
    const response = await fetch(url, {
      method, headers, redirect: 'manual', body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    let body: any = text;
    try { body = text ? JSON.parse(text) : null; } catch { /* non-JSON body kept as text */ }
    const expected = options.expect === undefined ? undefined : ([] as number[]).concat(options.expect);
    if (expected ? !expected.includes(response.status) : !response.ok) {
      throw new Error(`${method} /manager/api/v1/${path} answered HTTP ${response.status}: ${text.slice(0, 300)}`);
    }
    return { status: response.status, body: body as T };
  }

  get<T = any>(path: string, options?: CallOptions) { return this.call<T>('GET', path, options); }
  post<T = any>(path: string, body: unknown, options: CallOptions = {}) { return this.call<T>('POST', path, { ...options, body }); }
  patch<T = any>(path: string, body: unknown, options: CallOptions = {}) { return this.call<T>('PATCH', path, { ...options, body }); }
  put<T = any>(path: string, body: unknown, options: CallOptions = {}) { return this.call<T>('PUT', path, { ...options, body }); }
}

export interface ManagerSession { api: ManagerApi; userId: string }

/** Signs the browser in as the e2e broker (tenant E2E_TENANT, or `tenantSlug`) and returns an API client. */
export async function signIn(page: Page, tenantSlug?: string): Promise<ManagerSession> {
  const session = await login(page, 'broker', tenantSlug);
  return { api: new ManagerApi(session.token), userId: session.user_id };
}

/** Waits until the client lists loaded: no request in flight and no loading text on screen. */
export async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await expect(page.getByText(/^Carregando/)).toHaveCount(0, { timeout: 30_000 });
}

/**
 * Numbered full-page screenshots of one journey. `open` navigates with the checks of visitPage (status, no sign-in,
 * exact h1) and shoots; `snap` shoots the current state after it settled.
 */
export function camera(page: Page, journey: string) {
  let index = 0;
  return {
    open: (name: string, path: string, heading: string | RegExp) =>
      visitPage(page, journey, ++index, { label: name, path, heading }),
    snap: (name: string) => test.step(`screenshot: ${name}`, async () => {
      await settle(page);
      await shot(page, journey, ++index, name);
    }),
  };
}

export type Camera = ReturnType<typeof camera>;

/** Error alerts of the page, without Next's route announcer (also role="alert"). */
export function pageAlerts(page: Page): Locator {
  return page.locator('[role="alert"]:not(#__next-route-announcer__)');
}

export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** "R$ 2.000,00" with any space after the symbol (Intl uses a no-break space). */
export function money(amount: string): RegExp {
  return new RegExp(`R\\$\\s?${escapeRegExp(amount)}`);
}

/** "R$ 1.234,56" from cents, with a plain space as formatLeasingMoney writes it. */
export function brl(cents: number | string | bigint): string {
  const value = BigInt(cents);
  const abs = value < 0n ? -value : value;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${value < 0n ? '-' : ''}R$ ${whole},${String(abs % 100n).padStart(2, '0')}`;
}

/** Exactly the text, as a whole-string regular expression. */
export function exact(text: string): RegExp {
  return new RegExp(`^${escapeRegExp(text)}$`);
}

const zone = 'America/Sao_Paulo';

/** `YYYY-MM-DD`: the civil date in São Paulo. */
export function localDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** `YYYY-MM`: the competence `back` months before the current São Paulo month. */
export function competenceBack(back: number): string {
  const [year, month] = localDate().split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month - 1 - back, 1)).toISOString().slice(0, 7);
}

/** `DD/MM/YYYY` of a `YYYY-MM-DD` date, as the pt-BR screens show it. */
export function brDate(date: string): string {
  const [year, month, day] = date.split('-');
  return `${day}/${month}/${year}`;
}

/** `MM/YYYY` of a `YYYY-MM` competence. */
export function brCompetence(competence: string): string {
  const [year, month] = competence.split('-');
  return `${month}/${year}`;
}

/** The last day of a `YYYY-MM` month, as `YYYY-MM-DD`. */
export function lastDay(competence: string): string {
  const [year, month] = competence.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** Answers every window.confirm/prompt of the page with OK (and `text` for a prompt). */
export function acceptDialogs(page: Page, text?: string): void {
  page.on('dialog', (dialog) => void dialog.accept(text));
}
