import { test, expect } from '@playwright/test';
import { loadJourneys, executeStep } from './runner';

const journeys = loadJourneys();
const journey = journeys.find((j) => j.id === 'privacy')!;

test.describe('Privacy Journey', () => {
  test('submits LGPD request', async ({ page }) => {
    await page.goto('/pt-BR/privacy');
    for (let i = 0; i < journey.steps.length; i++) {
      await executeStep(page, test.info, journey.steps[i], journey.id, i);
    }
  });
});
