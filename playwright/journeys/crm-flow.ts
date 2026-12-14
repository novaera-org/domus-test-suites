import { expect, type Page } from '@playwright/test';
import { type Camera, type ManagerApi, m, runId } from './manager-support';

/** Privacy notice version of the dev CRM policy (crm.policies.notice_version). */
const noticeVersion = process.env.E2E_CRM_NOTICE_VERSION?.trim() || 'dev-provisoria-1';
const zone = 'America/Sao_Paulo';

export const addMinutes = (date: Date, minutes: number): Date => new Date(date.getTime() + minutes * 60_000);

/** `YYYY-MM-DDTHH:mm` in São Paulo, for <input type="datetime-local">. */
export function localDateTime(date: Date): string {
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date)) parts[p.type] = p.value;
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** "14/12/2026, 10:30": how the CRM shows a time (São Paulo, pt-BR, short). */
export function shownTime(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: zone }).format(date);
}

/** A future 30-minute slot spread over the next days, so runs do not collide on the broker's agenda. */
export function futureSlot(daysAhead = 2): Date {
  const start = new Date();
  start.setUTCMinutes(0, 0, 0);
  const slots = Math.floor(Math.random() * 4 * 24 * 2);
  return addMinutes(start, daysAhead * 24 * 60 + slots * 30);
}

export async function leadStage(api: ManagerApi, id: string): Promise<string> {
  return (await api.get<{ stage: string }>(`crm/leads/${id}`)).body.stage;
}

export interface CreatedLead { id: string; name: string; email: string }

/** Creates a lead through /crm/leads/new and lands on its detail page (h1 = the lead's name). */
export async function createLeadInUi(page: Page, cam: Camera, name: string, links?: { partyId?: string; propertyId?: string }) {
  await cam.open(`new lead form ${links ? 'linked' : 'plain'}`, `${m}/crm/leads/new`, 'Novo atendimento');
  const email = `lead-${runId}-${Date.now()}@e2e.domustech.test`;
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('E-mail', { exact: true }).fill(email);
  await page.getByLabel('Intenção').fill(`${name}: quer alugar em Guarulhos`);
  await page.getByLabel('Canal de origem').selectOption('manual');
  if (links?.partyId) await page.getByRole('combobox', { name: /^Parte/ }).selectOption(links.partyId);
  if (links?.propertyId) await page.getByRole('combobox', { name: /^Imóvel/ }).selectOption(links.propertyId);
  await page.getByLabel('Base legal').fill('consent');
  await page.getByLabel('Evidência de processamento').fill(`[E2E] ${runId} consentimento registrado pelo teste`);
  await page.getByLabel('Versão do aviso').fill(noticeVersion);
  await cam.snap('new lead filled');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page).toHaveURL(/\/crm\/leads\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await cam.snap('lead created');
  return { id: page.url().split('/').pop()!, name, email } satisfies CreatedLead;
}

/** Moves the lead to a stage with the stage form and waits for the API and the form reset. */
export async function applyStage(page: Page, api: ManagerApi, leadId: string, stageLabel: string, stage: string, reason?: string) {
  const form = page.locator('form', { has: page.getByLabel('Etapa destino') });
  await form.getByLabel('Etapa destino').selectOption({ label: stageLabel });
  if (reason) await form.getByLabel('Motivo').fill(reason);
  await form.getByRole('button', { name: 'Aplicar' }).click();
  await expect.poll(() => leadStage(api, leadId), { message: `lead stage → ${stage}` }).toBe(stage);
  // The form resets only after the page refetched the lead; until then its revision is stale.
  await expect(form.getByLabel('Etapa destino')).toHaveValue('');
}
