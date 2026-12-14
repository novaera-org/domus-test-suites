import { expect, test, type Page } from '@playwright/test';
import { addMinutes, applyStage, createLeadInUi, futureSlot, leadStage, localDateTime, shownTime } from './crm-flow';
import { type Camera, type ManagerApi, camera, escapeRegExp, label, m, runId, signIn, web } from './manager-support';

// The CRM of the Manager through its screens: a lead from creation to won (assignment, history, task, visit and
// the agenda, stages, proposal sent and accepted), a lead lost with a reason, the lead list and the team.
// Leads, tasks, visits and proposals have no delete: they stay in dev, named "[E2E] <run>".

async function historyTaskVisit(page: Page, cam: Camera, api: ManagerApi, leadId: string, propertyTitle: string) {
  await page.getByRole('button', { name: 'Histórico', exact: true }).click();
  const note = `[E2E] ${runId} primeira ligação`;
  await page.getByLabel('Tipo').selectOption('call');
  await page.getByLabel('Conteúdo').fill(note);
  await page.getByRole('button', { name: 'Adicionar', exact: true }).click();
  await expect(page.getByText(note)).toBeVisible();
  await expect(page.getByLabel('Conteúdo')).toHaveValue('');
  await cam.snap('interaction added');

  await page.getByRole('button', { name: 'Tarefas', exact: true }).click();
  const taskTitle = label('Enviar documentos');
  await page.getByLabel('Título').fill(taskTitle);
  await page.getByLabel('Prazo').fill(localDateTime(addMinutes(new Date(), 24 * 60)));
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page.getByLabel('Título')).toHaveValue('');
  const task = page.getByText(taskTitle, { exact: true }).locator('xpath=ancestor::div[2]');
  await expect(task).toContainText('Aberta');
  await cam.snap('task created');
  const refetched = page.waitForResponse((r) => r.request().method() === 'GET' && new RegExp(`/crm/leads/${leadId}$`).test(r.url()));
  await task.getByRole('button', { name: 'Concluir' }).click();
  await expect(task).not.toContainText('Aberta');
  await refetched;
  await cam.snap('task done');

  await page.getByRole('button', { name: 'Visitas', exact: true }).click();
  await expect(page.getByText(/Imóvel vinculado:/)).toBeVisible();
  const start = futureSlot();
  await page.getByLabel('Início', { exact: true }).fill(localDateTime(start));
  await page.getByLabel('Fim', { exact: true }).fill(localDateTime(addMinutes(start, 30)));
  await page.getByLabel('Fuso horário').fill('America/Sao_Paulo');
  await page.getByRole('button', { name: 'Agendar', exact: true }).click();
  await expect(page.getByText('Agendada').first()).toBeVisible();
  await expect(page.getByText(`${shownTime(start)} - ${shownTime(addMinutes(start, 30))}`, { exact: true })).toBeVisible();
  await cam.snap('visit scheduled');

  await cam.open('agenda', `${m}/crm/agenda`, 'Minha agenda');
  await page.getByLabel('Tipo').selectOption({ label: 'Visita' });
  // The agenda pages 25 items at a time and dev keeps earlier runs' visits: narrow the window to this visit's slot.
  await page.getByLabel('De', { exact: true }).fill(localDateTime(addMinutes(start, -30)));
  await page.getByLabel('Até', { exact: true }).fill(localDateTime(addMinutes(start, 60)));
  await expect(page.getByRole('link').filter({ hasText: propertyTitle }).first()).toBeVisible();
  await expect(page.getByText(shownTime(start), { exact: true }).first()).toBeVisible();
  await cam.snap('agenda with the visit');
  expect(await leadStage(api, leadId)).toBe('new');
}

