import { test, expect } from '@playwright/test';
import { loadJourneys, runJourney } from './runner';

const journeys = loadJourneys();
const brokerJourney = journeys.find(j => j.id === 'broker-pipeline')!;

test.describe('Broker Pipeline Journey', () => {
  test('should search and claim a listing', async ({ page }) => {
    await page.goto('/');
    await runJourney(page, brokerJourney);
  });
});
