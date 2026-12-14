import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'crypto';
import {
  amount, chargeCard, contractDetail, definition, form, history, leasingDates, panel, rentCharge,
} from './leasing-flow';
import { type Camera, type ManagerApi, brCompetence, brDate, brl, money } from './manager-support';

async function registerCharge(page: Page, competence: string, dueOn: string, value: string) {
  const charge = form(page, 'Cobrança manual');
  await charge.getByLabel('Competência').fill(competence);
  await charge.getByLabel('Vencimento').fill(dueOn);
  await charge.getByLabel('Valor').fill(value);
  await charge.getByRole('button', { name: 'Registrar' }).click();
}

/** Two rent charges: the overdue one of two months back and a small one of last month, reversed later. */
export async function chargesInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string) {
  const d = leasingDates();
  await registerCharge(page, d.first, `${d.second}-05`, '2.000,00');
  const first = chargeCard(page, 'aluguel', d.first);
  await expect(first).toContainText(`Vencimento: ${brDate(`${d.second}-05`)}`);
  await expect(first).toContainText(money('2.000,00'));
  await registerCharge(page, d.second, `${d.current}-05`, '100,00');
  await expect(chargeCard(page, 'aluguel', d.second)).toContainText(money('100,00'));
  const detail = await contractDetail(api, contractId);
  expect(rentCharge(detail, d.first).amount_cents).toBe('200000');
  expect(rentCharge(detail, d.second).amount_cents).toBe('10000');
  await cam.snap('charges registered');
}

/** Receipt of R$ 1.500,00 applying R$ 1.000,00, then R$ 300,00 more applied and R$ 200,00 refunded. */
export async function receiptAllocationRefundInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string) {
  const d = leasingDates();
  const before = await contractDetail(api, contractId);
  const first = rentCharge(before, d.first);
  const credit = definition(panel(page, 'Saldos'), 'Crédito do inquilino');
  const evidence = randomUUID();

  await test.step('receipt with one allocation', async () => {
    const receipt = form(page, 'Recebimento manual');
    await receipt.getByLabel('Data do recebimento').fill(d.today);
    await receipt.getByLabel('Valor').fill('1.500,00');
    await receipt.getByLabel('Evidência').fill(evidence);
    await receipt.getByRole('button', { name: 'Adicionar aplicação' }).click();
    const allocation = receipt.locator('select').last();
    await allocation.selectOption(first.id);
    await allocation.locator("xpath=following::input[@type='text'][1]").fill('1.000,00');
    await cam.snap('receipt filled');
    await receipt.getByRole('button', { name: 'Registrar' }).click();
    await expect(history(page, 'Recebimentos')).toContainText(evidence);
    await expect(credit).toHaveText(amount('500,00'));
    await expect(chargeCard(page, 'aluguel', d.first)).toContainText(/Aluguel: R\$\s?1\.000,00/);
    await cam.snap('receipt registered');
  });

  const receiptId = (await contractDetail(api, contractId)).receipts.find((r) => r.evidence_ref === evidence)!.id;
  await test.step('apply R$ 300,00 more of the credit', async () => {
    const allocation = form(page, 'Aplicação de recebimento');
    await allocation.getByRole('combobox', { name: 'Recebimento', exact: true }).selectOption(receiptId);
    await allocation.getByRole('combobox', { name: 'Cobrança', exact: true }).selectOption(first.id);
    await allocation.getByLabel('Valor').fill('300,00');
    await allocation.getByRole('button', { name: 'Registrar' }).click();
    await expect(credit).toHaveText(amount('200,00'));
    const applied = history(page, 'Aplicações').getByRole('listitem')
      .filter({ hasText: `Recebimento de ${brDate(d.today)} → Cobrança de aluguel ${brCompetence(d.first)}` });
    await expect(applied).toHaveCount(2);
    await expect(chargeCard(page, 'aluguel', d.first)).toContainText(/Aluguel: R\$\s?300,00/);
    expect((await contractDetail(api, contractId)).balance.open_charges[first.id]).toBe('70000');
    await cam.snap('allocation registered');
  });

  await test.step('refund the R$ 200,00 credit', async () => {
    const refundEvidence = randomUUID();
    const refund = form(page, 'Devolução');
    await refund.getByRole('combobox', { name: 'Recebimento', exact: true }).selectOption(receiptId);
    await refund.getByLabel('Valor').fill('200,00');
    await refund.getByLabel('Data da devolução').fill(d.today);
    await refund.getByLabel('Evidência').fill(refundEvidence);
    await refund.getByRole('button', { name: 'Registrar' }).click();
    await expect(history(page, 'Devoluções')).toContainText(refundEvidence);
    await expect(credit).toHaveText(amount('0,00'));
    await cam.snap('refund registered');
  });
}

