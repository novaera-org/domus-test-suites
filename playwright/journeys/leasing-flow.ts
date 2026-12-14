import { expect, type Locator, type Page } from '@playwright/test';
import { type ManagerApi, escapeRegExp, label, localDate, competenceBack, runId } from './manager-support';

/** The records a leasing journey works on, created through the Manager API (the UI flow is in manager-cadastros). */
export interface LeasingFixture {
  ownerId: string; owner: string; guarantorEmail: string;
  renterId: string; renter: string;
  guarantorId: string; guarantor: string;
  propertyId: string; property: string;
}

export async function createLeasingFixture(api: ManagerApi, tag: string): Promise<LeasingFixture> {
  const names = {
    owner: label(`Locadora ${tag}`), renter: label(`Inquilino ${tag}`),
    guarantor: label(`Fiador ${tag}`), property: label(`Imóvel ${tag}`),
  };
  const party = async (kind: string, name: string, email?: string) =>
    (await api.post<{ id: string }>('parties', { kind, name, ...(email ? { email } : {}) }, { expect: 201 })).body.id;
  const ownerId = await party('owner', names.owner);
  const renterId = await party('renter', names.renter);
  // A client's name is sealed, so the guarantor search finds a client by e-mail, not by name.
  const guarantorEmail = `fiador-${tag}-${runId}@e2e.domustech.test`.toLowerCase();
  const guarantorId = await party('client', names.guarantor, guarantorEmail);
  await api.put(`parties/${guarantorId}/details`,
    { roles: ['client', 'guarantor'], person_type: '', tax_id: '', contacts: [] }, { expect: 204 });
  const propertyId = (await api.post<{ id: string }>('properties',
    { title: names.property, city: 'Guarulhos', neighborhood: 'Centro', owner_party_id: ownerId }, { expect: 201 })).body.id;
  return { ownerId, renterId, guarantorId, propertyId, guarantorEmail, ...names };
}

export interface Charge { id: string; competence: string; kind?: string; amount_cents: string; due_on: string }
export interface ContractDetail {
  contract: { id: string; version: number; status: string; owner_subject_id: string };
  balance: { tenant_credit_cents: string; available_to_payout_cents: string; open_charges: Record<string, string> };
  charges: Charge[]; receipts: { id: string; evidence_ref: string }[]; statements: { id: string; number: number }[];
  payouts: { id: string; amount_cents: string }[]; reversals: { target_id: string }[];
}

export async function contractDetail(api: ManagerApi, id: string): Promise<ContractDetail> {
  return (await api.get<ContractDetail>(`leasing/contracts/${id}`)).body;
}

/** The rent charge of one competence (late-fee charges excluded). */
export function rentCharge(detail: ContractDetail, competence: string): Charge {
  const found = detail.charges.filter((c) => (c.kind ?? 'rent') === 'rent' && c.competence === competence);
  expect(found, `rent charges of ${competence}`).toHaveLength(1);
  return found[0];
}

/** A form of the contract page, found by its h2. */
export function form(page: Page, heading: string): Locator {
  return page.locator('form', { has: page.getByRole('heading', { name: heading, exact: true }) });
}

/** A panel (section or div) of the contract page, found by its h2. */
export function panel(page: Page, heading: string): Locator {
  return page.getByRole('heading', { name: heading, exact: true, level: 2 }).locator('xpath=..');
}

/** One list of the "Histórico" panel (Recebimentos, Aplicações, Devoluções, Deduções, Estornos). */
export function history(page: Page, title: string): Locator {
  return page.getByRole('heading', { name: title, exact: true, level: 3 }).locator('xpath=..');
}

/** The value next to a term of a definition list (the balances and contract fields). */
export function definition(scope: Page | Locator, term: string): Locator {
  return scope.locator('dt', { hasText: new RegExp(`^${escapeRegExp(term)}$`) }).locator('xpath=following-sibling::dd[1]');
}

/** A money value, alone in its element: "R$ 1.020,00". */
export function amount(text: string): RegExp {
  return new RegExp(`^-?R\\$\\s?${escapeRegExp(text)}$`);
}

/** The article of one charge: "Cobrança de aluguel MM/YYYY" or "Cobrança de multa e juros MM/YYYY". */
export function chargeCard(page: Page, kind: 'aluguel' | 'multa e juros', competence: string): Locator {
  const [year, month] = competence.split('-');
  return page.getByRole('article', { name: `Cobrança de ${kind} ${month}/${year}`, exact: true });
}

/** Dates of the contract journey: the first competence is two months back, so its rent is already overdue. */
export function leasingDates() {
  const first = competenceBack(2);
  const second = competenceBack(1);
  const current = competenceBack(0);
  return { first, second, current, today: localDate(), startsOn: `${first}-01`, endsOn: `${Number(first.slice(0, 4)) + 1}-${first.slice(5)}-01` };
}

async function version(api: ManagerApi, id: string): Promise<number> {
  return (await contractDetail(api, id)).contract.version;
}

/** An active contract with terms and a guarantor, set up through the API (its screens run in leasing.journey). */
export async function createActiveContract(api: ManagerApi, f: LeasingFixture, startsOn: string): Promise<string> {
  const { id } = (await api.post<{ id: string }>('leasing/contracts', {
    kind: 'create', expected_version: 0, property_id: f.propertyId, owner_party_id: f.ownerId, renter_party_id: f.renterId,
    starts_on: startsOn, base_rent_cents: '150000', due_day: 5,
  }, { idempotent: true, expect: 201 })).body;
  const terms = (await api.post<{ version: number }>(`leasing/contracts/${id}/terms`, {
    billing_mode: 'arrears', adjustment_index: 'ipca', late_fine_bp: 1000, late_interest_monthly_bp: 100, grace_days: 0,
    management_fee_bp: 1000, management_fee_base: 'rent', pass_condo: false, pass_iptu: false, guarantee_type: 'guarantor',
    automation: false,
  }, { ifMatch: await version(api, id), idempotent: true })).body;
  await api.post(`leasing/contracts/${id}/guarantees`,
    { guarantee_type: 'guarantor', guarantor_party_id: f.guarantorId, spouse_consent: false },
    { ifMatch: terms.version, idempotent: true });
  const v = await version(api, id);
  await api.post(`leasing/contracts/${id}/activate`, { kind: 'activate', expected_version: v }, { ifMatch: v, idempotent: true });
  return id;
}

/** A rent charge posted through the API. */
export async function postCharge(api: ManagerApi, contractId: string, competence: string, dueOn: string, cents: string) {
  const v = await version(api, contractId);
  await api.post(`leasing/contracts/${contractId}/charges`, {
    kind: 'charge', expected_version: v, competence, due_on: dueOn, amount_cents: cents,
    items: [{ kind: 'rent', amount_cents: cents }],
  }, { ifMatch: v, idempotent: true });
}
