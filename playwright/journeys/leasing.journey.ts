import { test, expect } from '@playwright/test';
import { loadJourneys, executeStep } from './runner';

const journeys = loadJourneys();
const journey = journeys.find((j) => j.id === 'leasing')!;

test.describe('Leasing Journey', () => {
  test('activates contract and verifies ERP', async ({ page }) => {
    await page.goto('/pt-BR/leasing/contratos');
    for (let i = 0; i < journey.steps.length; i++) {
      await executeStep(page, test.info, journey.steps[i], journey.id, i);
    }
  });
});