/** Owner expense of R$ 150,00 and the reversal of last month's duplicated charge. */
export async function deductionAndReversalInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string) {
  const d = leasingDates();
  await test.step('owner deduction', async () => {
    const deduction = form(page, 'Dedução do locador');
    await deduction.getByRole('combobox', { name: 'Tipo de dedução', exact: true }).selectOption({ label: 'Despesa do locador' });
    await deduction.getByLabel('Competência').fill(d.first);
    await deduction.getByLabel('Data da despesa').fill(d.today);
    await deduction.getByLabel('Valor').fill('150,00');
    await deduction.getByLabel('Evidência').fill(randomUUID());
    await deduction.getByRole('button', { name: 'Registrar' }).click();
    await expect(history(page, 'Deduções')).toContainText(`Despesa do locador ${brCompetence(d.first)}`);
    await expect(history(page, 'Deduções')).toContainText(money('150,00'));
    await cam.snap('deduction registered');
  });
  await test.step('reverse the duplicated charge', async () => {
    const duplicated = rentCharge(await contractDetail(api, contractId), d.second);
    const reversal = form(page, 'Estorno');
    await reversal.getByRole('combobox', { name: 'Tipo de alvo', exact: true }).selectOption({ label: 'Cobrança' });
    await reversal.getByRole('combobox', { name: 'Alvo', exact: true }).selectOption(duplicated.id);
    await reversal.getByLabel('Data da correção').fill(d.today);
    await reversal.getByRole('combobox', { name: 'Motivo', exact: true }).selectOption({ label: 'Duplicado' });
    await reversal.getByLabel('Evidência').fill(randomUUID());
    await reversal.getByRole('button', { name: 'Registrar' }).click();
    await expect(history(page, 'Estornos')).toContainText(`Cobrança ${duplicated.id} (Duplicado)`);
    await expect(chargeCard(page, 'aluguel', d.second)).toContainText('Estornada');
    expect((await contractDetail(api, contractId)).reversals.map((r) => r.target_id)).toEqual([duplicated.id]);
    await cam.snap('charge reversed');
  });
}

interface Quote { base_cents: string; fine_cents: string; interest_cents: string }

/** Late fine and interest of the overdue charge, quoted on screen as the API quotes them, then charged. */
export async function lateFeeInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string) {
  const d = leasingDates();
  const overdue = rentCharge(await contractDetail(api, contractId), d.first);
  const card = chargeCard(page, 'aluguel', d.first);
  await card.getByRole('button', { name: 'Cobrar multa e juros' }).click();
  const dialog = card.getByRole('dialog');
  const quote = (await api.get<Quote>(`leasing/contracts/${contractId}/late-fee-quote?charge_id=${overdue.id}&as_of=${d.today}`)).body;
  // Base "Total da cobrança": the whole R$ 2.000,00 was open on the due date; the fine is 10% of it.
  expect(quote).toMatchObject({ base_cents: '200000', fine_cents: '20000' });
  expect(Number(quote.interest_cents)).toBeGreaterThan(0);
  await expect(definition(dialog, 'Base em atraso')).toHaveText(brl(quote.base_cents));
  await expect(definition(dialog, 'Multa por atraso')).toHaveText(brl(quote.fine_cents));
  await expect(definition(dialog, 'Juros de mora')).toHaveText(brl(quote.interest_cents));
  await cam.snap('late fee quote');
  await dialog.getByRole('button', { name: 'Confirmar cobrança' }).click();
  const fee = chargeCard(page, 'multa e juros', d.first);
  await expect(fee).toContainText('Multa por atraso');
  await expect(fee).toContainText(`Total: ${brl(BigInt(quote.fine_cents) + BigInt(quote.interest_cents))}`);
  await cam.snap('late fee charged');
}

