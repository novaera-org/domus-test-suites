import { test, expect } from '@playwright/test';
import { loadJourneys, executeStep } from './runner';

const journeys = loadJourneys();
const journey = journeys.find((j) => j.id === 'manager-cadastros')!;

test.describe('Manager Cadastros Journey', () => {
  test('creates person and property', async ({ page }) => {
    await page.goto('/pt-BR/cadastros/pessoas');
    for (let i = 0; i < journey.steps.length; i++) {
      await executeStep(page, test.info, journey.steps[i], journey.id, i);
    }
  });
});
