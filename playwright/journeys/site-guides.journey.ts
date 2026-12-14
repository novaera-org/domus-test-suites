import { expect, test, type Locator, type Page } from '@playwright/test';
import { settledCards } from './catalog-support';
import { base, brlWhole, h1, Journey, open, plain, site, tenantCity } from './portal-support';
import { anniversaryBack, brlCents, financing, ipcaRentAdjustment, percentLabel } from './tools-support';

// Territorial intelligence (neighborhoods, a neighborhood report, the city guide map) and the visitor tools
// (financing simulator, rent adjustment, acquisition costs) with the renting and buying guides. The city and the
// neighborhoods come from the pages themselves; every tool result is computed here, not read off the page.

/** The value cell of a result table row. */
function cell(region: Locator, row: string | RegExp): Locator {
  return region.getByRole('row').filter({ has: region.page().getByRole('rowheader', { name: row }) }).getByRole('cell').first();
}

async function cellText(region: Locator, row: string | RegExp): Promise<string> {
  return plain(await cell(region, row).innerText());
}

/** Fills the financing simulator and checks the SAC and Price figures. */
async function expectFinancing(page: Page): Promise<void> {
  const form = page.getByRole('form', { name: 'Simulador de Financiamento Bancário (SAC vs. Price)', exact: true });
  const result = page.getByRole('region', { name: 'Estimativa simulada de Financiamento', exact: true });
  await form.getByLabel('Valor do imóvel (R$)', { exact: true }).fill('500.000,00');
  await form.getByLabel('Entrada + FGTS (R$)', { exact: true }).fill('100.000,00');
  await form.getByLabel('Taxa efetiva anual (% a.a.)', { exact: true }).fill('12');
  await form.getByLabel('Prazo (meses · máx. 420)', { exact: true }).fill('240');
  const want = financing(500_000, 100_000, 12, 240);
  await expect.poll(() => cellText(result, /^Valor financiado/)).toBe(brlWhole(want.principal));
  await expect(cell(result, /^Valor financiado/)).toBeVisible();
  await expect(result.getByRole('rowheader', { name: `Valor financiado (${want.sharePercent}%)` })).toBeVisible();
  expect(await cellText(result, '1ª Parcela (Tabela SAC · decrescente)')).toBe(`${brlWhole(want.sacFirst)} / mês`);
  expect(await cellText(result, 'Última Parcela (Tabela SAC)')).toBe(`${brlWhole(want.sacLast)} / mês`);
  expect(await cellText(result, 'Parcela Fixa (Tabela Price)')).toBe(`${brlWhole(want.price)} / mês`);
  expect(await cellText(result, 'Renda Familiar Recomendada (30% · SAC)')).toBe(`${brlWhole(want.income)} / mês`);
}

