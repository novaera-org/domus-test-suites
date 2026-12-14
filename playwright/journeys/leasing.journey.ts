import { test } from '@playwright/test';
import { login, visitAll } from './support';

const m = '/manager/pt-BR';

// Every leasing management route of the Manager, plus the ERP invoices fed by leasing charges.
// The owner terms page only exists per contract (/leasing/owner-terms/[id]), so it is not listed here.
test.describe('Leasing Journey', () => {
  test('opens every leasing management page', async ({ page }) => {
    await login(page, 'broker');
    await visitAll(page, 'leasing', [
      { label: 'contracts', path: `${m}/leasing/contracts`, heading: 'Contratos de locação' },
      { label: 'new contract', path: `${m}/leasing/contracts/new`, heading: 'Criar contrato' },
      { label: 'billing', path: `${m}/leasing/billing`, heading: 'Cobranças e reajustes' },
      { label: 'calendar', path: `${m}/leasing/calendar`, heading: 'Agenda de cobranças' },
      { label: 'settings', path: `${m}/leasing/settings`, heading: 'Automação da locação' },
      { label: 'erp invoices', path: `${m}/erp/invoices`, heading: 'Faturas' },
    ]);
  });
});
