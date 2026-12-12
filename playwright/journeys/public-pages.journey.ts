import { test, expect } from '@playwright/test';
import { loadJourneys, executeStep } from './runner';

const journeys = loadJourneys();
const journey = journeys.find((j) => j.id === 'public-pages')!;

test.describe('Public Pages Journey', () => {
  test('visits all public pt-BR routes', async ({ page }) => {
    await page.goto('/pt-BR');
    await page.waitForTimeout(1000);

    for (let i = 0; i < journey.steps.length; i++) {
      await executeStep(page, test.info, journey.steps[i], journey.id, i);
    }
  });
});
