import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { base } from './portal-support';

/** One catalog card as a visitor reads it. */
export interface Card {
  title: string;
  href: string;
  sale: boolean;
  rent: boolean;
  /** Whole reais of the sale offer ("Venda: R$ 780.000"), null without a sale offer. */
  salePrice: number | null;
  /** Whole reais of the rent ("Aluguel R$ 2.400" or "Aluguel: R$ 2.400/mês"), null without a rent offer. */
  rentPrice: number | null;
  area: number | null;
  /** Null when the card does not state it. */
  bedrooms: number | null;
  bathrooms: number | null;
  parking: number | null;
  neighborhood: string | null;
}

/** Reads every card of the catalog grid, with the badges, the facts line and the price strips. */
export async function readCards(page: Page): Promise<Card[]> {
  return page.locator('main article.vt-card').evaluateAll((articles) => {
    const reais = (text: string | undefined) => (text ? Number(text.replace(/\./g, '')) : null);
    const count = (facts: string, unit: RegExp) => (unit.test(facts) ? Number(unit.exec(facts)![1]) : null);
    return articles.map((article) => {
      const title = article.querySelector('.vt-title a') as HTMLAnchorElement;
      const facts = article.querySelector('.vt-facts')?.textContent ?? '';
      const strips = [...article.querySelectorAll('.vt-price-strip')].map((strip) => (strip as HTMLElement).innerText.replace(/ /g, ' '));
      const sale = strips.map((s) => /Venda: R\$ ([\d.]+)/.exec(s)?.[1]).find(Boolean);
      const rent = strips.map((s) => /Aluguel:? R\$ ([\d.]+)/.exec(s)?.[1]).find(Boolean);
      const link = article.querySelector('.vt-bairro-link')?.textContent ?? '';
      return {
        title: title.textContent!.trim(),
        href: new URL(title.href).pathname,
        sale: Boolean(article.querySelector('.vt-badge-gold')),
        rent: Boolean(article.querySelector('.vt-badge-navy')),
        salePrice: reais(sale),
        rentPrice: reais(rent),
        area: /([\d.,]+) m²/.test(facts) ? Number(/([\d.,]+) m²/.exec(facts)![1].replace(/\./g, '').replace(',', '.')) : null,
        bedrooms: count(facts, /(\d+) quartos?/),
        bathrooms: count(facts, /(\d+) banheiros?/),
        parking: count(facts, /(\d+) vaga/),
        neighborhood: /Inteligência de Bairro · (.+?)\s*→?$/.exec(link.trim())?.[1] ?? null,
      };
    });
  });
}

/** The grid shows exactly `expected` (by title, any order) and the result count says so. */
export async function expectCards(page: Page, expected: Card[]): Promise<void> {
  const titles = expected.map((card) => card.title).sort();
  await expect.poll(async () => (await readCards(page)).map((card) => card.title).sort()).toEqual(titles);
  if (expected.length === 0) {
    await expect(page.getByRole('heading', { name: 'Nenhum imóvel encontrado' })).toBeVisible();
  } else {
    const noun = expected.length === 1 ? 'imóvel encontrado' : 'imóveis encontrados';
    await expect(page.getByText(new RegExp(`^${expected.length} ${noun}$`))).toBeVisible();
  }
}

/** The cards once the grid matches its own result count (the filters navigate on change). */
export async function settledCards(page: Page): Promise<Card[]> {
  const count = page.getByText(/^\d+ imóve(l|is) encontrados?$/);
  const empty = page.getByRole('heading', { name: 'Nenhum imóvel encontrado' });
  await expect.poll(async () => {
    const cards = (await readCards(page)).length;
    if ((await empty.count()) === 1) return cards === 0;
    return (await count.count()) === 1 && Number((await count.innerText()).split(' ')[0]) === cards;
  }).toBe(true);
  return readCards(page);
}

/** The catalog filter form ("Filtrar imóveis") and one of its selects. */
export function filter(page: Page, label: string) {
  return page.getByRole('form', { name: 'Filtrar imóveis' }).getByRole('combobox', { name: label, exact: true });
}

/** Back to the unfiltered catalog through the visitor's "Limpar filtros" link. */
export async function clearFilters(page: Page): Promise<void> {
  await page.getByRole('form', { name: 'Filtrar imóveis' }).getByRole('link', { name: 'Limpar filtros' }).click();
  await expect(page).toHaveURL(`${base}/pt-BR/properties`);
}

/** The tenant's public settings: its name and feature keys (what the site reads for the dev host). */
export async function tenantSettings(request: APIRequestContext): Promise<{ name: string; features: Set<string> }> {
  const host = new URL(base).hostname;
  const response = await request.get(`https://domus-sourcing.vercel.app/v1/tenants/by-domain/${host}`);
  expect(response.status(), 'public tenant settings').toBe(200);
  const body = (await response.json()) as { name: string; features?: string[] };
  expect(Array.isArray(body.features), 'tenant settings carry the feature list').toBe(true);
  return { name: body.name, features: new Set(body.features) };
}
