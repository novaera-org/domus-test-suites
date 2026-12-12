import { test, expect, type TestInfo } from '@playwright/test';
import { loadJourneys, executeStep } from './runner';

const journeys = loadJourneys();

test.describe('Domus Visual BDD Journeys', () => {
  for (const journey of journeys) {
    test.describe(journey.name, () => {
      test('should complete the journey', async ({ page }) => {
        await page.goto('/');
        for (let i = 0; i < journey.steps.length; i++) {
          await executeStep(page, test.info, journey.steps[i], journey.id, i);
        }
      });
    });
  }
});
