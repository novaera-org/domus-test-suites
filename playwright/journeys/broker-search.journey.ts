import { expect, test, type Page } from '@playwright/test';
import { brokerRead, expectBrokerNav, expectPipelinePage, nextStatus, pipeline, STATUS_LABELS } from './broker-support';
import { declineCookies, h1, Journey, open, runId, sourcing } from './portal-support';
import { login } from './support';

// The portal search ("Busca em portais") of the listings collected from the portals, gated by the tenant flag
// scraped_search: its filters, a result detail and the move of that result through the broker's pipeline.
// The advertiser phone ("Ver telefone") is never revealed: it is a real third party's contact.

interface Scraped {
  id: string;
  title: string;
  source_url: string;
}

/** The results the page must show for its current URL query (the URL and the API share the filter names). */
async function expectResults(page: Page): Promise<Scraped[]> {
  const query = new URL(page.url()).searchParams.toString();
  const answer = await brokerRead<{ items: Scraped[]; next_cursor: string | null }>(page, `scraped-listings?${query}`);
  const cards = page.locator('a[href*="/search/"]');
  await expect(page.getByText('Carregando anúncios...')).toHaveCount(0, { timeout: 30_000 });
  await expect(cards).toHaveCount(answer.items.length);
  await expect(page.getByText('Nenhum anúncio encontrado com estes filtros.')).toHaveCount(answer.items.length ? 0 : 1);
  await expect(page.getByRole('button', { name: 'Carregar mais' })).toHaveCount(answer.next_cursor ? 1 : 0);
  return answer.items;
}

test.describe('Broker Portal Search Journey', () => {
  test('portal search filters, result detail and pipeline move', async ({ page }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'broker-search');
    await login(page, 'broker');
    const flags = await brokerRead<Record<string, boolean>>(page, 'flags');

    if (flags.scraped_search !== true) {
      // Flag off: the search is not offered and its route does not exist.
      await j.step('portal search off for the tenant', async () => {
        await open(page, `${sourcing}/listings`);
        await expectBrokerNav(page, false, false);
        const response = await page.goto(`${sourcing}/search`);
        expect(response?.status(), '/search with scraped_search off').toBe(404);
      });
      return;
    }

    const regions = await brokerRead<Array<{ id: number; slug: string }>>(page, 'regions');
    const focus = regions.find((region) => region.slug === 'sp-vila-prudente');
    let results: Scraped[] = [];

    await j.step('portal search opens on the default focus', async () => {
      await page.goto(`${sourcing}/listings`);
      await declineCookies(page);
      await page.getByRole('navigation', { name: 'Imóveis' }).getByRole('link', { name: 'Busca em portais' }).click();
      await expect(h1(page)).toHaveText('Busca em portais');
      await expectBrokerNav(page, true, false);
      // An empty query opens on the default region of the portal search and only listings with photos.
      expect(focus, 'the tenant serves the default search region').toBeDefined();
      await expect(page).toHaveURL(/[?&]has_photos=true/);
      await expect(page.getByLabel('Região', { exact: true })).toHaveValue(String(focus!.id));
      await expect(page.getByLabel('Só anúncios com fotos', { exact: true })).toHaveValue('true');
      results = await expectResults(page);
    });

    await j.step('portal search filtered to rent', async () => {
      await page.getByLabel('Venda ou aluguel', { exact: true }).selectOption('rent');
      await expect(page).toHaveURL(/[?&]transaction_type=rent/);
      await expectResults(page);
    });

    await j.step('portal search with at least two bedrooms', async () => {
      await page.getByRole('button', { name: 'Mais filtros' }).click();
      const sheet = page.getByRole('region', { name: 'Mais filtros' });
      await sheet.getByLabel('Quartos (mínimo)', { exact: true }).fill('2');
      await sheet.getByRole('button', { name: 'Aplicar filtros' }).click();
      await expect(page).toHaveURL(/[?&]bedrooms_min=2/);
      await expect(page).toHaveURL(/[?&]transaction_type=rent/);
      await expectResults(page);
    });

    await j.step('portal search empty state for an unknown word', async () => {
      await page.getByLabel('Palavra no anúncio', { exact: true }).fill(`zzsemresultado${runId.replace(/\W/g, '')}`);
      await page.getByRole('button', { name: 'Buscar imóveis' }).click();
      await expect(page).toHaveURL(/[?&]q=zzsemresultado/);
      expect(await expectResults(page), 'no portal listing carries the word').toHaveLength(0);
    });

    await j.step('portal search filters cleared', async () => {
      await page.getByRole('button', { name: 'Mais filtros' }).click();
      await page.getByRole('region', { name: 'Mais filtros' }).getByRole('button', { name: 'Limpar filtros' }).click();
      await expect(page).toHaveURL(/[?&]has_photos=true/);
      await expect(page).not.toHaveURL(/[?&](q|bedrooms_min|transaction_type)=/);
      results = await expectResults(page);
      expect(results.length, 'the default search returns portal listings in dev').toBeGreaterThan(0);
    });

    const chosen = results[0];
    let target: keyof typeof STATUS_LABELS = 'contacted';
    await j.step('portal listing detail', async () => {
      await page.locator(`a[href$="/search/${chosen.id}"]`).first().click();
      await expect(page).toHaveURL(new RegExp(`/search/${chosen.id}$`));
      const detail = await brokerRead<{ listing: Scraped }>(page, `scraped-listings/${chosen.id}`);
      await expect(h1(page)).toHaveText(detail.listing.title);
      const origin = page.getByRole('region', { name: 'Origem do anúncio' });
      await expect(origin.getByRole('link', { name: 'Abrir anúncio original' })).toHaveAttribute('href', detail.listing.source_url);
      const current = (await pipeline(page)).find((item) => item.listing_id === chosen.id)?.status ?? null;
      const label = current ? STATUS_LABELS[current] : 'ainda não está nas suas captações';
      await expect(page.getByText(/^Situação atual:/)).toHaveText(`Situação atual: ${label}`);
      target = nextStatus(current);
    });

    await j.step('portal listing moved in the pipeline', async () => {
      await page.getByLabel('Andamento', { exact: true }).selectOption({ label: STATUS_LABELS[target] });
      await page.getByLabel('Anotação (opcional)', { exact: true }).fill(`[E2E] ${runId}`);
      await page.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(page.getByText(/^Situação atual:/)).toHaveText(`Situação atual: ${STATUS_LABELS[target]}`);
      expect((await pipeline(page)).find((item) => item.listing_id === chosen.id)?.status).toBe(target);
      await page.reload();
      await expect(page.getByText(/^Situação atual:/)).toHaveText(`Situação atual: ${STATUS_LABELS[target]}`);
      await expect(page.getByLabel('Anotação (opcional)', { exact: true })).toHaveValue(`[E2E] ${runId}`);
      await expect(page.getByRole('listitem').filter({ hasText: `Situação alterada · ${STATUS_LABELS[target]}` }).first()).toBeVisible();
    });

    await j.step('pipeline with the portal listing', async () => {
      await page.getByRole('navigation', { name: 'Imóveis' }).getByRole('link', { name: 'Minhas captações' }).click();
      await expect(h1(page)).toHaveText('Minhas captações');
      await expectPipelinePage(page, await pipeline(page));
    });
  });
});
