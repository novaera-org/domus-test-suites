import { expect, type Locator, type Page } from '@playwright/test';
import { portalGet } from './portal-support';

/** Pipeline statuses and their pt-BR labels (web/messages broker.status.*), in the order of the pipeline page. */
export const STATUS_LABELS = {
  new: 'Novo',
  contacted: 'Contatado',
  no_answer: 'Sem resposta',
  captured: 'Captado',
  discarded: 'Descartado',
} as const;
export type PipelineStatus = keyof typeof STATUS_LABELS;

export interface FeedItem {
  id: string;
  title: string;
  property_type: string;
  sale_price_cents: number | null;
  rent_price_cents: number | null;
  claims_left: number | null;
  claimed_by_me: boolean;
}

export interface PipelineItem {
  kind: 'listing' | 'scraped';
  listing_id: string;
  status: PipelineStatus;
  title: string;
}

/** Reads one broker API answer and requires 200. */
export async function brokerRead<T>(page: Page, path: string): Promise<T> {
  const { status, body } = await portalGet<T>(page, path);
  expect(status, `GET /api/v1/${path}`).toBe(200);
  return body;
}

/** The first feed page for a query, as the feed page loads it. */
export async function feedPage(page: Page, query = ''): Promise<{ items: FeedItem[]; next_cursor: string }> {
  return brokerRead(page, `listings?${query}`);
}

/** The feed shows exactly the API answer: one card per listing with its title, or the empty state. */
export async function expectFeed(page: Page, answer: { items: FeedItem[]; next_cursor: string }): Promise<void> {
  const cards = page.locator('a[href*="/listings/"]');
  if (answer.items.length === 0) {
    await expect(page.getByText('Nenhum imóvel encontrado com estes filtros.')).toBeVisible();
  } else {
    await expect(page.getByText('Nenhum imóvel encontrado com estes filtros.')).toHaveCount(0);
  }
  await expect(cards).toHaveCount(answer.items.length);
  for (const item of answer.items) await expect(page.locator(`a[href$="/listings/${item.id}"]`)).toContainText(item.title);
  await expect(page.getByRole('button', { name: 'Carregar mais' })).toHaveCount(answer.next_cursor ? 1 : 0);
}

export async function pipeline(page: Page): Promise<PipelineItem[]> {
  return (await brokerRead<{ items: PipelineItem[] }>(page, 'pipeline')).items;
}

/** The broker navigation: the portal search shows only with the scraped_search flag, Admin only with admin access. */
export async function expectBrokerNav(page: Page, search: boolean, admin: boolean): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Imóveis' });
  const labels = ['Imóveis', ...(search ? ['Busca em portais'] : []), 'Minhas captações', 'Conta', 'Meus dados', ...(admin ? ['Admin'] : [])];
  await expect(nav.getByRole('link')).toHaveText(labels);
}

/** The pipeline page section of one status: its heading carries the count. */
export function statusSection(page: Page, status: PipelineStatus): Locator {
  const heading = page.getByRole('heading', { level: 2, name: new RegExp(`^${STATUS_LABELS[status]}\\s*\\(\\d+\\)$`) });
  return page.locator('section').filter({ has: heading });
}

/** Checks every status section of the pipeline page against GET /pipeline: counts, titles and kind badges. */
export async function expectPipelinePage(page: Page, items: PipelineItem[]): Promise<void> {
  for (const status of Object.keys(STATUS_LABELS) as PipelineStatus[]) {
    const mine = items.filter((item) => item.status === status);
    const section = statusSection(page, status);
    await expect(section.getByRole('heading', { level: 2 })).toHaveText(new RegExp(`^${STATUS_LABELS[status]}\\s*\\(${mine.length}\\)$`));
    await expect(section.getByRole('link')).toHaveCount(mine.length);
    for (const item of mine) {
      const prefix = item.kind === 'scraped' ? 'search' : 'listings';
      const row = section.getByRole('listitem').filter({ has: page.locator(`a[href$="/${prefix}/${item.listing_id}"]`) });
      await expect(row.getByRole('link')).toHaveText(item.title);
      await expect(row).toContainText(item.kind === 'scraped' ? 'portal' : 'proprietário');
    }
  }
}

/** The select whose first option is `firstOption` (the feed filters carry no label). */
export function selectByFirstOption(page: Page, firstOption: string): Locator {
  return page.locator('select', { has: page.locator('option[value=""]', { hasText: firstOption }) });
}

/** A pipeline status other than the current one, so every run really moves the listing. */
export function nextStatus(current: PipelineStatus | null): PipelineStatus {
  return current === 'contacted' ? 'no_answer' : 'contacted';
}
