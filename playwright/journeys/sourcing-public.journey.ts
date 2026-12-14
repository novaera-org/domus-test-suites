import { expect, test } from '@playwright/test';
import { declineCookies, h1, Journey, open, runId, sourcing } from './portal-support';

// The broker portal before sign-in: its landing, the magic-link sign-in, the guard of the broker pages, the
// language switch and the owner pages reached from e-mails (privacy, removal, unsubscribe, contact check).
// No form here creates a record: the sign-in uses an address that has no account.

test.describe('Broker Portal Public Journey', () => {
  test('landing, sign-in, page guard, language and owner pages', async ({ page }) => {
    test.setTimeout(300_000); // many steps, each with a full-page screenshot
    const j = new Journey(page, 'sourcing-public');

    await j.step('broker portal landing', async () => {
      await open(page, sourcing);
      await declineCookies(page);
      await expect(h1(page)).toHaveText('Domus Captação');
      await expect(page.getByRole('link', { name: 'Anunciar imóvel' })).toHaveAttribute('href', '/sourcing/pt-BR/list-property');
      await expect(page.getByRole('link', { name: 'Buscar imóveis dos portais' })).toHaveAttribute('href', '/sourcing/pt-BR/search');
      await expect(page.getByRole('link', { name: 'Feed do corretor' })).toHaveAttribute('href', '/sourcing/pt-BR/listings');
    });

    await j.step('sign-in page', async () => {
      await page.getByRole('link', { name: 'Entrar como corretor' }).click();
      await expect(page).toHaveURL(`${sourcing}/sign-in`);
      await expect(h1(page)).toHaveText('Entrar');
    });

    await j.step('sign-in link requested for an address without account', async () => {
      await page.getByPlaceholder('email@example.com').fill(`visitor-${runId}@e2e.domustech.test`);
      await page.getByRole('button', { name: 'Receber link de acesso' }).click();
      await expect(page.getByText('Se este e-mail estiver cadastrado, você vai receber um link para entrar.')).toBeVisible();
    });

    await j.step('sign-in verify without a token', async () => {
      await open(page, `${sourcing}/sign-in/verify`);
      await expect(page.getByText('Link inválido ou expirado. Peça um novo link.')).toBeVisible();
    });

    await j.step('broker pages send a visitor to sign-in', async () => {
      for (const path of ['/listings', '/search', '/pipeline', '/account']) {
        await open(page, `${sourcing}${path}`);
        await expect(page, `${path} without a session`).toHaveURL(`${sourcing}/sign-in`);
        await expect(h1(page)).toHaveText('Entrar');
      }
    });

    await j.step('language switched to English', async () => {
      await open(page, sourcing);
      await page.getByRole('navigation', { name: 'Idioma' }).getByRole('button', { name: 'English' }).click();
      await expect(page).toHaveURL(`${sourcing.replace('/pt-BR', '/en')}`);
      await expect(h1(page)).toHaveText('Domus Sourcing');
      await page.getByRole('navigation', { name: 'Language' }).getByRole('button', { name: 'Portuguese (Brazil)' }).click();
      await expect(page).toHaveURL(sourcing);
      await expect(h1(page)).toHaveText('Domus Captação');
    });

    await j.step('privacy policy', async () => {
      await open(page, `${sourcing}/privacy`);
      await expect(h1(page)).toHaveText('Privacidade');
      await expect(page.getByRole('link', { name: 'privacidade@domustech.com' })).toHaveAttribute('href', 'mailto:privacidade@domustech.com');
    });

    await j.step('privacy request form', async () => {
      await page.getByRole('link', { name: 'Fazer um pedido sobre meus dados' }).click();
      await expect(page).toHaveURL(`${sourcing}/privacy/request`);
      await expect(h1(page)).toHaveText('Pedido sobre meus dados');
      await expect(page.getByRole('combobox').getByRole('option')).toHaveText([
        'Ver meus dados', 'Saber se vocês têm meus dados', 'Corrigir meus dados', 'Apagar meus dados',
        'Receber meus dados em arquivo', 'Saber com quem meus dados foram compartilhados', 'Retirar meu consentimento',
        'Me opor a um uso dos meus dados',
      ]);
      for (const label of ['E-mail (opcional)', 'Celular usado no anúncio (opcional)', 'Detalhes (opcional)']) {
        await expect(page.getByRole('textbox', { name: label, exact: true })).toBeEditable();
      }
      await expect(page.getByRole('button', { name: 'Enviar pedido' })).toBeEnabled();
    });

    await j.step('data removal refused for an invalid link', async () => {
      await open(page, `${sourcing}/remove-data#token=invalid-${runId}`);
      await expect(h1(page)).toHaveText('Remover meus dados');
      // A click before the page hydrates does nothing: repeat it until the page answers.
      await expect(async () => {
        await page.getByRole('button', { name: 'Remover agora' }).click({ timeout: 2_000 });
        await expect(page.getByText('Link inválido ou já usado em outro endereço.')).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
    });

    await j.step('unsubscribe refused for an invalid link', async () => {
      await open(page, `${sourcing}/unsubscribe?token=invalid-${runId}`);
      await expect(h1(page)).toHaveText('Parar de receber e-mails');
      // A click before the page hydrates does nothing: repeat it until the page answers.
      await expect(async () => {
        await page.getByRole('button', { name: 'Parar de receber' }).click({ timeout: 2_000 });
        await expect(page.getByText('Link inválido.', { exact: true })).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 30_000 });
    });

    await j.step('contact verification form', async () => {
      await open(page, `${sourcing}/verify-contact`);
      await expect(h1(page)).toHaveText('Verificar contato');
      await expect(page.getByRole('combobox').getByRole('option')).toHaveText(['E-mail', 'SMS']);
      await expect(page.getByRole('button', { name: 'Enviar código' })).toBeVisible();
    });

    await j.step('owner listing form handed to the public site', async () => {
      await open(page, sourcing);
      await page.getByRole('link', { name: 'Anunciar imóvel' }).click();
      await expect(page).toHaveURL(/\/pt-BR\/list-property$/);
      await expect(h1(page)).toHaveText(/^Anuncie e venda imóveis/);
    });
  });
});
