import { expect, test, type Page } from '@playwright/test';
import { createActiveContract, createLeasingFixture, form, leasingDates, postCharge } from './leasing-flow';
import { type Camera, type ManagerApi, camera, lastDay, m, pageAlerts, signIn } from './manager-support';

// The agency-wide leasing screens: billing (charge proposals and rent adjustments, compared with the API),
// the charge calendar (filters and a charge registered from it) and the automation settings (changed and restored).

interface Policy { generation_lead_days: number; version: number }

async function billing(page: Page, cam: Camera, api: ManagerApi) {
  await cam.open('billing proposals', `${m}/leasing/billing`, 'Cobranças e reajustes');
  const panel = page.getByRole('tabpanel');
  await expect(page.getByRole('tab', { name: 'Cobranças propostas' })).toHaveAttribute('aria-selected', 'true');
  const proposals = (await api.get<{ items: unknown[] }>('leasing/charge-proposals?limit=50')).body.items;
  await expect(panel.getByRole('checkbox', { name: /^Selecionar/ })).toHaveCount(proposals.length);
  if (proposals.length === 0) await expect(panel.getByText('Nenhuma proposta pendente.')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Aprovar selecionadas \(0\)$/ })).toBeDisabled();

  // No proposal exists for a month this far ahead: the filter must empty the queue.
  await panel.getByLabel('Filtrar por competência').fill('2099-12');
  await expect(panel.getByText('Nenhuma proposta pendente.')).toBeVisible();
  await expect(panel.getByRole('checkbox')).toHaveCount(0);
  await cam.snap('billing proposals filtered');

  await page.getByRole('tab', { name: 'Reajustes' }).click();
  await expect(page.getByRole('tab', { name: 'Reajustes' })).toHaveAttribute('aria-selected', 'true');
  const adjustments = (await api.get<{ items: unknown[] }>('leasing/rent-adjustments?limit=50')).body.items;
  if (adjustments.length === 0) await expect(panel.getByText('Nenhum reajuste.')).toBeVisible();
  else await expect(panel.locator('section > ul > li')).toHaveCount(adjustments.length);
  await cam.snap('billing adjustments');
}

async function calendar(page: Page, cam: Camera, api: ManagerApi) {
  const d = leasingDates();
  const f = await createLeasingFixture(api, 'agenda');
  const contractId = await createActiveContract(api, f, d.startsOn);
  await postCharge(api, contractId, d.first, `${d.second}-05`, '150000');

  await cam.open('calendar', `${m}/leasing/calendar`, 'Agenda de cobranças');
  await page.getByLabel('De', { exact: true }).fill(`${d.first}-01`);
  await page.getByLabel('Até', { exact: true }).fill(lastDay(d.current));
  await page.getByRole('combobox', { name: 'Contrato', exact: true }).selectOption(contractId);
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByRole('cell')).toHaveText(
    [/^[0-9a-f-]{36}$/, contractId, d.first, `${d.second}-05`, /^R\$\s?1\.500,00$/]);
  await cam.snap('calendar filtered by contract');

  const charge = form(page, 'Registrar cobrança');
  await charge.getByLabel('Competência').fill(d.second);
  await charge.getByLabel('Vencimento').fill(`${d.second}-20`);
  await charge.getByLabel('Valor').fill('1.500,00');
  await cam.snap('calendar charge filled');
  await charge.getByRole('button', { name: 'Registrar' }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({ hasText: `${d.second}-20` }).getByRole('cell').last()).toHaveText(/^R\$\s?1\.500,00$/);
  const stored = (await api.get<{ items: { competence: string; due_on: string }[] }>(
    `leasing/calendar?from=${d.first}-01&to=${lastDay(d.current)}&contract_id=${contractId}`)).body.items;
  expect(stored.map((c) => [c.competence, c.due_on]).sort()).toEqual([[d.first, `${d.second}-05`], [d.second, `${d.second}-20`]]);
  await cam.snap('calendar charge registered');

  // Both charges are unpaid and past due.
  await page.getByLabel('Somente vencidas').check();
  await expect(rows).toHaveCount(2);
  await cam.snap('calendar overdue only');
}

async function savePolicy(page: Page) {
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(page.getByRole('status')).toHaveText('Alterações salvas.');
}

async function settings(page: Page, cam: Camera, api: ManagerApi) {
  const before = (await api.get<Policy>('leasing/policy')).body;
  const changed = before.generation_lead_days === 10 ? 11 : 10;
  await page.getByRole('navigation', { name: 'Automação da locação' }).getByRole('link', { name: 'Configurações' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Automação da locação');
  const lead = page.getByRole('textbox', { name: 'Antecedência de geração (dias, 1 a 25)', exact: true });
  await expect(lead).toHaveValue(String(before.generation_lead_days));
  await cam.snap('automation settings');

  await lead.fill('30');
  await page.getByRole('button', { name: 'Salvar configurações' }).click();
  await expect(pageAlerts(page)).toHaveText('A antecedência deve ficar entre 1 e 25 dias.');
  expect((await api.get<Policy>('leasing/policy')).body.version, 'an invalid value is not saved').toBe(before.version);
  await cam.snap('automation settings invalid');

  await lead.fill(String(changed));
  await savePolicy(page);
  expect((await api.get<Policy>('leasing/policy')).body.generation_lead_days).toBe(changed);
  await cam.snap('automation settings saved');

  // The shared dev agency gets its value back.
  await lead.fill(String(before.generation_lead_days));
  await savePolicy(page);
  expect((await api.get<Policy>('leasing/policy')).body.generation_lead_days).toBe(before.generation_lead_days);
}

test.describe('Leasing Operations Journey', () => {
  test('billing queue, charge calendar and automation settings', async ({ page }) => {
    test.setTimeout(300_000);
    const { api } = await signIn(page);
    const cam = camera(page, 'leasing-operations');
    await test.step('billing: proposals and adjustments', () => billing(page, cam, api));
    await test.step('calendar: filters and a charge registered from it', () => calendar(page, cam, api));
    await cam.open('billing before settings', `${m}/leasing/billing`, 'Cobranças e reajustes');
    await test.step('settings: change and restore the automation lead days', () => settings(page, cam, api));
  });
});
