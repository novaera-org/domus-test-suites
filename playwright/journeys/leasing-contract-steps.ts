import { expect, test, type Page } from '@playwright/test';
import { contractDetail, definition, leasingDates, panel, type LeasingFixture } from './leasing-flow';
import { type Camera, type ManagerApi, m, pageAlerts } from './manager-support';

/** Contract → terms → guarantee → activation, all through the contract screens. Returns the contract id. */
export async function createContractInUi(page: Page, cam: Camera, f: LeasingFixture): Promise<string> {
  const d = leasingDates();
  await cam.open('contract list', `${m}/leasing/contracts`, 'Contratos de locação');
  await page.getByRole('link', { name: 'Novo contrato' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Criar contrato');
  await page.getByLabel('Imóvel').selectOption(f.propertyId);
  await page.getByLabel('Locador').selectOption(f.ownerId);
  await page.getByLabel('Inquilino').selectOption(f.renterId);
  await page.getByLabel('Início').fill(d.startsOn);
  await page.getByLabel('Fim (opcional)').fill(d.endsOn);
  await page.getByLabel('Aluguel base').fill('2.000,00');
  await page.getByLabel('Dia de vencimento').fill('5');
  await cam.snap('new contract filled');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  // A new draft opens on its terms panel.
  await expect(page).toHaveURL(/\/leasing\/contracts\/[0-9a-f-]{36}(#terms)?$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Detalhe do contrato');
  await expect(page.getByText('Status: Rascunho')).toBeVisible();
  const fields = panel(page, 'Dados do contrato');
  await expect(definition(fields, 'Imóvel')).toHaveText(f.property);
  await expect(definition(fields, 'Locador')).toHaveText(f.owner);
  await expect(definition(fields, 'Inquilino')).toHaveText(f.renter);
  await expect(definition(fields, 'Aluguel base')).toHaveText(/^R\$\s?2\.000,00$/);
  await cam.snap('draft contract');
  return new URL(page.url()).pathname.split('/').pop()!;
}

export async function saveTermsInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string): Promise<void> {
  const terms = panel(page, 'Termos do contrato');
  await expect(terms.getByRole('button', { name: 'Salvar termos' })).toBeVisible();
  await terms.getByLabel('Garantia', { exact: true }).selectOption({ label: 'Fiador' });
  await terms.getByLabel('Modo de cobrança', { exact: true }).selectOption({ label: 'Vencido (mês seguinte)' });
  await terms.getByLabel('Índice de reajuste', { exact: true }).selectOption({ label: 'IPCA' });
  const rates: [string, string][] = [
    ['Multa por atraso (%)', '10'], ['Juros de mora ao mês (%)', '1'], ['Carência (dias)', '0'], ['Taxa de administração (%)', '10'],
  ];
  for (const [name, value] of rates) await terms.getByRole('textbox', { name, exact: true }).fill(value);
  await terms.getByLabel('Base da taxa de administração', { exact: true }).selectOption({ label: 'Aluguel recebido' });
  await terms.getByLabel('Base de multa e juros', { exact: true }).selectOption({ label: 'Total da cobrança' });
  for (const name of ['Cobrar o condomínio do inquilino', 'Cobrar o IPTU do inquilino', 'Incluir este contrato na automação']) {
    await terms.getByRole('checkbox', { name, exact: true }).uncheck();
  }
  await cam.snap('terms filled');
  await terms.getByRole('button', { name: 'Salvar termos' }).click();
  await expect(terms.getByRole('status')).toHaveText('Alterações salvas.');
  expect((await api.get(`leasing/contracts/${contractId}/terms`)).body).toMatchObject({
    guarantee_type: 'guarantor', billing_mode: 'arrears', adjustment_index: 'ipca', late_fine_bp: 1000,
    late_interest_monthly_bp: 100, grace_days: 0, management_fee_bp: 1000, management_fee_base: 'rent',
    late_fee_bp_base: 'full', pass_condo: false, pass_iptu: false, automation: false,
  });
  await cam.snap('terms saved');
}

export async function addGuarantorInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string, f: LeasingFixture) {
  const guarantees = panel(page, 'Garantias');
  await expect(guarantees.getByText('Nenhuma garantia registrada.')).toBeVisible();
  await expect(guarantees.getByRole('heading', { name: 'Nova garantia: Fiador' })).toBeVisible();
  await guarantees.getByRole('searchbox', { name: 'Buscar fiador por nome' }).fill(f.guarantorEmail);
  await guarantees.getByRole('listitem').filter({ hasText: f.guarantor }).getByRole('button', { name: 'Escolher' }).click();
  await expect(guarantees.getByText(f.guarantor, { exact: true })).toBeVisible();
  await cam.snap('guarantor chosen');
  await guarantees.getByRole('button', { name: 'Registrar garantia' }).click();
  const row = guarantees.getByRole('listitem').filter({ hasText: 'Fiador · Ativa' });
  await expect(row).toBeVisible();
  await expect(definition(row, 'Fiador')).toHaveText(f.guarantor);
  const stored = (await api.get<{ items: { guarantee_type: string; status: string; guarantor_party_id: string }[] }>(
    `leasing/contracts/${contractId}/guarantees`)).body.items;
  expect(stored.map((g) => [g.guarantee_type, g.status, g.guarantor_party_id])).toEqual([['guarantor', 'active', f.guarantorId]]);
  await cam.snap('guarantee registered');
}

export async function activateInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string) {
  const lifecycle = panel(page, 'Situação do contrato');
  await lifecycle.getByRole('button', { name: 'Ativar contrato' }).click();
  await expect(lifecycle.getByRole('dialog')).toContainText('Depois da ativação, os dados do contrato');
  await cam.snap('activation confirmation');
  await lifecycle.getByRole('button', { name: 'Confirmar ativação' }).click();
  await expect(page.getByText('Status: Ativo')).toBeVisible();
  await expect(panel(page, 'Termos do contrato').getByText('Os termos ficam bloqueados depois que o contrato é ativado.')).toBeVisible();
  expect((await contractDetail(api, contractId)).contract.status).toBe('active');
  await expect(pageAlerts(page)).toHaveCount(0);
  await cam.snap('contract active');
}

/** Ends the active contract today and releases its guarantee. */
export async function endAndReleaseInUi(page: Page, cam: Camera, api: ManagerApi, contractId: string) {
  const d = leasingDates();
  await test.step('end the contract', async () => {
    const lifecycle = panel(page, 'Situação do contrato');
    await lifecycle.getByRole('button', { name: 'Encerrar contrato' }).click();
    await lifecycle.getByLabel('Data de encerramento').fill(d.today);
    await cam.snap('end confirmation');
    await lifecycle.getByRole('button', { name: 'Confirmar encerramento' }).click();
    await expect(page.getByText('Status: Encerrado')).toBeVisible();
    expect((await contractDetail(api, contractId)).contract.status).toBe('ended');
    await cam.snap('contract ended');
  });
  await test.step('release the guarantee', async () => {
    const guarantees = panel(page, 'Garantias');
    const row = guarantees.getByRole('listitem').filter({ hasText: 'Fiador · Ativa' });
    await row.getByRole('button', { name: 'Liberar' }).click();
    await row.getByLabel('Data da liberação').fill(d.today);
    await row.getByRole('button', { name: 'Confirmar liberação' }).click();
    await expect(guarantees.getByRole('listitem').filter({ hasText: 'Fiador · Liberada' })).toBeVisible();
    const stored = (await api.get<{ items: { status: string; released_on: string }[] }>(`leasing/contracts/${contractId}/guarantees`)).body;
    expect(stored.items.map((g) => [g.status, g.released_on])).toEqual([['released', d.today]]);
    await cam.snap('guarantee released');
  });
}
