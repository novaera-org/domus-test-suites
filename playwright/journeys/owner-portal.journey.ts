import { test, expect } from '@playwright/test';
import { loadJourneys, executeStep } from './runner';

const journeys = loadJourneys();
const journey = journeys.find((j) => j.id === 'owner-portal')!;

test.describe('Owner Portal Journey', () => {
  test('submits property', async ({ page }) => {
    await page.goto('/pt-BR/owner/properties/new');
    for (let i = 0; i < journey.steps.length; i++) {
      await executeStep(page, test.info, journey.steps[i], journey.id, i);
    }
  });
});
