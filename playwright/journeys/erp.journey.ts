import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'crypto';
import {
  type Account, type Invoice, closedMonthBefore, erpTenant, expectEntries, legs, newInvoice, postingAccount, reserveMonth,
} from './erp-support';
import { type Camera, type ManagerApi, brl, camera, label, m, pageAlerts, signIn } from './manager-support';

// The ERP of the Manager: chart of accounts, journal, invoices (settled on the "Faturas" screen, in full and in
// parts), the reports that must move by exactly what was booked, and a settlement refused in a closed period.

const card = (page: Page, invoice: Invoice) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name: invoice.party_name, exact: true }) });

const dd = (scope: ReturnType<typeof card>, term: string) =>
  scope.locator('dt', { hasText: new RegExp(`^${term}$`) }).locator('xpath=following-sibling::dd[1]');

async function fillSettlement(page: Page, invoice: Invoice, cents: number, date: string) {
  const c = card(page, invoice);
  await c.locator('[name="amount"]').fill((cents / 100).toFixed(2).replace('.', ','));
  await c.locator('[name="date"]').fill(date);
  await c.locator('[name="evidence"]').fill(randomUUID());
  await c.getByRole('button', { name: invoice.direction === 'payable' ? 'Pagar' : 'Receber' }).click();
}

/** Settles `cents` of the invoice on screen and checks the card the reload shows. */
async function settle(page: Page, cam: Camera, invoice: Invoice, cents: number, date: string, paidBefore = 0) {
  await fillSettlement(page, invoice, cents, date);
  const c = card(page, invoice);
  await expect(c.getByRole('status')).toHaveText('Liquidação registrada.');
  const paid = paidBefore + cents;
  const full = paid === invoice.amount_cents;
  const direction = invoice.direction === 'payable' ? 'A pagar' : 'A receber';
  await expect(c.getByText(`${direction} · ${full ? 'Paga' : 'Em aberto'}`, { exact: true })).toBeVisible();
  await expect(dd(c, 'Valor liquidado')).toHaveText(brl(paid).replace(' ', ' '));
  await expect(dd(c, 'Saldo restante')).toHaveText(brl(invoice.amount_cents - paid).replace(' ', ' '));
  await expect(c.locator('form')).toHaveCount(full ? 0 : 1);
  await cam.snap(`${invoice.direction} settled ${paid}`);
}

async function chart(api: ManagerApi, suffix: string, tag: string) {
  const all = (await api.get<Account[]>('erp/accounts')).body;
  const cash = all.find((a) => a.code === '1.01.001');
  expect(cash, 'seeded cash account 1.01.001').toBeTruthy();
  const revenue = await postingAccount(api, `4.01.${suffix}`, `${tag} receita manual`, 'revenue');
  const receipt = await postingAccount(api, `4.02.${suffix}`, `${tag} receita de faturas`, 'revenue');
  const expense = await postingAccount(api, `5.01.${suffix}`, `${tag} despesa`, 'expense');
  // Rename through PATCH (full replace with the expected revision).
  const renamed = (await api.patch<Account>(`erp/accounts/${expense.id}`, {
    code: expense.code, name: `${tag} despesa operacional`, type: 'expense', status: 'active', accepts_entries: true,
    expected_version: expense.revision,
  })).body;
  expect(renamed).toMatchObject({ name: `${tag} despesa operacional`, revision: expense.revision + 1 });
  const refused = await api.post('erp/accounts', { code: 'x.1', name: tag, type: 'asset', accepts_entries: true }, { expect: 400 });
  expect(refused.status).toBe(400);
  return { cash: cash!.id, revenue, receipt, expense };
}

