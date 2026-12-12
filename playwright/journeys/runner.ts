import { test, expect, Page } from '@playwright/test';
import { readFileSync } from 'fs';
import { join } from 'path';

interface Step {
  given?: string;
  when?: string;
  then?: string;
  screenshot?: boolean;
}

interface Journey {
  id: string;
  name: string;
  steps: Step[];
}

function loadJourneys(): Journey[] {
  const yaml = readFileSync(join(__dirname, '../scenarios/journeys.yml'), 'utf-8');
  // Simple YAML parser for our structure
  const journeys: Journey[] = [];
  const journeyBlocks = yaml.split(/  - id:/).slice(1);

  for (const block of journeyBlocks) {
    const idMatch = block.match(/^(\S+)/);
    const id = idMatch ? idMatch[1] : 'unknown';

    const nameMatch = block.match(/name:\s*(.+)/);
    const name = nameMatch ? nameMatch[1].trim() : id;

    const steps: Step[] = [];
    const stepRegex = /- given: (.+?)(?:\n\s+- when: (.+?))?(?:\n\s+- and: (.+?))?(?:\n\s+- then: (.+?))(?:\n\s+- screenshot: (.+?))?(?:\n|$)/g;
    let match;
    while ((match = stepRegex.exec(block)) !== null) {
      steps.push({
        given: match[1]?.trim(),
        when: match[2]?.trim(),
        then: match[4]?.trim(),
        screenshot: match[5]?.trim() === 'true',
      });
    }

    journeys.push({ id, name, steps });
  }

  return journeys;
}

async function takeScreenshot(page: Page, journeyId: string, stepIndex: number, label: string) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `${journeyId}-step${stepIndex + 1}-${label}-${timestamp}.png`;
  const path = join(process.cwd(), 'playwright', 'reports', 'screenshots', filename);
  await page.screenshot({ path, fullPage: true });
  return path;
}

async function executeStep(page: Page, step: Step, journeyId: string, stepIndex: number) {
  console.log(`\n[Step ${stepIndex + 1}] ${step.given || step.when || step.then}`);

  if (step.screenshot) {
    await takeScreenshot(page, journeyId, stepIndex, 'before');
  }

  // Execute actions based on keywords
  if (step.given?.includes('logged in')) {
    // Auth state should be pre-loaded; if not, handle login
  }

  if (step.when?.includes('click') || step.and?.includes('click')) {
    const clickText = step.when || step.and;
    const match = clickText.match(/click ["'](.+?)["']/);
    if (match) {
      const buttonText = match[1];
      const button = page.locator(`button:has-text("${buttonText}"), a:has-text("${buttonText}"), [data-testid*="${buttonText.toLowerCase().replace(/\s/g, '-')}"]`).first();
      await button.click();
    }
  }

  if (step.when?.includes('fill') || step.and?.includes('fill')) {
    const fillText = step.when || step.and;
    const match = fillText.match(/fill (?:the )?(\w+) with ["'](.+?)["']/);
    if (match) {
      const fieldName = match[1];
      const value = match[2];
      const input = page.locator(`input[name*="${fieldName}"], input[placeholder*="${fieldName}"], textarea[name*="${fieldName}"]`).first();
      await input.fill(value);
    }
  }

  if (step.when?.includes('select')) {
    const match = step.when.match(/select type ["'](.+?)["']/);
    if (match) {
      const option = match[1];
      await page.locator(`select option:has-text("${option}"), [data-value="${option}"]`).click();
    }
  }

  if (step.when?.includes('navigate to') || step.and?.includes('navigate to')) {
    const match = (step.when || step.and).match(/navigate to (.+)/);
    if (match) {
      const path = match[1].toLowerCase().replace(/\s+/g, '/');
      await page.goto(`/${path}`);
    }
  }

  if (step.then?.includes('should see')) {
    const match = step.then.match(/should see (.+)/);
    if (match) {
      const text = match[1];
      await expect(page.locator(`text=${text}`).first()).toBeVisible({ timeout: 15000 });
    }
  }

  if (step.then?.includes('success message')) {
    await expect(page.locator('[class*="success"], [class*="Success"], .success, [role="alert"]:has-text("sucesso")').first()).toBeVisible({ timeout: 15000 });
  }

  await page.waitForTimeout(500); // small pause for UI to settle

  if (step.screenshot) {
    const screenshotPath = await takeScreenshot(page, journeyId, stepIndex, 'after');
    console.log(`  📸 Screenshot saved: ${screenshotPath}`);
  }
}

export async function runJourney(page: Page, journey: Journey) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`🚀 Starting journey: ${journey.name}`);
  console.log(`   ID: ${journey.id}`);
  console.log(`${'='.repeat(60)}`);

  for (let i = 0; i < journey.steps.length; i++) {
    await executeStep(page, journey.steps[i], journey.id, i);
  }

  console.log(`\n✅ Journey completed: ${journey.name}\n`);
}

// Export for Playwright
export { loadJourneys };
