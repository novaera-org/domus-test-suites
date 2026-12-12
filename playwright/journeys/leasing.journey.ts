import { test, expect } from '@playwright/test';
import { loadJourneys, runJourney } from './runner';

const journeys = loadJourneys();
const leasingJourney = journeys.find(j => j.id === 'leasing')!;

test.describe('Leasing Journey', () => {
  test('should activate contract and verify ERP', async ({ page }) => {
    await page.goto('/');
    await runJourney(page, leasingJourney);
  });
});
