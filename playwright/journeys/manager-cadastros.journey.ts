import { expect, test, type Page } from '@playwright/test';
import { addOwners, createPersonInUi, createPropertyInUi, randomCPF, saveDetail, saveOwners } from './manager-cadastros-flow';
import { camera, escapeRegExp, label, m, runId, signIn, type Camera, type ManagerApi } from './manager-support';

// People and properties of the Manager, driven through the UI: create (owner, tenant, guarantor), list, filter,
// open the detail, edit, link the owner and attach files. Every value is read back from the API.

// Synthetic files only: a minimal PDF (sniffed as application/pdf) and a 1x1 PNG.
const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const pngBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64');

const nameLink = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(escapeRegExp(name)) });

async function filterPeople(page: Page, filter: string, name: string) {
  await page.getByRole('button', { name: filter, exact: true }).click();
  await page.getByRole('searchbox', { name: 'Buscar por nome' }).fill(name);
}

async function attachments(page: Page, api: ManagerApi, propertyId: string, cam: Camera) {
  const upload = page.getByLabel('Enviar arquivo');
  await page.getByRole('tab', { name: 'Documentos' }).click();
  await upload.setInputFiles({ name: 'contrato-e2e.pdf', mimeType: 'application/pdf', buffer: pdfBytes });
  const docLink = page.getByRole('link', { name: 'contrato-e2e.pdf' });
  await expect(docLink).toBeVisible();
  const download = await page.request.get(await docLink.evaluate((a) => (a as HTMLAnchorElement).href));
  expect(download.status()).toBe(200);
  expect(download.headers()['content-disposition']).toMatch(/^attachment/);
  expect(download.headers()['content-type']).toBe('application/pdf');
  expect(Buffer.from(await download.body()), 'downloaded bytes equal the uploaded PDF').toEqual(pdfBytes);
  await cam.snap('property document attached');

  await page.getByRole('tab', { name: 'Fotos' }).click();
  await upload.setInputFiles({ name: 'foto-e2e.png', mimeType: 'image/png', buffer: pngBytes });
  const photo = page.getByRole('img', { name: 'foto-e2e.png' });
  await expect(photo).toBeVisible();
  await cam.snap('property photo attached');
  page.once('dialog', (dialog) => void dialog.accept());
  await page.getByRole('listitem').filter({ has: photo }).getByRole('button', { name: 'Excluir' }).click();
  await expect(photo).toHaveCount(0);
  await expect(page.getByText('Nenhum anexo.')).toBeVisible();
  const stored = (await api.get<{ items: unknown[] }>(`properties/${propertyId}/attachments`)).body.items;
  expect(stored, 'only the document is left').toHaveLength(1);
  await cam.snap('property photo deleted');
}

