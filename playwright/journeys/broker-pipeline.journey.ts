import { test } from '@playwright/test';
import { login, visitAll } from './support';

test.describe('Broker Pipeline Journey', () => {
  test('opens the broker pipeline', async ({ page }) => {
    await login(page, 'broker');
    await visitAll(page, 'broker-pipeline', [
      { label: 'pipeline', path: '/sourcing/pt-BR/pipeline', heading: 'Minhas captações' },
    ]);
  });
});
