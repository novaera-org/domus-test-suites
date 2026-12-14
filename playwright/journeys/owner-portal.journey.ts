import { expect, test, type Page } from '@playwright/test';
import { base, h1, Journey, open, runId, site } from './portal-support';
import { login } from './support';

// "Anunciar meu imóvel": the owner's four-step listing flow on the public site. A visitor is asked to sign in
// by e-mail after step 1; the signed-in e2e owner goes through steps 1 to 4 and gets a DTU protocol, checked
// against the customer API. Photos are not uploaded: Vercel Blob answers CI runner addresses with a bot challenge
// (founder decision 2026-11-27), so the photo step is passed empty.

const tenant = process.env.E2E_TENANT || 'domus';

/** The customer portal's own GET, sent with the browser's customer cookie. */
async function customerGet<T>(page: Page, path: string): Promise<{ status: number; body: T }> {
  const response = await page.request.get(`${base}/api/customer/${path}?locale=pt-BR`);
  const text = await response.text();
  return { status: response.status(), body: (text ? JSON.parse(text) : null) as T };
}

/** The region name the sourcing API serves for an id: the source of the title it derives for the listing. */
async function regionName(page: Page, id: number): Promise<string> {
  const response = await page.request.get('https://domus-sourcing.vercel.app/v1/regions', { headers: { 'X-Tenant-Slug': tenant } });
  expect(response.status(), 'GET /v1/regions').toBe(200);
  const match = ((await response.json()) as Array<{ id: number; name: string }>).find((region) => region.id === id);
  expect(match, `region ${id} served by the tenant`).toBeDefined();
  return match!.name;
}

/** Fills step 1 with fictitious data; returns the region id picked. A unique mobile per run (3 sends per phone a day). */
async function fillStep1(page: Page): Promise<number> {
  const card = page.locator('form.owner-float-card');
  await expect(card.getByText('Etapa 1 de 4 · Dados básicos')).toBeVisible();
  const region = card.getByLabel('Cidade do imóvel');
  const regionId = Number(await region.locator('option').first().getAttribute('value'));
  expect(Number.isInteger(regionId), 'the first city option is a tenant region').toBe(true);
  await region.selectOption({ index: 0 });
  await card.getByLabel(/^Bairro em /).selectOption({ index: 0 });
  await card.getByLabel(/Endereço do imóvel/).fill(`Rua E2E ${runId}`);
  await card.getByLabel('Número', { exact: true }).fill('100');
  await card.getByLabel('CEP do imóvel').fill('07115-000');
  await card.getByLabel('Complemento (opcional)').fill('[E2E]');
  await card.getByLabel('Nome completo', { exact: true }).fill('E2E Proprietário Teste');
  await card.getByLabel('Código de área (DDD)').fill('11');
  const tail = String(Date.now()).slice(-8);
  await card.getByLabel('Celular', { exact: true }).fill(`9${tail.slice(0, 4)}-${tail.slice(4)}`);
  return regionId;
}