async function proposalAndWin(page: Page, cam: Camera, api: ManagerApi, leadId: string) {
  await applyStage(page, api, leadId, 'Contatado', 'contacted');
  await applyStage(page, api, leadId, 'Qualificado', 'qualified');
  await applyStage(page, api, leadId, 'Em negociação', 'negotiating');
  await cam.snap('lead negotiating');

  await page.getByRole('button', { name: 'Propostas', exact: true }).click();
  const proposal = page.locator('form', { has: page.getByRole('button', { name: 'Criar versão' }) });
  await proposal.getByLabel('Valor').fill('2.300,00');
  await proposal.getByLabel('Válido até').fill(localDateTime(addMinutes(new Date(), 7 * 24 * 60)));
  await proposal.getByLabel('Condições').fill(`[E2E] ${runId} aluguel com caução`);
  await proposal.getByRole('button', { name: 'Criar versão' }).click();
  await expect(page.getByText('v1', { exact: true })).toBeVisible();
  await expect(page.getByText('Rascunho', { exact: true }).first()).toBeVisible();
  await cam.snap('proposal draft');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Enviada', { exact: true }).first()).toBeVisible();
  page.once('dialog', (dialog) => void dialog.accept(`[E2E] ${runId} aceite por e-mail`));
  await page.getByRole('button', { name: 'Aceitar', exact: true }).click();
  await expect(page.getByText('Aceita', { exact: true }).first()).toBeVisible();
  await cam.snap('proposal accepted');

  const stageForm = page.locator('form', { has: page.getByLabel('Etapa destino') });
  await stageForm.getByLabel('Etapa destino').selectOption({ label: 'Ganho' });
  await expect(stageForm.getByLabel('Versão aceita')).toHaveValue(/[0-9a-f-]{36}/);
  await stageForm.getByRole('button', { name: 'Aplicar' }).click();
  await expect.poll(() => leadStage(api, leadId)).toBe('won');
  // Closing the lead cancels its future visits.
  await page.getByRole('button', { name: 'Visitas', exact: true }).click();
  await expect(page.getByText('Cancelada', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancelar', exact: true })).toHaveCount(0);
  await cam.snap('lead won');
}

test.describe('CRM Journey', () => {
  test('a lead from creation to won, a lead lost, the list and the team', async ({ page }) => {
    test.setTimeout(420_000);
    const { api, userId } = await signIn(page);
    const cam = camera(page, 'crm');
    const client = (await api.post<{ id: string }>('parties', { kind: 'client', name: label('Cliente CRM') }, { expect: 201 })).body;
    const propertyTitle = label('Imóvel CRM');
    const property = (await api.post<{ id: string }>('properties',
      { title: propertyTitle, city: 'Guarulhos', neighborhood: 'Centro' }, { expect: 201 })).body;

    await cam.open('leads', `${m}/crm/leads`, 'Atendimentos');
    const lead = await createLeadInUi(page, cam, label('Atendimento ganho'), { partyId: client.id, propertyId: property.id });
    await test.step('the API stored the lead as typed', async () => {
      expect((await api.get(`crm/leads/${lead.id}`)).body).toMatchObject({
        display_name: lead.name, email: lead.email.toLowerCase(), intent: `${lead.name}: quer alugar em Guarulhos`, stage: 'new',
      });
    });

    await test.step('assign the lead', async () => {
      const assign = page.locator('form', { has: page.getByRole('button', { name: 'Atribuir' }) });
      await assign.getByLabel('Responsável').selectOption(userId);
      await assign.getByLabel('Motivo').fill('[E2E] atribuição');
      await assign.getByRole('button', { name: 'Atribuir' }).click();
      await expect(page.getByText(`Responsável: ${userId}`)).toBeVisible();
      await cam.snap('lead assigned');
    });
    await test.step('history, task, visit and agenda', () => historyTaskVisit(page, cam, api, lead.id, propertyTitle));
    await page.goto(`${web}/crm/leads/${lead.id}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(lead.name);
    await test.step('stages, proposal and won', () => proposalAndWin(page, cam, api, lead.id));

    await test.step('a lead lost with a reason', async () => {
      const lost = await createLeadInUi(page, cam, label('Atendimento perdido'));
      await applyStage(page, api, lost.id, 'Perdido', 'lost', '[E2E] cliente desistiu');
      const timeline = (await api.get<{ items: { type: string; action?: string }[] }>(`crm/leads/${lost.id}/timeline`)).body;
      expect(timeline.items.some((item) => item.type === 'event' && item.action === 'stage_changed')).toBe(true);
      await cam.snap('lead lost');
    });

    await test.step('the list shows the run’s leads with their stages', async () => {
      await cam.open('leads at the end', `${m}/crm/leads`, 'Atendimentos');
      const row = page.getByRole('link', { name: new RegExp(escapeRegExp(lead.name)) });
      await expect(row).toBeVisible();
      await expect(row).toContainText('Ganho');
      await cam.snap('leads listed');
    });

    await test.step('team', async () => {
      await cam.open('team', `${m}/crm/team`, 'Equipe');
      await expect(page.getByRole('heading', { name: 'Adicionar membro' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Desativar' }).first()).toBeVisible();
      await cam.snap('team members');
    });
  });
});
