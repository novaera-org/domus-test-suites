import { expect, test } from '@playwright/test';
import { activateInUi, addGuarantorInUi, createContractInUi, endAndReleaseInUi, saveTermsInUi } from './leasing-contract-steps';
import { contractDetail, createLeasingFixture } from './leasing-flow';
import {
  chargesInUi, deductionAndReversalInUi, lateFeeInUi, receiptAllocationRefundInUi, statementAndPayoutInUi,
} from './leasing-money-steps';
import { camera, m, signIn } from './manager-support';

// The whole lease of one contract, through the Manager screens: create the contract, save its terms, add the
// guarantor, activate, charge, receive and apply, refund, deduct, reverse, charge the late fee, close the statement,
// open the statement page, pay the owner out, set the owner's defaults, end the contract and release the guarantee.
// People and property are set up through the API (their screens are covered by manager-cadastros).
// Contracts and their money records are immutable by design: they stay in dev, named "[E2E] <run>".
test.describe('Leasing Journey', () => {
  test('runs a lease from contract to payout and end', async ({ page }) => {
    test.setTimeout(600_000);
    const { api } = await signIn(page);
    const cam = camera(page, 'leasing');
    const f = await createLeasingFixture(api, 'contrato');

    const contractId = await test.step('create the contract', () => createContractInUi(page, cam, f));
    await test.step('save the contract terms', () => saveTermsInUi(page, cam, api, contractId));
    await test.step('add the guarantor', () => addGuarantorInUi(page, cam, api, contractId, f));
    await test.step('activate the contract', () => activateInUi(page, cam, api, contractId));
    await test.step('register the charges', () => chargesInUi(page, cam, api, contractId));
    await test.step('receive, apply and refund', () => receiptAllocationRefundInUi(page, cam, api, contractId));
    await test.step('deduct and reverse', () => deductionAndReversalInUi(page, cam, api, contractId));
    await test.step('charge the late fee', () => lateFeeInUi(page, cam, api, contractId));
    await test.step('close the statement and pay out', () => statementAndPayoutInUi(page, cam, api, contractId));
    await endAndReleaseInUi(page, cam, api, contractId);

    await test.step('owner defaults page', async () => {
      const owner = (await contractDetail(api, contractId)).contract.owner_subject_id;
      await cam.open('owner terms', `${m}/leasing/owner-terms/${owner}`, 'Padrões do proprietário');
      await expect(page.getByText('Nenhum padrão definido. Os contratos deste proprietário usam a política da imobiliária.')).toBeVisible();
      await page.getByRole('textbox', { name: 'Taxa de administração (%)', exact: true }).fill('8');
      await page.getByRole('textbox', { name: 'Multa por atraso (%)', exact: true }).fill('5');
      await page.getByLabel('Índice de reajuste', { exact: true }).selectOption({ label: 'IGP-M' });
      await cam.snap('owner terms filled');
      await page.getByRole('button', { name: 'Salvar padrões' }).click();
      await expect(page.getByRole('status')).toHaveText('Alterações salvas.');
      expect((await api.get(`leasing/owner-terms/${owner}`)).body).toMatchObject({
        management_fee_bp: 800, late_fine_bp: 500, adjustment_index: 'igpm',
      });
      await page.reload();
      await expect(page.getByRole('textbox', { name: 'Taxa de administração (%)', exact: true })).toHaveValue('8,00');
      await cam.snap('owner terms saved');
    });

    await test.step('the contract list shows the ended contract with names', async () => {
      await cam.open('contract list at the end', `${m}/leasing/contracts`, 'Contratos de locação');
      await page.getByLabel('Filtrar por status').selectOption({ label: 'Encerrado' });
      const row = page.getByRole('row').filter({ hasText: contractId });
      const more = page.getByRole('button', { name: 'Carregar mais' }).and(page.locator(':enabled'));
      await expect(row.or(more).first()).toBeVisible({ timeout: 30_000 });
      while ((await row.count()) === 0) {
        await more.click();
        await expect(row.or(more).first()).toBeVisible({ timeout: 30_000 });
      }
      for (const name of [f.property, f.owner, f.renter, 'Encerrado']) {
        await expect(row.getByRole('cell', { name, exact: true })).toBeVisible();
      }
      await row.scrollIntoViewIfNeeded();
      await cam.snap('ended contract listed');
      await row.getByRole('link').click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Detalhe do contrato');
      await expect(page.getByText(`Contrato: ${contractId}`)).toBeVisible();
      await cam.snap('ended contract detail');
    });
  });
});