test.describe('Owner Portal Journey', () => {
  test('visitor is asked to sign in by e-mail after step 1', async ({ page }) => {
    const j = new Journey(page, 'owner-visitor');

    await j.step('owner area without a session', async () => {
      await page.goto(`${site}/owner-portal`);
      await expect(page).toHaveURL(`${site}/list-property?login=expired`);
      await expect(page.getByText('Sua sessão terminou. Entre novamente para continuar o cadastro.')).toBeVisible();
    });

    await j.step('step 1 filled by a visitor', async () => {
      await open(page, site);
      await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('button', { name: 'Anunciar' }).click();
      await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Anunciar meu imóvel' }).click();
      await expect(page).toHaveURL(`${site}/list-property`);
      await expect(h1(page)).toHaveText(/^Anuncie e venda imóveis/);
      await fillStep1(page);
    });

    await j.step('e-mail sign-in asked after step 1', async () => {
      await page.getByRole('button', { name: 'Avançar →' }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Entre ou crie sua conta' })).toBeVisible();
      await page.getByLabel('E-mail', { exact: true }).fill('not-an-email');
      await page.getByRole('button', { name: 'Receber link de acesso' }).click();
      await expect(page.getByText('Informe um e-mail válido.')).toBeVisible();
    });

    await j.step('back to step 1 with the data kept', async () => {
      await page.getByRole('button', { name: '← Voltar' }).click();
      await expect(page.getByRole('heading', { level: 2, name: 'Comece o seu cadastro!' })).toBeVisible();
      await expect(page.getByLabel('Nome completo', { exact: true })).toHaveValue('E2E Proprietário Teste');
    });
  });

  test('signed-in owner completes steps 1 to 4 and gets a protocol', async ({ page }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'owner-portal');
    await login(page, 'customer');
    let regionId = 0;

    await j.step('step 1 basic data', async () => {
      await open(page, `${site}/list-property`);
      regionId = await fillStep1(page);
    });

    await j.step('step 2 property details', async () => {
      await page.getByRole('button', { name: 'Avançar →' }).click();
      await expect(page).toHaveURL(/\/owner-portal(\?|$)/);
      await expect(h1(page)).toContainText('Olá,');
      const progress = page.getByRole('navigation', { name: 'Etapas do cadastro' });
      const step2 = page.getByRole('heading', { name: 'Informações Completas do Imóvel' });
      // A draft left by an earlier run resumes at its furthest step; the owner goes back through the progress bar.
      if (!(await step2.isVisible())) await progress.getByRole('button', { name: /^Etapa 2 de 4/ }).click();
      await expect(step2).toBeVisible();
      // A click before the step hydrates does nothing: repeat it until the sale and rent fields show.
      await expect(async () => {
        await page.getByText('Alugar e Vender', { exact: true }).click({ timeout: 2_000 });
        await expect(page.getByLabel('Valor de venda pretendido (R$)')).toBeVisible({ timeout: 2_000 });
        await expect(page.getByLabel('Aluguel pretendido (R$)')).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 30_000 });
      await page.getByLabel('Tipo do imóvel').selectOption('apartment');
      await page.getByLabel('Metragem (m²)').fill('62');
      await page.getByLabel('Dormitórios').fill('2');
      await page.getByLabel('Banheiros').fill('1');
      await page.getByLabel('Vagas de garagem').fill('1');
      await page.getByLabel('Andar / Características extras').fill(`[E2E] ${runId}`);
      await page.getByLabel('Elevador', { exact: true }).check();
      await page.getByLabel('Valor de venda pretendido (R$)').fill('420.000');
      await page.getByLabel('Aluguel pretendido (R$)').fill('2.300');
      await page.getByLabel('Condomínio mensal (R$)').fill('450');
      await page.getByLabel('IPTU mensal (R$)').fill('90');
      await expect(page.getByText(/Prévia do pacote mensal/)).toBeVisible();
    });

    await j.step('step 3 photos', async () => {
      await page.getByRole('button', { name: 'Avançar para Fotos →' }).click();
      await expect(page.getByRole('heading', { name: 'Fotos do Imóvel' })).toBeVisible();
      const draft = await customerGet<{ draft: { data: Record<string, number | string> } }>(page, 'listing-draft');
      expect(draft.status, 'GET listing-draft').toBe(200);
      expect(draft.body.draft.data).toMatchObject({
        purpose: 'ambos', property_type: 'apartment', area_m2: 62, bedrooms: 2, bathrooms: 1, parking_spots: 1,
        sale_price_cents: 42_000_000, rent_price_cents: 230_000, condo_fee_cents: 45_000, property_tax_monthly_cents: 9_000,
      });
      // Photos kept from a resumed draft are removed, so every run sends the same empty photo step.
      for (let remaining = await page.getByRole('button', { name: /^Remover/ }).count(); remaining > 0; remaining -= 1) {
        await page.getByRole('button', { name: /^Remover/ }).first().click();
        await expect(page.getByRole('button', { name: /^Remover/ })).toHaveCount(remaining - 1);
      }
    });

    await j.step('step 4 guarantees and consent', async () => {
      await page.getByRole('button', { name: 'Avançar para Garantias & Seguros →' }).click();
      await expect(page.getByRole('heading', { name: 'Garantias & Seguros' })).toBeVisible();
      await expect(page.getByRole('heading', { name: /^Consentimento do proprietário/ })).toBeVisible();
      await expect(page.getByText('# Consentimento')).toHaveCount(0);
      await page.getByRole('checkbox', { name: /Consentimento de Privacidade \(LGPD\)/ }).check();
    });

    const protocol = page.locator('dt', { hasText: /^Protocolo$/ }).locator('xpath=following-sibling::dd[1]');
    const status = page.locator('dt', { hasText: /^Status$/ }).locator('xpath=following-sibling::dd[1]');
    let protocolText = '';
    await j.step('listing sent with its protocol', async () => {
      await page.getByRole('button', { name: 'Concluir e enviar imóvel para análise' }).click();
      await expect(page).toHaveURL(/\/owner-portal\/thanks/, { timeout: 60_000 });
      await expect(h1(page)).toHaveText('Recebemos o seu imóvel');
      await expect(protocol).toHaveText(/^DTU-\d{4}-[0-9A-F]{6}$/);
      protocolText = (await protocol.innerText()).trim();
      const title = `Apartamento em ${await regionName(page, regionId)}`;
      const listings = await customerGet<{ listings: Array<{ protocol: string; title: string; status: string }> }>(page, 'listings');
      expect(listings.status, 'GET listings').toBe(200);
      expect(listings.body.listings.find((item) => item.protocol === protocolText)).toMatchObject({ title, status: 'pending_review' });
      await expect(page.locator('dt', { hasText: /^Imóvel$/ }).locator('xpath=following-sibling::dd[1]').first()).toHaveText(title);
      await expect(status).toHaveText('Em análise');
    });

    await j.step('owner area keeps the listing after a reload', async () => {
      await open(page, `${site}/owner-portal/thanks?protocol=${protocolText}`);
      await expect(protocol).toHaveText(protocolText);
      await expect(status).toHaveText('Em análise');
    });
  });
});
