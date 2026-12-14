import { expect, test, type Page } from '@playwright/test';
import { clearFilters, expectCards, filter, readCards, settledCards, tenantSettings, type Card } from './catalog-support';
import { base, h1, Journey, open, plain, site, tenantCity } from './portal-support';

// The public catalog: the home search, every filter of /properties and its empty state, and a property detail.
// The tenant data (city, neighborhoods, listings) differs per tenant: every expected value is read from the
// unfiltered catalog first, then each filter must show exactly the cards of that catalog that match it.

const definition = (page: Page, term: string) => page.locator('dt', { hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]');
const reais = (text: string) => Number(plain(text).replace(/[^\d,]/g, '').replace(',', '.'));

test.describe('Site Catalog Journey', () => {
  test('home search, catalog filters, empty state and property detail', async ({ page, request }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'site-catalog');
    const { name } = await tenantSettings(request);
    const city = await tenantCity(page);
    let all: Card[] = [];

    await j.step('home search for rent', async () => {
      await open(page, site);
      await expect(h1(page)).toHaveText(`Compre, alugue ou anuncie seu imóvel em ${city} com a inteligência de dados da ${name}.`);
      const search = page.getByRole('form', { name: 'Busca de imóveis publicados' });
      await expect(search.getByRole('radio', { name: 'Alugar' })).toBeChecked();
    });

    await j.step('catalog of rentals from the home search', async () => {
      await page.getByRole('button', { name: `Explorar imóveis para alugar em ${city}` }).click();
      await expect(page).toHaveURL(/\/pt-BR\/properties\?.*transaction_type=rent/);
      await expect(h1(page)).toHaveText(`Imóveis disponíveis em ${city}`);
      const cards = await readCards(page);
      expect(cards.length, 'the dev catalog has rentals').toBeGreaterThan(0);
      expect(cards.filter((card) => !card.rent), 'every card is for rent').toEqual([]);
    });

    await j.step('whole catalog', async () => {
      await open(page, `${site}/properties`);
      all = await readCards(page);
      expect(all.length, 'the dev catalog has listings').toBeGreaterThan(0);
      await expectCards(page, all);
    });

    await j.step('catalog filtered to sale', async () => {
      await filter(page, 'Venda ou aluguel').selectOption({ label: 'Comprar' });
      await expect(page).toHaveURL(/[?&]transaction_type=sale/);
      await expectCards(page, all.filter((card) => card.sale));
    });

    await j.step('catalog filtered to rent', async () => {
      await filter(page, 'Venda ou aluguel').selectOption({ label: 'Locação' });
      await expect(page).toHaveURL(/[?&]transaction_type=rent/);
      await expectCards(page, all.filter((card) => card.rent));
    });

    // The type is not printed on the card: each listing must appear under exactly one type filter.
    const byType = new Map<string, string[]>();
    const types = { Apartamento: 'apartment', Casa: 'house', 'Imóvel Comercial': 'commercial', Terreno: 'land' };
    for (const [label, value] of Object.entries(types)) {
      await j.step(`catalog filtered to ${label}`, async () => {
        await clearFilters(page);
        await filter(page, 'Tipo de imóvel').selectOption({ label });
        await expect(page).toHaveURL(new RegExp(`[?&]property_type=${value}`));
        const cards = await settledCards(page);
        expect(cards.filter((card) => !all.some((known) => known.href === card.href)), 'only catalog listings').toEqual([]);
        byType.set(label, cards.map((card) => card.href));
      });
    }
    const typed = [...byType.values()].flat();
    expect(new Set(typed).size, 'no listing under two types').toBe(typed.length);
    expect(typed.sort(), 'every listing under one type').toEqual(all.map((card) => card.href).sort());

    const located = all.find((card) => card.neighborhood !== null);
    await j.step('catalog filtered by neighborhood', async () => {
      expect(located, 'a catalog card links its neighborhood').toBeDefined();
      await clearFilters(page);
      await filter(page, 'Bairro').selectOption({ label: located!.neighborhood! });
      await expect(page).toHaveURL(/[?&]neighborhood=/);
      await expectCards(page, all.filter((card) => card.neighborhood === located!.neighborhood));
    });

    await j.step('catalog filtered by sale price band', async () => {
      await clearFilters(page);
      await filter(page, 'Faixa de valor').selectOption({ label: 'Venda: R$ 350.000 a R$ 600.000' });
      await expect(page).toHaveURL(/transaction_type=sale/);
      await expect(page).toHaveURL(/min_price_cents=35000001/);
      await expect(page).toHaveURL(/max_price_cents=60000000/);
      await expectCards(page, all.filter((card) => card.salePrice !== null && card.salePrice > 350_000 && card.salePrice <= 600_000));
    });

    await j.step('catalog filtered by two bedrooms or more', async () => {
      await clearFilters(page);
      await filter(page, 'Mínimo de quartos').selectOption({ label: '2+ quartos' });
      await expect(page).toHaveURL(/[?&]min_bedrooms=2/);
      await expectCards(page, all.filter((card) => (card.bedrooms ?? 0) >= 2));
    });

    await j.step('catalog filtered by one parking spot or more', async () => {
      await clearFilters(page);
      await filter(page, 'Vagas de garagem').selectOption({ label: '1+ vaga' });
      await expect(page).toHaveURL(/[?&]min_parking=1/);
      await expectCards(page, all.filter((card) => (card.parking ?? 0) >= 1));
    });

    await j.step('catalog empty state', async () => {
      // No listing in any tenant is priced above R$ 900 million.
      await open(page, `${site}/properties?transaction_type=sale&min_price=900000000`);
      await expectCards(page, []);
      await expect(page.locator('main').getByRole('link', { name: 'Limpar filtros' }).last()).toHaveAttribute('href', '/pt-BR/properties');
    });

    const rental = all.find((card) => card.rentPrice !== null);
    await j.step('property detail', async () => {
      expect(rental, 'the catalog has a rental').toBeDefined();
      await open(page, `${site}/properties`);
      await page.locator('main article.vt-card .vt-title a', { hasText: rental!.title }).first().click();
      await expect(page).toHaveURL(`${base}${rental!.href}`);
      await expect(h1(page)).toHaveText(rental!.title);
      const values = page.getByRole('table', { name: 'Composição de valores' });
      const rent = values.getByRole('row').filter({ has: page.getByRole('rowheader', { name: 'Aluguel', exact: true }) });
      expect(reais(await rent.getByRole('cell').first().innerText()), 'detail rent equals the card rent').toBe(rental!.rentPrice);
      // The detail lists a fact only when the listing states it, like the card's facts line.
      for (const [term, value] of [['Quartos', rental!.bedrooms], ['Banheiros', rental!.bathrooms], ['Vagas de garagem', rental!.parking]] as const) {
        if (value === null) await expect(page.locator('dt', { hasText: new RegExp(`^${term}$`) })).toHaveCount(0);
        else await expect(definition(page, term)).toHaveText(String(value));
      }
      await expect(page.getByRole('region', { name: 'Fotos do imóvel' }).getByRole('img').first()).toHaveAttribute('alt', /\S/);
    });

    await j.step('property detail second photo', async () => {
      const counter = page.getByRole('status').filter({ hasText: /^Foto \d+ de \d+$/ });
      const total = Number(/de (\d+)$/.exec(await counter.innerText())![1]);
      await expect(counter).toHaveText(`Foto 1 de ${total}`);
      if (total === 1) {
        await expect(page.getByRole('button', { name: 'Próxima foto' })).toHaveCount(0);
        return;
      }
      await page.getByRole('button', { name: 'Próxima foto' }).click();
      await expect(counter).toHaveText(`Foto 2 de ${total}`);
    });

    await j.step('back to the catalog', async () => {
      await page.getByRole('link', { name: 'Voltar aos imóveis' }).click();
      await expect(page).toHaveURL(`${base}/pt-BR/properties`);
      await expectCards(page, all);
    });
  });
});