/**
 * Closes the statement: R$ 1.300,00 of rent received, less the automatic 10% fee (R$ 130,00) and the owner expense
 * (R$ 150,00), leaves R$ 1.020,00 for the owner. Opens the statement page, then pays the owner out.
 */
export async function statementAndPayoutInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string) {
  const d = leasingDates();
  const close = panel(page, 'Fechamento de extrato');
  await expect(close.getByText(/^Saldo final: R\$\s?1\.020,00$/)).toBeVisible();
  const preview = (await api.get<{ through_sequence: number; final_balance_cents: string }>(
    `leasing/contracts/${contractId}/statement-preview`)).body;
  expect(preview.final_balance_cents).toBe('102000');
  await expect(close.getByText(`Sequência final: ${preview.through_sequence}`, { exact: true })).toBeVisible();
  await close.getByLabel('Competência').fill(d.first);
  await close.getByLabel('Sequência final').fill(String(preview.through_sequence));
  await cam.snap('statement close filled');
  await close.getByRole('button', { name: 'Fechar extrato' }).click();
  const link = close.getByRole('link', { name: new RegExp(`^1 \\(${brCompetence(d.first).replace('/', '\\/')}\\): R\\$\\s?1\\.020,00$`) });
  await expect(link).toBeVisible();
  await expect(definition(panel(page, 'Saldos'), 'Último extrato fechado')).toHaveText(`Extrato nº 1 de ${brCompetence(d.first)}`);
  await cam.snap('statement closed');

  await test.step('statement page', async () => {
    await link.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Detalhe do extrato');
    await expect(page.getByText(`Contrato: ${contractId}`)).toBeVisible();
    await expect(page.getByText('Taxa de administração (automática)')).toBeVisible();
    await expect(definition(page, 'Saldo final')).toHaveText(amount('1.020,00'));
    await page.evaluate(() => {
      const w = window as unknown as { __prints: number; print: () => void };
      w.__prints = 0;
      w.print = () => { w.__prints++; };
    });
    await page.getByRole('button', { name: 'Imprimir extrato' }).click();
    expect(await page.evaluate(() => (window as unknown as { __prints: number }).__prints)).toBe(1);
    await cam.snap('statement page');
    await page.getByRole('link', { name: 'Voltar ao contrato' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Detalhe do contrato');
  });

  await test.step('pay the owner out', async () => {
    const statementId = (await contractDetail(api, contractId)).statements[0].id;
    const payout = form(page, 'Repasse');
    await expect(payout).toContainText(/Disponível para repasse: R\$\s?1\.020,00/);
    await payout.getByRole('combobox', { name: 'Extrato', exact: true }).selectOption(statementId);
    await payout.getByLabel('Data do pagamento').fill(d.today);
    await payout.getByLabel('Valor').fill('1.020,00');
    await payout.getByLabel('Evidência').fill(randomUUID());
    await cam.snap('payout filled');
    page.once('dialog', (dialog) => void dialog.accept());
    await payout.getByRole('button', { name: 'Registrar repasse realizado' }).click();
    await expect(definition(panel(page, 'Saldos'), 'Disponível para repasse')).toHaveText(amount('0,00'));
    expect((await contractDetail(api, contractId)).payouts.map((p) => p.amount_cents)).toEqual(['102000']);
    await cam.snap('payout registered');
  });
}
