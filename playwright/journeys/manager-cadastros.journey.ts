import { test, expect } from '@playwright/test';
import { loadJourneys, runJourney } from './runner';

const journeys = loadJourneys();
const cadastrosJourney = journeys.find(j => j.id === 'manager-cadastros')!;

test.describe('Manager Cadastros Journey', () => {
  test('should create person and property', async ({ page }) => {
    await page.goto('/');
    await runJourney(page, cadastrosJourney);
  });
});
