import { test } from '@playwright/test';
import { login, visitAll } from './support';

const m = '/manager/pt-BR';

// Opens the forms only: creating people and properties is covered by the workspace dev E2E suite.
test.describe('Manager Cadastros Journey', () => {
  test('opens the person and property forms', async ({ page }) => {
    await login(page, 'broker');
    await visitAll(page, 'manager-cadastros', [
      { label: 'new person', path: `${m}/parties/new`, heading: 'Nova pessoa' },
      { label: 'new property', path: `${m}/properties/new`, heading: 'Novo imóvel' },
    ]);
  });
});
