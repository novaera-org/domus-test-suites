import { expect, test, type Locator, type Page } from '@playwright/test';
import { base, shot } from './support';

export { base };

/** Broker portal (Domus Sourcing) web root on the dev gateway. */
export const sourcing = `${base}/sourcing/pt-BR`;
/** Public site root on the dev gateway. */
export const site = `${base}/pt-BR`;
/** Unique per run: every record the journeys create carries it. */
export const runId = `${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}-${Math.random().toString(36).slice(2, 6)}`;

/** Numbered steps of one journey: each runs its actions and assertions, then takes a full-page screenshot. */
export class Journey {
  private index = 0;

  constructor(private readonly page: Page, private readonly name: string) {}

  async step(label: string, body: () => Promise<void>): Promise<void> {
    await test.step(label, async () => {
      await body();
      await expect(this.page.getByText(/^Carregando/)).toHaveCount(0, { timeout: 30_000 });
      this.index += 1;
      await shot(this.page, this.name, this.index, label);
    });
  }
}

/** Opens a URL and requires an answer below 400. */
export async function open(page: Page, url: string): Promise<void> {
  // "load" waits for the page scripts: a field typed in before hydration would be reset by it.
  const response = await page.goto(url, { waitUntil: 'load' });
  expect(response?.status(), `HTTP status of ${url}`).toBeLessThan(400);
}

/** The only h1 of the page. */
export function h1(page: Page): Locator {
  return page.getByRole('heading', { level: 1 });
}

/** Text without the no-break spaces Intl puts in pt-BR money. */
export function plain(text: string): string {
  return text.replace(/ /g, ' ');
}

/** Whole reais as the site shows them ("R$ 15.000"). */
export function brlWhole(reais: number): string {
  return plain(Math.round(reais).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
}

/** The broker portal shows a cookie banner while the cookie policy is published: decline it like a visitor would. */
export async function declineCookies(page: Page): Promise<void> {
  const banner = page.getByRole('dialog', { name: 'Cookies' });
  await expect(banner).toBeVisible();
  // A click before the page hydrates does nothing: repeat it until the banner answers.
  await expect(async () => {
    await banner.getByRole('button', { name: 'Recusar' }).click({ timeout: 2_000 });
    await expect(banner).toBeHidden({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

/** GET through the broker portal BFF with the browser session, as the pages do. */
export async function portalGet<T>(page: Page, path: string): Promise<{ status: number; body: T }> {
  const response = await page.request.get(`${base}/sourcing/api/v1/${path}`);
  const text = await response.text();
  return { status: response.status(), body: (response.ok() && text ? JSON.parse(text) : text) as T };
}

/** The tenant city as the catalog names it in its h1 ("Imóveis disponíveis em <city>"). */
export async function tenantCity(page: Page): Promise<string> {
  await open(page, `${site}/properties`);
  const title = (await h1(page).innerText()).trim();
  const match = /^Imóveis disponíveis em (.+)$/.exec(title);
  expect(match, `catalog h1 "${title}" names the city`).not.toBeNull();
  return match![1];
}
