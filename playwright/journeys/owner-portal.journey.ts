import { test, expect } from '@playwright/test';

test.describe('Owner Portal Journey', () => {
  test('submits property', async ({ page }) => {
    await page.goto('/pt-BR', { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(2000);

    // Click Anunciar meu imóvel
    const link = page.getByRole('link', { name: 'Anunciar meu imóvel' }).first();
    await link.click();
    await page.waitForURL(/list-property/);
    await page.waitForTimeout(2000);

    // Select city
    await page.getByLabel(/Cidade do imóvel/i).selectOption('Demais localidades (Outra cidade / UF)');
    await page.waitForTimeout(500);

    // Fill CEP
    await page.getByLabel(/CEP do imóvel/i).fill('01310-100');
    await page.waitForTimeout(500);

    // Fill address
    await page.getByLabel(/Rua \/ Endereço do imóvel/i).fill('Rua das Flores, 100');
    await page.waitForTimeout(500);

    // Fill name
    await page.getByLabel(/Nome completo/i).fill('João Silva');
    await page.waitForTimeout(500);

    // Fill phone
    await page.getByPlaceholder(/telefone|99999/i).fill('11999990000');
    await page.waitForTimeout(500);

    // Click Avançar
    await page.getByRole('button', { name: /avançar/i }).click();
    await page.waitForTimeout(2000);

    // Take screenshot
    await page.screenshot({ path: 'playwright/reports/screenshots/owner-portal/999-final.png', fullPage: true });
  });
});
