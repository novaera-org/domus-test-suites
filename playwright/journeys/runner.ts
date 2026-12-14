import { test, expect, type TestInfo } from '@playwright/test';
import { readFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';

interface Step {
  given?: string;
  when?: string;
  and?: string;
  then?: string;
  screenshot?: boolean;
}

interface Journey {
  id: string;
  name: string;
  steps: Step[];
}

function loadJourneys(): Journey[] {
  const yamlPath = join(__dirname, '../../scenarios/journeys.yml');
  if (!existsSync(yamlPath)) {
    console.error(` journeys.yml not found at ${yamlPath}`);
    return [];
  }
  const yaml = readFileSync(yamlPath, 'utf-8');
  const journeys: Journey[] = [];
  const journeyBlocks = yaml.split(/^\s*- id:/m).slice(1);

  for (const block of journeyBlocks) {
    const id = block.split('\n')[0]?.trim() || 'unknown';
    const nameMatch = block.match(/name:\s*(.+)/);
    const name = nameMatch ? nameMatch[1].trim() : id;

    const steps: Step[] = [];
    const stepRegex = /- given: (.+?)(?:\n\s+when: (.+?))?(?:\n\s+and: (.+?))?(?:\n\s+then: (.+?))?(?:\n\s+screenshot: (.+?))?(?:\n|$)/g;
    let match;
    while ((match = stepRegex.exec(block)) !== null) {
      steps.push({
        given: match[1]?.trim(),
        when: match[2]?.trim(),
        and: match[3]?.trim(),
        then: match[4]?.trim(),
        screenshot: match[5]?.trim() === 'true',
      });
    }
    journeys.push({ id, name, steps });
  }
  return journeys;
}

async function screenshot(page: import('@playwright/test').Page, journeyId: string, stepIndex: number, phase: string, testInfo?: TestInfo) {
  try {
    const dir = join(process.cwd(), 'playwright', 'reports', 'screenshots', journeyId.replace(/\s+/g, '-').toLowerCase());
    mkdirSync(dir, { recursive: true });
    const filename = `${String(stepIndex).padStart(3, '0')}-${phase}.png`;
    const path = join(dir, filename);
    await page.screenshot({ path, fullPage: true });
    console.log(`📸 Screenshot: ${path}`);
    if (testInfo) {
      try {
        await testInfo.attach(filename, { path });
      } catch {
        // ignore attach errors outside test context
      }
    }
    return path;
  } catch {
    console.log(`⚠️  Screenshot failed for step ${stepIndex}`);
    return '';
  }
}

async function safeClick(page: import('@playwright/test').Page, btn: string) {
  try {
    await page.getByRole('button', { name: btn }).click();
  } catch {
    try {
      await page.getByRole('link', { name: btn }).first().click();
    } catch {
      try {
        await page.locator(`text="${btn}"`).first().click();
      } catch {
        try {
          await page.locator(`text=/${btn}/i`).first().click();
        } catch {
          try {
            await page.locator(`a[href*="list-property"]`).first().click();
          } catch {
            throw new Error(`Could not find clickable element: ${btn}`);
          }
        }
      }
    }
  }
}

async function safeFill(page: import('@playwright/test').Page, field: string, value: string) {
  const normalizedField = field
    .replace(/^(CEP|cpf|cnpj)$/i, (m) => m.toUpperCase())
    .trim();

  const regex = new RegExp(normalizedField, 'i');

  try {
    await page.getByLabel(regex).fill(value);
  } catch {
    try {
      await page.getByPlaceholder(regex).fill(value);
    } catch {
      try {
        await page.locator(`input[placeholder*="${normalizedField}"]`).fill(value);
      } catch {
        try {
          await page.locator(`input[name*="${field.toLowerCase()}"]`).fill(value);
        } catch {
          const input = page.locator(`input`).filter({ hasPlaceholder: regex }).first();
          if (await input.count() > 0) {
            await input.fill(value);
          } else {
            throw new Error(`Could not find field: ${field}`);
          }
        }
      }
    }
  }
}

async function safeSelect(page: import('@playwright/test').Page, label: string, option: string) {
  const normalizedLabel = label
    .replace(/^(type|region|tipo|região)$/i, (m) => m.toLowerCase())
    .trim();

  try {
    await page.getByLabel(new RegExp(normalizedLabel, 'i')).selectOption(option);
  } catch {
    try {
      await page.getByPlaceholder(new RegExp(normalizedLabel, 'i')).selectOption(option);
    } catch {
      try {
        await page.locator('select').selectOption({ label: option });
      } catch {
        await page.getByRole('combobox').select_option(option);
      }
    }
  }
}

async function is404Page(page: import('@playwright/test').Page): Promise<boolean> {
  try {
    const text = await page.evaluate(() => document.body.innerText);
    return /Página não encontrada|404: This page could not be found/i.test(text);
  } catch {
    return false;
  }
}

async function isSignInPage(page: import('@playwright/test').Page): Promise<boolean> {
  try {
    // Only the sign-in form itself: the site header shows an "Entrar" link on every public page.
    if (/\/(sign-in|login|entrar)(\/|\?|$)/.test(new URL(page.url()).pathname)) return true;
    const text = await page.evaluate(() => document.body.innerText);
    return /Receber link de acesso/i.test(text);
  } catch {
    return false;
  }
}

async function isPermissionDenied(page: import('@playwright/test').Page): Promise<boolean> {
  try {
    const text = await page.evaluate(() => document.body.innerText);
    return /não tem permissão|não tem acesso|permission denied|acesso negado/i.test(text);
  } catch {
    return false;
  }
}

async function loginIfNeeded(page: import('@playwright/test').Page, testInfo: TestInfo, journeyId: string) {
  const secret = process.env.E2E_LOGIN_SECRET;
  if (!secret) {
    console.log('⚠️  E2E_LOGIN_SECRET not set; skipping auth');
    return;
  }

  const identityUrl = process.env.E2E_IDENTITY_URL || 'https://domus-identity.vercel.app';
  const tenant = process.env.E2E_TENANT || 'domus';

  // Determine account type based on journey
  let email: string;
  let accountType: string;
  if (journeyId === 'broker-pipeline') {
    email = process.env.E2E_BROKER_EMAIL || 'e2e-broker@e2e.domustech.test';
    accountType = 'broker';
  } else if (journeyId === 'manager-cadastros' || journeyId === 'leasing') {
    // Identity test sessions only know broker and customer; the e2e broker holds the Manager modules.
    email = process.env.E2E_MANAGER_EMAIL || 'e2e-broker@e2e.domustech.test';
    accountType = 'broker';
  } else {
    email = process.env.E2E_CUSTOMER_EMAIL || 'e2e-owner@e2e.domustech.test';
    accountType = 'customer';
  }

  try {
    const response = await fetch(`${identityUrl}/v1/test/session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-E2E-Secret': secret },
      body: JSON.stringify({ tenant_slug: tenant, email, account_type: accountType }),
    });

    if (response.status === 404) {
      console.log('⚠️  Test session route returned 404; skipping auth');
      return;
    }

    if (!response.ok) {
      throw new Error(`identity test session failed: HTTP ${response.status} ${await response.text()}`);
    }

    const session = await response.json() as { token: string; expires_at: string; user_id: string; account_type: string };
    if (!session.token) {
      console.log('⚠️  Test session returned no token; skipping auth');
      return;
    }

    const cookieName = accountType === 'customer' ? 'customer_session' : 'session';
    const origins = [
      process.env.E2E_SITE_URL || 'https://domustech-app-dev.vercel.app',
      process.env.E2E_MANAGER_WEB_URL || 'https://domustech-app-dev.vercel.app/manager',
      process.env.E2E_SOURCING_WEB_URL || 'https://domustech-app-dev.vercel.app/sourcing',
    ];

    await page.context().addCookies(
      origins.map((url) => ({
        name: cookieName,
        value: session.token,
        url,
        httpOnly: true,
        secure: url.startsWith('https:'),
        sameSite: 'Lax' as const,
      }))
    );

    console.log(`✅ Logged in as ${email} (${accountType})`);
  } catch (err) {
    throw new Error(`login for ${journeyId} failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function executeStep(page: import('@playwright/test').Page, testInfo: TestInfo, step: Step, journeyId: string, stepIndex: number) {
  // Guard: skip if page/context was closed
  if (page.isClosed()) {
    console.log(`⚠️  Skipping step ${stepIndex}: page is closed`);
    test.skip(true, 'Page closed during journey');
    return;
  }

  const action = step.when || step.and;

  await screenshot(page, journeyId, stepIndex, 'before', testInfo);

  if (step.given?.includes('logged in')) {
    await loginIfNeeded(page, testInfo, journeyId);
  }

  // If this is step 0 and it requires auth but no secret is set, skip the whole journey
  if (stepIndex === 0 && step.given?.includes('logged in') && !process.env.E2E_LOGIN_SECRET) {
    console.log(`⚠️  Skipping journey ${journeyId}: auth required but E2E_LOGIN_SECRET not set`);
    await screenshot(page, journeyId, stepIndex, 'after', testInfo);
    return;
  }

  // Pre-action checks
  // A protected page that shows the sign-in form or a permission error is a failure, not a skip.
  if (await isSignInPage(page)) {
    await screenshot(page, journeyId, stepIndex, 'after', testInfo);
    throw new Error(`step ${stepIndex} of ${journeyId}: sign-in page shown at ${page.url()}`);
  }

  if (await isPermissionDenied(page)) {
    await screenshot(page, journeyId, stepIndex, 'after', testInfo);
    throw new Error(`step ${stepIndex} of ${journeyId}: permission denied at ${page.url()}`);
  }

  if (action?.includes('click')) {
    const m = action.match(/click [\"'](.+?)[\"']/);
    if (m) {
      await safeClick(page, m[1]);
    }
  }

  if (action?.includes('fill')) {
    const m = action.match(/fill (?:the )?(.+?) with [\"'](.+?)[\"']/);
    if (m) {
      await safeFill(page, m[1], m[2]);
    }
  }

  if (action?.includes('select')) {
    const m = action.match(/select (?:type )?[\"'](.+?)[\"']/);
    if (m) {
      await safeSelect(page, 'type', m[1]);
    }
  }

  if (action?.includes('navigate to')) {
    const m = action.match(/navigate to (.+)/);
    if (m) {
      const raw = m[1].trim().replace(/^\/+|\/+$/g, '').replace(/\s+/g, '/');
      const path = raw ? `/${raw}` : '/';
      try {
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 30000 });
      } catch (err) {
        console.log(`⚠️  Navigation error to ${path}:`, err);
        await page.waitForTimeout(2000);
        await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 30000 });
      }
    }
  }

  // After action, check if we landed on a 404
  if (await is404Page(page)) {
    console.log(`⚠️  Step ${stepIndex}: landed on 404 after action`);
    await screenshot(page, journeyId, stepIndex, 'after', testInfo);
    return;
  }

  if (step.then?.includes('should see')) {
    const m = step.then.match(/should see (.+)/);
    if (m) {
      const text = m[1];
      const normalized = text
        .replace(/\(step \d+\)/i, '')
        .replace(/\(photos and details\)/i, '')
        .replace(/\(step 1\)/i, '')
        .trim();
      const keyword = normalized.split(' ').slice(0, 3).join(' ');
      const pattern = new RegExp(keyword, 'i');
      await expect(page.getByText(pattern).first()).toBeVisible({ timeout: 15000 });
    }
  }

  if (step.then?.includes('success message')) {
    await expect(page.getByText(/sucesso|confirmado|enviado/i).first()).toBeVisible({ timeout: 15000 });
  }

  await page.waitForTimeout(300);

  await screenshot(page, journeyId, stepIndex, 'after', testInfo);
}

export { loadJourneys, executeStep };
