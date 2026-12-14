import { expect, test } from '@playwright/test';
import { tenantSettings } from './catalog-support';
import { base, h1, Journey, open, site, sourcing, tenantCity } from './portal-support';

// Every institutional page of the public site with its own content, the header menus, the language switch, and
// the pages a tenant switches on or off: an "off" page must answer exactly 404 with the not-found page.

/** The route each tenant feature key opens (domustech-site src/lib/features.ts). */
const FEATURE_ROUTES: Array<[key: string, path: string]> = [
  ['retrofit', '/retrofit'],
  ['retrofit_simulator', '/simulador-retrofit'],
  ['valuation', '/valuation'],
  ['insurance', '/insurance'],
  ['financing', '/tools/financing'],
  ['rent_calculator', '/tools/rent-adjustment'],
  ['owner_portal', '/list-property'],
  ['domus_pro', '/domus-pro'],
];

test.describe('Public Pages Journey', () => {
  test('institutional pages with their own content', async ({ page, request }) => {
    const j = new Journey(page, 'public-pages');
    const { name } = await tenantSettings(request);
    const pages: Array<{ label: string; path: string; heading: string | RegExp; facts: string[] }> = [
      { label: 'about', path: '/about', heading: `Sobre ${name}`, facts: ['Missão, visão e valores', 'Missão', 'Visão', 'Curadoria humana'] },
      { label: 'domus pro', path: '/domus-pro', heading: 'O portal completo de gestão, CRM e vitrine expandida para corretores e imobiliárias.', facts: ['Seus imóveis vistos por toda a rede Domus Pro', 'Escolha como deseja utilizar o Domus Pro'] },
      { label: 'retrofit', path: '/retrofit', heading: 'Engenharia e arquitetura de retrofit', facts: ['Três tipos de intervenção'] },
      { label: 'privacy policy', path: '/privacy', heading: 'Política de privacidade', facts: ['Versão', 'Contato de privacidade'] },
      { label: 'customer account terms', path: '/account/terms', heading: 'Termos da conta de cliente', facts: ['Termos da conta de cliente (versão provisória de desenvolvimento)'] },
      { label: 'customer sign-in without a link', path: '/account/verify', heading: 'Entrar na sua conta', facts: ['O link de acesso expirou ou já foi usado. Preencha os dados e peça um novo link.'] },
    ];
    for (const item of pages) {
      await j.step(item.label, async () => {
        await open(page, `${site}${item.path}`);
        await expect(h1(page)).toHaveText(item.heading);
        for (const fact of item.facts) await expect(page.getByText(fact, { exact: false }).first(), fact).toBeVisible();
        await expect(page.getByRole('banner')).toBeVisible();
        await expect(page.getByRole('contentinfo')).toBeVisible();
      });
    }

    await j.step('brokers page', async () => {
      await open(page, `${site}/brokers`);
      await expect(h1(page)).toHaveText('Portal do Corretor');
      const access = page.getByRole('region', { name: 'Acesso ao Portal do Corretor' });
      await expect(access.getByRole('link', { name: 'Solicitar acesso por e-mail' })).toHaveAttribute('href', /^mailto:/);
    });

    await j.step('brokers page leads to the broker sign-in', async () => {
      await page.getByRole('region', { name: 'Acesso ao Portal do Corretor' }).getByRole('link', { name: 'Entrar no portal do corretor' }).click();
      await expect(page).toHaveURL(`${sourcing}/sign-in`);
      await expect(h1(page)).toHaveText('Entrar');
    });
  });

  test('header menus and language switch', async ({ page, request }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'public-navigation');
    const { name } = await tenantSettings(request);
    const city = await tenantCity(page);
    await open(page, site);
    const nav = page.getByRole('navigation', { name: 'Navegação principal' });
    const menus = nav.locator('button[aria-expanded]');
    const count = await menus.count();
    expect(count, 'the header has drop-down menus').toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      const menu = menus.nth(index);
      const label = (await menu.innerText()).trim();
      await j.step(`header menu ${label}`, async () => {
        // A click before the page hydrates does nothing: repeat it until the menu opens.
        await expect(async () => {
          await menu.click({ timeout: 2_000 });
          await expect(menu).toHaveAttribute('aria-expanded', 'true', { timeout: 2_000 });
        }).toPass({ timeout: 30_000 });
        const panel = page.locator(`#${await menu.getAttribute('aria-controls')}`);
        const links = panel.getByRole('link');
        await expect(links.first()).toBeVisible();
        for (const href of await links.evaluateAll((anchors) => anchors.map((a) => (a as HTMLAnchorElement).href))) {
          if (!href.startsWith(base)) continue;
          const response = await request.get(href, { failOnStatusCode: false });
          expect(response.status(), `${label} → ${href}`).toBe(200);
        }
      });
      await menu.click();
      await expect(menu).toHaveAttribute('aria-expanded', 'false');
    }

    await j.step('site in English', async () => {
      await page.getByRole('navigation', { name: 'Idioma' }).getByRole('link', { name: 'English' }).click();
      await expect(page).toHaveURL(`${base}/en`);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(h1(page)).toHaveText(`Buy, rent or list your property in ${city} with the data intelligence of ${name}.`);
    });

    await j.step('site back in Portuguese', async () => {
      await page.getByRole('navigation', { name: 'Language' }).getByRole('link', { name: 'Português' }).click();
      await expect(page).toHaveURL(site);
      await expect(page.locator('html')).toHaveAttribute('lang', 'pt-BR');
      await expect(h1(page)).toHaveText(`Compre, alugue ou anuncie seu imóvel em ${city} com a inteligência de dados da ${name}.`);
    });
  });

  test('feature-gated pages follow the tenant flags', async ({ page, request }) => {
    const j = new Journey(page, 'public-features');
    const { features } = await tenantSettings(request);
    for (const [key, path] of FEATURE_ROUTES) {
      const on = features.has(key);
      await j.step(`${path} with ${key} ${on ? 'on' : 'off'}`, async () => {
        const response = await page.goto(`${site}${path}`, { waitUntil: 'domcontentloaded' });
        expect(response?.status(), `${path} with ${key} ${on ? 'on' : 'off'}`).toBe(on ? 200 : 404);
        if (on) {
          await expect(h1(page)).not.toHaveText('Página não encontrada');
        } else {
          await expect(h1(page)).toHaveText('Página não encontrada');
          await expect(page.getByRole('link', { name: 'Voltar ao início' })).toHaveAttribute('href', '/pt-BR');
        }
      });
    }
  });
});
