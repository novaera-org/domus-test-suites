import { test, expect } from '@playwright/test';
import { loadJourneys, runJourney } from './runner';

const journeys = loadJourneys();
const privacyJourney = journeys.find(j => j.id === 'privacy')!;

test.describe('Privacy Journey', () => {
  test('should submit LGPD request and verify anonymization', async ({ page }) => {
    await page.goto('/');
    await runJourney(page, privacyJourney);
  });
});