test.describe('Manager Cadastros Journey', () => {
  test('creates, lists, opens and edits people and a property', async ({ page }) => {
    test.setTimeout(300_000);
    const { api } = await signIn(page);
    const cam = camera(page, 'manager-cadastros');
    const owner = label('Proprietária cadastro');
    const renamed = `${owner} (editada)`;
    const tenant = label('Inquilino cadastro');
    const guarantor = label('Fiadora cadastro');

    await cam.open('people list', `${m}/parties`, 'Pessoas');
    const ownerId = await createPersonInUi(page, cam, {
      name: owner, roles: ['Proprietário'], email: `owner-${runId}@e2e.domustech.test`, phone: '+5511999990000',
    });
    const tenantId = await createPersonInUi(page, cam, { name: tenant, roles: ['Inquilino'], taxId: randomCPF() });
    const guarantorEmail = `fiadora-${runId}@e2e.domustech.test`.toLowerCase();
    const guarantorId = await createPersonInUi(page, cam, { name: guarantor, roles: ['Cliente', 'Fiador'], email: guarantorEmail });

    await test.step('edit the owner on its detail page', async () => {
      await cam.open('owner detail', `${m}/parties/${ownerId}`, 'Editar pessoa');
      await page.getByRole('textbox', { name: 'Nome', exact: true }).fill(renamed);
      await saveDetail(page);
      expect((await api.get<{ name: string }>(`parties/${ownerId}`)).body.name).toBe(renamed);
      await cam.snap('owner edited');
    });

    await test.step('the list filters each person by role and opens the detail', async () => {
      await cam.open('people list again', `${m}/parties`, 'Pessoas');
      await filterPeople(page, 'Proprietários', renamed);
      await expect(nameLink(page, renamed)).toHaveAttribute('href', new RegExp(`/parties/${ownerId}$`));
      await cam.snap('owners filtered');
      await filterPeople(page, 'Inquilinos', tenant);
      await expect(nameLink(page, tenant)).toHaveAttribute('href', new RegExp(`/parties/${tenantId}$`));
      await cam.snap('tenants filtered');
      // A client's name is sealed: the search finds the client guarantor by e-mail, and the list shows the name.
      await filterPeople(page, 'Fiadores', guarantorEmail);
      await expect(nameLink(page, guarantor)).toHaveAttribute('href', new RegExp(`/parties/${guarantorId}$`));
      await cam.snap('guarantors filtered');
      await nameLink(page, guarantor).click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar pessoa');
      await expect(page.getByRole('textbox', { name: 'Nome', exact: true })).toHaveValue(guarantor);
      await cam.snap('guarantor detail');
    });

    const title = label('Imóvel cadastro');
    const propertyId = await createPropertyInUi(page, cam, {
      fields: {
        'Título': title, 'CEP': '07010-000', 'Cidade': 'Guarulhos', 'Bairro': 'Centro', 'UF': 'SP',
        'Área privativa (m²)': '85,5', 'Área total (m²)': '100', 'Condomínio (R$)': 'R$ 650,00',
      },
      selects: { 'Tipo': 'Apartamento', 'Finalidade': 'Locação' },
    });

    await test.step('the property stored every field', async () => {
      expect((await api.get(`properties/${propertyId}/details`)).body).toMatchObject({
        type: 'apartment', purpose: 'rent', postal_code: '07010000', state: 'SP',
        private_area_m2: '85.50', total_area_m2: '100.00', condo_fee_cents: 65000,
      });
    });

    await test.step('link the owner to the property', async () => {
      await addOwners(page, [renamed]);
      await expect(page.getByText('100,00%', { exact: true })).toBeVisible();
      await saveOwners(page);
      expect((await api.get<{ owner_party_id: string }>(`properties/${propertyId}`)).body.owner_party_id).toBe(ownerId);
      await cam.snap('property owner saved');
    });

    const retitled = `${title} (editado)`;
    await test.step('edit the property on its detail page', async () => {
      await page.getByRole('textbox', { name: 'Título', exact: true }).fill(retitled);
      await page.getByRole('textbox', { name: 'Bairro', exact: true }).fill('Vila Augusta');
      await saveDetail(page);
      expect((await api.get(`properties/${propertyId}`)).body).toMatchObject({
        title: retitled, neighborhood: 'Vila Augusta', owner_party_id: ownerId,
      });
      await cam.snap('property edited');
    });

    await test.step('attach a document and a photo, then delete the photo', async () => {
      await attachments(page, api, propertyId, cam);
    });

    await test.step('the property list finds the edited property and opens it', async () => {
      await cam.open('property list', `${m}/properties`, 'Imóveis');
      await page.getByRole('searchbox', { name: 'Buscar por título ou CEP' }).fill(retitled);
      const link = page.getByRole('link', { name: new RegExp(escapeRegExp(retitled)) });
      await expect(link).toContainText('Guarulhos · Vila Augusta');
      await expect(link).toHaveAttribute('href', new RegExp(`/properties/${propertyId}$`));
      await cam.snap('property list filtered');
      await link.click();
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar imóvel');
      await expect(page.getByRole('textbox', { name: 'Título', exact: true })).toHaveValue(retitled);
      await cam.snap('property detail');
    });
  });
});