test.describe('Site Guides Journey', () => {
  test('neighborhoods, a neighborhood report and the city guide map', async ({ page }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'site-territory');
    const city = await tenantCity(page);
    let names: string[] = [];
    let slug = '';

    await j.step('neighborhoods directory', async () => {
      await open(page, `${site}/neighborhoods`);
      const links = page.getByRole('navigation', { name: 'Bairros mapeados' }).getByRole('link');
      names = (await links.allInnerTexts()).map((text) => text.replace(/\s*·\s*[\d.]+$/, '').trim());
      expect(names.length, 'the tenant has registered neighborhoods').toBeGreaterThan(0);
      await expect(h1(page)).toHaveText(`Inteligência de Bairros — ${names.length} clusters mapeados em ${city}.`);
      slug = new URL((await links.first().getAttribute('href'))!, base).pathname.split('/').pop()!;
    });

    const tabs = ['Visão Geral & Pilares', 'Análise de Dados & Mercado', 'Simulador por Perfil de Morador', 'Mapeamento de Infraestrutura'];
    for (const [index, tab] of tabs.entries()) {
      await j.step(`neighborhood report tab ${tab}`, async () => {
        if (index === 0) {
          await page.getByRole('navigation', { name: 'Bairros mapeados' }).getByRole('link').first().click();
          await expect(page).toHaveURL(`${site}/neighborhoods/${slug}`);
          await expect(page.getByRole('heading', { level: 2, name: `Por que morar no bairro ${names[0]}?` })).toBeVisible();
        }
        const control = page.getByRole('tab', { name: tab, exact: true });
        await control.click();
        await expect(control).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByRole('tab', { selected: true })).toHaveCount(1);
        await expect(page.getByRole('tabpanel')).toBeVisible();
      });
    }

    await j.step('rentals of the neighborhood in the catalog', async () => {
      await page.getByRole('link', { name: `Alugar em ${names[0]}`, exact: true }).click();
      await expect(page).toHaveURL(/\/pt-BR\/properties\?/);
      await expect(page).toHaveURL(/[?&]transaction_type=rent/);
      expect(new URL(page.url()).searchParams.get('neighborhood'), 'the catalog is filtered by the neighborhood').toBe(names[0]);
      const cards = await settledCards(page);
      expect(cards.filter((card) => !card.rent || card.neighborhood !== names[0]), 'only rentals of the neighborhood').toEqual([]);
    });

    const map = page.locator('iframe[src*="maps.google.com"]');
    await j.step('city guide', async () => {
      await open(page, `${site}/city`);
      await expect(h1(page)).toHaveText(`Descubra ${city}`);
      await expect(map).toHaveAttribute('src', /[?&]t=m(&|$)/);
      const explore = page.getByRole('heading', { level: 2, name: 'Explore os bairros mapeados' });
      await expect(explore).toBeVisible();
      await expect(page.getByText(`${names.length} bairros mapeados com inteligência de dados`)).toBeVisible();
    });

    await j.step('city map in satellite view', async () => {
      await page.getByRole('button', { name: 'Satélite', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Satélite', exact: true })).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByRole('button', { name: 'Mapa', exact: true })).toHaveAttribute('aria-pressed', 'false');
      await expect(map).toHaveAttribute('src', /[?&]t=k(&|$)/);
    });

    await j.step('city map zoomed in on another point', async () => {
      const zoom = Number(/[?&]z=(\d+)/.exec((await map.getAttribute('src'))!)![1]);
      await page.getByRole('button', { name: 'Aumentar zoom' }).click();
      await expect(map).toHaveAttribute('src', new RegExp(`[?&]z=${zoom + 1}(&|$)`));
      const chips = page.getByRole('group', { name: 'Centralizar mapa' }).getByRole('button');
      expect(await chips.count(), 'the city guide offers map points').toBeGreaterThan(1);
      const before = await map.getAttribute('src');
      await chips.nth(1).click();
      await expect(chips.nth(1)).toHaveAttribute('aria-pressed', 'true');
      await expect(chips.nth(0)).toHaveAttribute('aria-pressed', 'false');
      await expect(map).not.toHaveAttribute('src', before!);
    });
  });

  test('financing simulator, renting guide, rent adjustment and acquisition costs', async ({ page }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'site-tools');
    const city = await tenantCity(page);

    await j.step('financing simulator', async () => {
      await open(page, `${site}/tools/financing`);
      await expect(h1(page)).toHaveText('Simulador de Financiamento Bancário (SAC vs. Price)');
      await expectFinancing(page);
    });

    await j.step('renting guide', async () => {
      await open(page, `${site}/renting-guide`);
      await expect(h1(page)).toHaveText(new RegExp(`^Alugue seu imóvel em ${city} `));
      await expect(page.getByRole('heading', { level: 2, name: 'Alugue em 5 etapas claras e acompanhadas' })).toBeVisible();
      await expect(page.getByRole('heading', { level: 2, name: 'FAQ Rápido do Inquilino' })).toBeVisible();
    });

    await j.step('rent adjustment by IPCA', async () => {
      await page.getByRole('link', { name: 'Calcular reajuste do meu aluguel' }).click();
      await expect(page).toHaveURL(`${site}/tools/rent-adjustment`);
      await expect(h1(page)).toHaveText('Calculadora de reajuste de aluguel');
      const result = page.getByRole('region', { name: 'Resultado', exact: true });
      await expect(result).toHaveAttribute('data-ready', 'true');
      const anniversary = anniversaryBack(6);
      const expected = await ipcaRentAdjustment(base, anniversary, 200_000);
      await page.getByLabel('Valor atual do aluguel (R$)', { exact: true }).fill('2.000,00');
      await page.getByLabel('Índice de reajuste', { exact: true }).selectOption('ipca');
      await page.getByLabel('Mês de aniversário do contrato', { exact: true }).selectOption(anniversary);
      await expect.poll(async () => plain(await result.innerText())).toContain(brlCents(expected.newCents));
      await expect(result).toContainText(percentLabel(expected.percent));
      await expect(result.getByRole('link', { name: /Banco Central/ })).toHaveAttribute('href', /bcb\.gov\.br.*433/);
    });

    await j.step('buying guide acquisition costs', async () => {
      await open(page, `${site}/buying-guide`);
      await expect(h1(page)).toHaveText(new RegExp(`^Compre ou venda seu imóvel em ${city} `));
      const form = page.getByRole('form', { name: new RegExp(`^Simulador de Custos de Aquisição \\(${city}/[A-Z]{2}\\)$`) });
      const result = page.getByRole('region', { name: 'Estimativa simulada de Documentação', exact: true });
      await expect(result).toHaveAttribute('data-ready', 'true');
      await form.getByLabel('Valor do imóvel (R$)', { exact: true }).fill('500.000,00');
      const itbi = result.getByRole('rowheader', { name: new RegExp(`^ITBI ${city} \\(`) });
      const rate = Number(/\((\d+(?:,\d+)?)%/.exec(await itbi.innerText())![1].replace(',', '.'));
      await expect.poll(() => cellText(result, new RegExp(`^ITBI ${city} \\(`))).toBe(brlWhole((500_000 * rate) / 100));
      const registry = Number((await cellText(result, /^Registro em Cartório/)).replace(/\D/g, ''));
      expect(await cellText(result, 'Total Estimado de Documentação')).toBe(brlWhole((500_000 * rate) / 100 + registry));
    });

    await j.step('buying guide financing simulator', async () => {
      await page.getByRole('link', { name: 'Ir para simuladores' }).click();
      await expectFinancing(page);
    });
  });
});
