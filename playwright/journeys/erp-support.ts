import { expect } from '@playwright/test';
import { randomUUID } from 'crypto';
import type { ManagerApi } from './manager-support';

// The ERP journey runs in the dev tenant "e2e-erp", which exists for ERP tests: its chart of accounts and its
// closed periods belong to the tests. Money is booked in a month of its own, reserved by a marker account
// `9.YYYYMM` (the same protocol as the workspace ERP fixture), so the report deltas are exact.

export const erpTenant = 'e2e-erp';

export interface Account { id: string; code: string; name: string; type: string; status: string; revision: number }
export interface Line { account_id: string; kind: string; amount_cents: number }
export interface Invoice {
  id: string; party_name: string; direction: string; status: string; paid_cents: number;
  amount_cents: number; account_id: string; party_id: string; revision: number; description: string;
}
export interface Entry { id: string; reference: string; reference_type: string; posted_at: string; lines: Line[] }

export const marker = /^9\.(\d{4})(\d{2})$/;

/** Reserves the first free month from 2100-01 on by creating its marker account; returns YYYY-MM and its bounds. */
export async function reserveMonth(api: ManagerApi, tag: string) {
  const occupied = new Set((await api.get<Account[]>('erp/accounts')).body.map((a) => a.code));
  for (let offset = 0; offset < 12 * 100; offset++) {
    const year = 2100 + Math.floor(offset / 12);
    const month = String((offset % 12) + 1).padStart(2, '0');
    const code = `9.${year}${month}`;
    if (occupied.has(code)) continue;
    const answer = await api.post('erp/accounts', { code, name: tag, type: 'equity', accepts_entries: false }, { expect: [201, 409] });
    if (answer.status === 409) continue; // another run took it first
    const reserved = `${year}-${month}`;
    const to = new Date(Date.UTC(year, Number(month), 0)).toISOString().slice(0, 10);
    const invoices = await api.get<{ items: unknown[] }>(`erp/invoices?due_from=${reserved}-01&due_to=${to}&limit=1`);
    expect(invoices.body.items, `invoices already due in the reserved month ${reserved}`).toEqual([]);
    return { month: reserved, from: `${reserved}-01`, to, date: `${reserved}-15` };
  }
  throw new Error('no free ERP month between 2100 and 2199');
}

/** The most recent month the tenant closed (a `period_close` journal entry), among the reserved months before `before`. */
export async function closedMonthBefore(api: ManagerApi, before: string): Promise<string> {
  const months = (await api.get<Account[]>('erp/accounts')).body
    .map((a) => a.code.match(marker)).filter((m): m is RegExpMatchArray => m !== null)
    .map((m) => `${m[1]}-${m[2]}`).filter((month) => month < before).sort().reverse();
  for (const month of months) {
    const entries = (await api.get<{ items: Entry[] }>(`erp/journal-entries?reference=${month}`)).body.items;
    if (entries.some((e) => e.reference_type === 'period_close')) return month;
  }
  throw new Error(`the ${erpTenant} tenant has no closed period before ${before}: the close only runs from the admin CLI`);
}

export async function postingAccount(api: ManagerApi, code: string, name: string, type: string): Promise<Account> {
  const payload = { code, name, type, accepts_entries: true };
  const { body } = await api.post<Account>('erp/accounts', payload, { expect: 201 });
  expect((await api.get<Account>(`erp/accounts/${body.id}`)).body).toMatchObject({ ...payload, id: body.id, status: 'active' });
  return body;
}

export function legs(debit: string, credit: string, cents: number): Line[] {
  return [{ account_id: debit, kind: 'debit', amount_cents: cents }, { account_id: credit, kind: 'credit', amount_cents: cents }];
}

/** The journal entries of one reference, each checked for its type, date and lines. */
export async function expectEntries(api: ManagerApi, reference: string, type: string, date: string, lines: Line[][]) {
  const { items } = (await api.get<{ items: Entry[] }>(`erp/journal-entries?reference=${encodeURIComponent(reference)}`)).body;
  expect(items, `journal entries of ${reference}`).toHaveLength(lines.length);
  const shapes = items.map((e) => ({
    type: e.reference_type, date: e.posted_at.slice(0, 10),
    lines: e.lines.map((l) => `${l.kind}:${l.account_id}:${l.amount_cents}`).sort(),
  }));
  const wanted = lines.map((ls) => ({ type, date, lines: ls.map((l) => `${l.kind}:${l.account_id}:${l.amount_cents}`).sort() }));
  expect(shapes).toEqual(expect.arrayContaining(wanted));
}

export async function newInvoice(api: ManagerApi, account: Account, due: string, input: { name: string; direction: string; cents: number }) {
  const party = (await api.post<{ id: string; name: string }>('parties', { kind: 'client', name: input.name }, { expect: 201 })).body;
  return (await api.post<Invoice>('erp/invoices', {
    account_id: account.id, party_id: party.id, party_name: input.name, direction: input.direction, due_date: due,
    amount_cents: input.cents, reference: randomUUID(), reference_type: 'manual', description: input.name,
  }, { expect: 201 })).body;
}
