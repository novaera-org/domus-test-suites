import { test, expect } from '@playwright/test';
import { loadJourneys, executeStep } from './runner';

const journeys = loadJourneys();
const journey = journeys.find((j) => j.id === 'broker-pipeline')!;

test.describe('Broker Pipeline Journey', () => {
  test('searches and claims listing', async ({ page }) => {
    await page.goto('/pt-BR/broker/pipeline');
    for (let i = 0; i < journey.steps.length; i++) {
      await executeStep(page, test.info, journey.steps[i], journey.id, i);
    }
  });
});
