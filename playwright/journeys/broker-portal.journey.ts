import { expect, test } from '@playwright/test';
import {
  brokerRead, expectBrokerNav, expectFeed, expectPipelinePage, feedPage, pipeline, selectByFirstOption, statusSection,
  type FeedItem,
} from './broker-support';
import { declineCookies, h1, Journey, open, portalGet, runId, sourcing } from './portal-support';
import { login } from './support';

// The broker portal (Domus Sourcing) as the e2e broker: owner listings feed with its filters, the claim of a
// listing, the move through the pipeline statuses, the account, "my data", the admin area and the sign-out.
// Every expected value comes from the broker API the pages read, never from the page itself.

test.describe('Broker Portal Journey', () => {
  // A claim cannot be undone: a retry would spend one more owner listing of the shared dev feed.
  test.describe.configure({ retries: 0 });

  test('feed filters, claim of an owner listing and its move through the pipeline', async ({ page }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'broker-feed');
    await login(page, 'broker');
    const flags = await brokerRead<Record<string, boolean>>(page, 'flags');

    await j.step('owner listings feed', async () => {
      await open(page, `${sourcing}/listings`);
      await declineCookies(page);
      await expect(h1(page)).toHaveText('Imóveis');
      await expectBrokerNav(page, flags.scraped_search === true, false);
      await expectFeed(page, await feedPage(page));
    });

    await j.step('feed filtered to rent', async () => {
      await selectByFirstOption(page, 'Venda ou aluguel').selectOption({ label: 'Alugar' });
      await expectFeed(page, await feedPage(page, 'transaction_type=rent'));
    });

    await j.step('feed filtered to rent and apartments', async () => {
      await selectByFirstOption(page, 'Todos os tipos').selectOption({ label: 'Apartamento' });
      await expectFeed(page, await feedPage(page, 'transaction_type=rent&property_type=apartment'));
    });

    await j.step('feed empty state for a one real maximum price', async () => {
      await page.getByPlaceholder('Preço máximo (R$)').fill('1');
      const answer = await feedPage(page, 'transaction_type=rent&property_type=apartment&price_max=100');
      expect(answer.items, 'no listing costs at most R$ 1').toHaveLength(0);
      await expectFeed(page, answer);
    });

    // Claims are permanent: every run claims one more owner listing that is still open to the e2e broker.
    let target: FeedItem | undefined;
    await j.step('owner listing detail before the claim', async () => {
      await open(page, `${sourcing}/listings`);
      const answer = await feedPage(page);
      await expectFeed(page, answer);
      target = answer.items.find((item) => !item.claimed_by_me && (item.claims_left ?? 0) > 0);
      if (!target) {
        throw new Error('No owner listing left to claim in the dev feed: approve a new owner listing in /sourcing/pt-BR/admin/review');
      }
      await page.locator(`a[href$="/listings/${target.id}"]`).click();
      await expect(page).toHaveURL(new RegExp(`/listings/${target.id}$`));
      await expect(h1(page)).toHaveText(target.title);
      await expect(page.getByRole('button', { name: `Quero captar (${target.claims_left})` })).toBeVisible();
      await expect(page.getByText('Contato do proprietário')).toHaveCount(0);
    });

    await j.step('owner listing claimed with the owner contact', async () => {
      await page.getByRole('button', { name: /^Quero captar/ }).click();
      await expect(page.getByText('Contato do proprietário', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: /^Quero captar/ })).toHaveCount(0);
      await expect(page.getByText('Andamento', { exact: true })).toBeVisible();
      const detail = await brokerRead<{ claimed_by_me: boolean; owner: { name: string } | null }>(page, `listings/${target!.id}`);
      expect(detail.claimed_by_me, 'the API records the claim').toBe(true);
      expect(detail.owner, 'the claim opens the owner contact').not.toBeNull();
      await expect(page.getByText(detail.owner!.name, { exact: true })).toBeVisible();
    });

    await j.step('pipeline with the claimed listing as new', async () => {
      await page.getByRole('navigation', { name: 'Imóveis' }).getByRole('link', { name: 'Minhas captações' }).click();
      await expect(h1(page)).toHaveText('Minhas captações');
      const items = await pipeline(page);
      expect(items.find((item) => item.listing_id === target!.id)?.status, 'a fresh claim starts as new').toBe('new');
      await expectPipelinePage(page, items);
    });

    await j.step('claimed listing moved to contacted with a note', async () => {
      await statusSection(page, 'new').locator(`a[href$="/listings/${target!.id}"]`).click();
      await expect(h1(page)).toHaveText(target!.title);
      const status = page.locator('select', { has: page.locator('option', { hasText: 'Sem resposta' }) });
      await status.selectOption({ label: 'Contatado' });
      await page.getByPlaceholder('Anotação (opcional)').fill(`[E2E] ${runId}`);
      await page.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Salvo.');
      await page.reload();
      await expect(status).toHaveValue('contacted');
      await expect(page.getByPlaceholder('Anotação (opcional)')).toHaveValue(`[E2E] ${runId}`);
    });

    await j.step('pipeline with the listing under contacted', async () => {
      await page.getByRole('navigation', { name: 'Imóveis' }).getByRole('link', { name: 'Minhas captações' }).click();
      await expect(h1(page)).toHaveText('Minhas captações');
      const items = await pipeline(page);
      expect(items.find((item) => item.listing_id === target!.id)?.status).toBe('contacted');
      await expectPipelinePage(page, items);
    });
  });

  test('account regions, my data, admin access and sign-out', async ({ page }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'broker-account');
    await login(page, 'broker');
    const me = await brokerRead<{ name: string; email: string; region_ids: number[] }>(page, 'me');
    const regions = await brokerRead<Array<{ id: number; name: string }>>(page, 'regions');
    const original = [...me.region_ids].sort();
    const first = regions[0];

    await j.step('account with the followed regions', async () => {
      await open(page, `${sourcing}/account`);
      await declineCookies(page);
      await expect(h1(page)).toHaveText(me.name);
      await expect(page.getByRole('checkbox')).toHaveCount(regions.length);
      for (const region of regions) {
        await expect(page.getByRole('checkbox', { name: region.name, exact: true })).toBeChecked({ checked: original.includes(region.id) });
      }
    });

    await j.step('account region toggled and saved', async () => {
      await page.getByRole('checkbox', { name: first.name, exact: true }).click();
      await page.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Salvo.');
      const toggled = original.includes(first.id) ? original.filter((id) => id !== first.id) : [...original, first.id].sort();
      expect([...(await brokerRead<{ region_ids: number[] }>(page, 'me')).region_ids].sort()).toEqual(toggled);
    });

    await j.step('account regions restored', async () => {
      await page.reload();
      // Wait for the saved regions to load before the click, or it toggles the empty list.
      const box = page.getByRole('checkbox', { name: first.name, exact: true });
      await expect(box).toBeChecked({ checked: !original.includes(first.id) });
      await box.click();
      await page.getByRole('button', { name: 'Salvar', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Salvo.');
      expect([...(await brokerRead<{ region_ids: number[] }>(page, 'me')).region_ids].sort()).toEqual(original);
    });

    await j.step('my data with the export download', async () => {
      await page.getByRole('navigation', { name: 'Imóveis' }).getByRole('link', { name: 'Meus dados' }).click();
      await expect(h1(page)).toHaveText('Meus dados');
      const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Baixar meus dados' }).click()]);
      const stream = await download.createReadStream();
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk as Buffer);
      expect(Buffer.concat(chunks).toString('utf8'), 'the export carries the broker e-mail').toContain(me.email);
    });

    await j.step('account deletion refused for a wrong e-mail', async () => {
      await page.locator('input[type="email"]').fill(`not-the-broker-${runId}@e2e.domustech.test`);
      await page.getByRole('button', { name: 'Excluir minha conta' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'O e-mail não confere ou algo deu errado.' })).toBeVisible();
      expect((await portalGet(page, 'me')).status, 'the account still exists').toBe(200);
    });

    await j.step('admin area sends a non-admin broker back to the feed', async () => {
      expect((await portalGet(page, 'admin/overview')).status, 'the e2e broker is not a portal admin').toBe(403);
      for (const path of ['/admin/funnel', '/admin/review', '/admin/scraped', '/admin/brokers', '/admin/health', '/admin/privacy', '/admin']) {
        await open(page, `${sourcing}${path}`);
        await expect(page, `${path} leaves the admin area`).toHaveURL(`${sourcing}/listings`);
        await expect(h1(page)).toHaveText('Imóveis');
      }
      await expect(page.getByRole('navigation', { name: 'Imóveis' }).getByRole('link', { name: 'Admin' })).toHaveCount(0);
    });

    await j.step('account menu', async () => {
      await page.getByRole('button', { name: 'Abrir menu da conta' }).click();
      const menu = page.getByRole('menu', { name: 'Abrir menu da conta' });
      await expect(menu.getByRole('menuitem')).toHaveText(['Minha conta', 'Sair']);
      await expect(page.getByText(me.email, { exact: true })).toBeVisible();
    });

    await j.step('signed out to the sign-in page', async () => {
      await page.getByRole('menuitem', { name: 'Sair' }).click();
      await expect(page).toHaveURL(`${sourcing}/sign-in`);
      await expect(h1(page)).toHaveText('Entrar');
      expect((await portalGet(page, 'me')).status, 'the session is over').toBe(401);
      await open(page, `${sourcing}/pipeline`);
      await expect(page).toHaveURL(`${sourcing}/sign-in`);
    });
  });
});
