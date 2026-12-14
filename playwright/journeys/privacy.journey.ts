import { test } from '@playwright/test';
import { visitAll } from './support';

// The site has no self-service LGPD request form; the journey covers the public privacy policy.
test.describe('Privacy Journey', () => {
  test('opens the privacy policy', async ({ page }) => {
    await visitAll(page, 'privacy', [
      { label: 'privacy policy', path: '/pt-BR/privacy', heading: 'Política de privacidade' },
    ]);
  });
});
