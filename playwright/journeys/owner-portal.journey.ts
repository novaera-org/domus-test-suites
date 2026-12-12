import { test, expect } from '@playwright/test';
import { loadJourneys, runJourney } from './runner';

const journeys = loadJourneys();
const ownerPortalJourney = journeys.find(j => j.id === 'owner-portal')!;

test.describe('Owner Portal Journey', () => {
  test('should complete property submission flow', async ({ page }) => {
    await page.goto('/');
    await runJourney(page, ownerPortalJourney);
  });
});
