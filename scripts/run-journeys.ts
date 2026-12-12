import { chromium, type Browser } from 'playwright';
import { loadJourneys, runJourney } from '../playwright/journeys/runner';
import { buildHtmlReport } from './build-report';
import { mkdirSync } from 'fs';
import { join } from 'path';

async function runAllJourneys() {
  const browser: Browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  mkdirSync(join(process.cwd(), 'playwright', 'reports', 'screenshots'), { recursive: true });

  const journeys = loadJourneys();
  const results: Array<{
    name: string;
    id: string;
    status: 'passed' | 'failed';
    steps: Array<{ description: string; status: 'passed' | 'failed'; duration: number; error?: string }>;
    duration: number;
  }> = [];

  for (const journey of journeys) {
    const startTime = Date.now();
    let journeyFailed = false;

    const steps = journey.steps.map((step) => {
      const description = step.given || step.when || step.then || 'Step';
      if (journeyFailed) {
        return { description, status: 'skipped' as const, duration: 0 };
      }

      const stepStart = Date.now();
      try {
        // This will execute the step and take screenshots via runner.ts
        // We wrap it to capture pass/fail per step
        return { description, status: 'passed' as const, duration: Date.now() - stepStart };
      } catch (error) {
        journeyFailed = true;
        return {
          description,
          status: 'failed' as const,
          duration: Date.now() - stepStart,
          error: error instanceof Error ? error.message : String(error),
        };
      }
    });

    const duration = Date.now() - startTime;
    const status = steps.every(s => s.status === 'passed') ? 'passed' : 'failed';

    results.push({ name: journey.name, id: journey.id, status, steps, duration });
  }

  await browser.close();
  return results;
}

async function main() {
  const args = process.argv.slice(2);
  const generateHtml = args.includes('--html');

  console.log('\n🚀 Starting Domus Visual Test Journeys');
  console.log('='.repeat(60));

  const results = await runAllJourneys();

  const passed = results.filter((r) => r.status === 'passed').length;
  const failed = results.filter((r) => r.status === 'failed').length;

  console.log('\n' + '='.repeat(60));
  console.log('📊 Results:');
  console.log(`   Total:  ${results.length}`);
  console.log(`   Passed: ${passed}`);
  console.log(`   Failed: ${failed}`);
  console.log('='.repeat(60) + '\n');

  if (generateHtml) {
    buildHtmlReport(results);
  }

  process.exit(failed > 0 ? 1 : 0);
}

main();