test.describe('ERP Journey', () => {
  test('accounts, journal, invoice settlement, reports and the closed period', async ({ page }) => {
    test.setTimeout(420_000);
    const { api } = await signIn(page, erpTenant);
    const cam = camera(page, 'erp');
    const tenant = (await api.get<{ status: string; modules: string[] }>('tenants/me')).body;
    expect(tenant.status).toBe('active');
    expect(tenant.modules).toEqual(expect.arrayContaining(['manager', 'erp']));
    const tag = label('ERP');
    const { month, from, to, date } = await reserveMonth(api, tag);
    const suffix = month.replace('-', '');
    const statementPath = `erp/reports/cash-flow?format=statement&from=${from}&to=${to}`;
    const opening = (await api.get<{ opening_balance_cents: number }>(statementPath)).body.opening_balance_cents;
    const a = await test.step('chart of accounts', () => chart(api, suffix, tag));

    await test.step('journal: a balanced entry is booked, an unbalanced one refused', async () => {
      const reference = randomUUID();
      const manual = legs(a.cash, a.revenue.id, 10000);
      const created = (await api.post<{ id: string }>('erp/journal-entries',
        { reference, reference_type: 'manual', description: tag, posted_at: date, lines: manual }, { expect: 201 })).body;
      expect((await api.get(`erp/journal-entries/${created.id}`)).body).toMatchObject({ id: created.id, reference });
      await expectEntries(api, reference, 'manual', date, [manual]);
      const unbalanced = [manual[0], { ...manual[1], amount_cents: 9999 }];
      await api.post('erp/journal-entries',
        { reference: randomUUID(), reference_type: 'manual', description: tag, posted_at: date, lines: unbalanced }, { expect: 400 });
      // An inactive account takes no entry.
      const unused = await postingAccount(api, `5.09.${suffix}`, `${tag} sem uso`, 'expense');
      await api.call('DELETE', `erp/accounts/${unused.id}`, { expect: 204 });
      expect((await api.get<Account>(`erp/accounts/${unused.id}`)).body.status).toBe('inactive');
      const closed = await api.post<{ error: string }>('erp/journal-entries', { reference: randomUUID(), reference_type: 'manual',
        description: tag, posted_at: date, lines: legs(a.cash, unused.id, 100) }, { expect: 409 });
      expect(closed.body.error).toBe('conflict');
    });

    const pay = await newInvoice(api, a.expense, date, { name: `${tag} fornecedor`, direction: 'payable', cents: 2500 });
    const receive = await newInvoice(api, a.receipt, date, { name: `${tag} cliente`, direction: 'receivable', cents: 4000 });
    let parts = await newInvoice(api, a.expense, date, { name: `${tag} fornecedor parcelado`, direction: 'payable', cents: 2000 });

    await test.step('an invoice is read and edited through the API', async () => {
      expect((await api.get<Invoice>(`erp/invoices/${pay.id}`)).body).toEqual(pay);
      const revision = parts.revision;
      parts = (await api.patch<Invoice>(`erp/invoices/${parts.id}`, {
        direction: 'payable', account_id: a.expense.id, party_id: parts.party_id, party_name: parts.party_name, due_date: date,
        amount_cents: 3000, description: `${parts.party_name} (editada)`, expected_version: parts.revision,
      })).body;
      expect(parts).toMatchObject({ amount_cents: 3000, status: 'draft', revision: revision + 1 });
    });

    await test.step('invoices screen: settle in full, refuse too much, settle in two parts', async () => {
      await cam.open('invoices', `${m}/erp/invoices`, 'Faturas');
      for (const invoice of [pay, receive, parts]) {
        await expect(card(page, invoice).getByText(
          `${invoice.direction === 'payable' ? 'A pagar' : 'A receber'} · Rascunho`, { exact: true })).toBeVisible();
      }
      await settle(page, cam, pay, 2500, date);
      await settle(page, cam, receive, 4000, date);
      await fillSettlement(page, parts, 3001, date);
      await expect(card(page, parts).getByRole('alert')).toHaveText(
        'Confira o valor, a data do lançamento e a referência do comprovante.');
      await cam.snap('settlement above the balance refused');
      await settle(page, cam, parts, 1000, date);
      await settle(page, cam, parts, 2000, date, 1000);
      for (const invoice of [pay, receive, parts]) {
        expect((await api.get<Invoice>(`erp/invoices/${invoice.id}`)).body)
          .toMatchObject({ status: 'paid', paid_cents: invoice.amount_cents });
      }
    });

    await test.step('every settlement was booked in the journal', async () => {
      await expectEntries(api, pay.id, 'invoice_payment', date, [legs(a.expense.id, a.cash, 2500)]);
      await expectEntries(api, receive.id, 'invoice_receipt', date, [legs(a.cash, a.receipt.id, 4000)]);
      await expectEntries(api, parts.id, 'invoice_payment', date,
        [legs(a.expense.id, a.cash, 1000), legs(a.expense.id, a.cash, 2000)]);
    });

    await test.step('reports move by exactly what was booked', async () => {
      expect((await api.get(statementPath)).body).toMatchObject({
        from_date: from, to_date: to, operating: { inflows_cents: 14000, outflows_cents: 5500 },
        opening_balance_cents: opening, closing_balance_cents: opening + 8500, net_change_cents: 8500,
      });
      const dre = (await api.get(`erp/reports/dre?from=${from}&to=${to}`)).body;
      for (const [account_code, amount_cents] of [[a.revenue.code, 10000], [a.receipt.code, 4000], [a.expense.code, -5500]]) {
        expect(dre).toContainEqual(expect.objectContaining({ account_code, amount_cents }));
      }
      const balance = (await api.get(`erp/reports/balance-sheet?as_of=${to}`)).body;
      expect(balance).toContainEqual(expect.objectContaining({ account_code: '1.01.001', amount_cents: opening + 8500 }));
      expect((await api.get('erp/reports/owner-pass-through')).body).toEqual([]);
    });

    await test.step('a settlement dated in a closed period is refused', async () => {
      const closed = await closedMonthBefore(api, month);
      const blocked = await newInvoice(api, a.expense, `${closed}-15`, { name: `${tag} período fechado`, direction: 'payable', cents: 1500 });
      await page.reload();
      await fillSettlement(page, blocked, 1500, `${closed}-15`);
      await expect(card(page, blocked).getByRole('alert')).toHaveText(
        'Conflito na liquidação. Confira a fatura atual antes de tentar novamente.');
      await expect(pageAlerts(page)).toHaveCount(1);
      await cam.snap('closed period settlement refused');
      expect((await api.get<Invoice>(`erp/invoices/${blocked.id}`)).body).toEqual(blocked);
      expect((await api.get<{ items: unknown[] }>(`erp/journal-entries?reference=${blocked.id}`)).body.items).toEqual([]);
    });

    await test.step('the invoices screen pages as the API does', async () => {
      const first = (await api.get<{ items: Invoice[]; next_cursor?: string }>('erp/invoices')).body;
      await page.reload();
      await expect(page.getByRole('article')).toHaveCount(first.items.length);
      await expect(page.getByRole('article').first().getByRole('heading')).toHaveText(first.items[0].party_name);
      const next = page.getByRole('button', { name: 'Próxima página' });
      await expect(next).toHaveCount(first.next_cursor ? 1 : 0);
      if (first.next_cursor) {
        await next.click();
        await expect(page.getByRole('button', { name: 'Página anterior' })).toBeVisible();
        await expect(page.getByRole('heading', { name: first.items[0].party_name, exact: true })).toHaveCount(0);
        await cam.snap('invoices second page');
      }
    });
  });
});
