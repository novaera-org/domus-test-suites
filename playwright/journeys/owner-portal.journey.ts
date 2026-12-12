import { test, expect } from '@playwright/test';

test.describe('Owner Portal Journey', () => {
  test('submits property', async ({ page }) => {
    await page.goto('/pt-BR');
    await page.waitForTimeout(2000);

    // Click Anunciar meu imóvel
    const link = page.getByRole('link', { name: 'Anunciar meu imóvel' }).first();
    await link.click();
    await page.waitForURL(/list-property/);
    await page.waitForTimeout(2000);

    // Fill CEP
    await page.getByPlaceholder(/CEP|00000-000/i).fill('01310-100');
    await page.waitForTimeout(500);

    // Select region
    await page.getByLabel(/região/i).selectOption('Mooca');
    await page.waitForTimeout(500);

    // Fill address
    await page.getByPlaceholder(/Rua|Endereço/i).fill('Rua das Flores, 100');
    await page.waitForTimeout(500);

    // Fill name
    await page.getByPlaceholder(/nome/i).fill('João Silva');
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
