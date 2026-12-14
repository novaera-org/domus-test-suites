import { expect, test, type Page } from '@playwright/test';
import { type Camera, type ManagerApi, base, camera, escapeRegExp, label, m, signIn } from './manager-support';

// Home, brand settings, neighborhoods and publications of the Manager, through their screens.
// The neighborhoods step only creates and removes its own record; the brand is saved with its own values.

interface Neighborhood { id: string; name: string; display_order: number; is_active: boolean; subtitle?: string; metrics?: unknown }
interface Brand { primary_color: string; secondary_color: string; logo_url: string | null }

const metrics = { rent_sqm: 41.5, sale_sqm: 8200, uplift: 4.2, dom: 18 };

async function homeAndBrand(page: Page, cam: Camera, api: ManagerApi) {
  await cam.open('home', m, 'Domus Manager');
  await page.getByRole('link', { name: 'Configurar marca' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Marca do tenant');
  const before = (await api.get<Brand>('tenants/me')).body;
  await expect(page.getByLabel('Cor primária')).toHaveValue(before.primary_color);
  await expect(page.getByLabel('Cor secundária')).toHaveValue(before.secondary_color);
  // Only the tenant owner edits the brand; the e2e broker is a member, so the save is refused and nothing changes.
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText('Sem permissão para editar a marca.')).toBeVisible();
  await expect(page.getByText('Marca atualizada.')).toHaveCount(0);
  expect((await api.get<Brand>('tenants/me')).body).toMatchObject({
    primary_color: before.primary_color, secondary_color: before.secondary_color, logo_url: before.logo_url,
  });
  await cam.snap('brand save refused for a member');
}

async function neighborhoods(page: Page, cam: Camera, api: ManagerApi) {
  const name = label('Bairro').slice(0, 80);
  const stored = async () => (await api.get<{ items: Neighborhood[] }>('neighborhoods')).body.items;
  const row = page.getByRole('listitem').filter({ hasText: name });
  const field = (text: string) => page.getByLabel(text, { exact: false }).first();
  const save = () => page.getByRole('button', { name: 'Salvar', exact: true }).click();
  const fill = async () => {
    await field('Nome').fill(name);
    await field('Ordem').fill('97');
    await field('Aluguel por m²').fill(String(metrics.rent_sqm));
    await field('Venda por m²').fill(String(metrics.sale_sqm));
    await field('Valorização (%)').fill(String(metrics.uplift));
    await field('DOM (dias)').fill(String(metrics.dom));
    await field('Subtítulo').fill('Subtítulo do teste');
  };
  const before = (await stored()).map((item) => item.name).sort();
  try {
    await cam.open('neighborhoods', `${m}/settings/neighborhoods`, 'Bairros');
    await page.getByRole('button', { name: 'Novo bairro' }).click();
    await fill();
    await cam.snap('neighborhood filled');
    await save();
    await expect(page.getByText('Bairro salvo.')).toBeVisible();
    await page.reload();
    await expect(row).toContainText('Ordem: 97 · Ativo');
    expect((await stored()).find((item) => item.name === name))
      .toMatchObject({ display_order: 97, is_active: true, subtitle: 'Subtítulo do teste', metrics });
    await cam.snap('neighborhood created');

    await row.getByRole('button', { name: 'Editar' }).click();
    await field('Ordem').fill('98');
    await save();
    await expect(page.getByText('Bairro salvo.')).toBeVisible();
    expect((await stored()).find((item) => item.name === name)).toMatchObject({ display_order: 98, metrics });
    await cam.snap('neighborhood edited');

    await page.getByRole('button', { name: 'Novo bairro' }).click();
    await fill();
    await save();
    await expect(page.getByText('Este bairro já existe ou está em uso.')).toBeVisible();
    await cam.snap('neighborhood duplicate refused');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    expect((await stored()).filter((item) => item.name === name)).toHaveLength(1);

    await row.getByRole('checkbox', { name: 'Ativo' }).uncheck();
    await save();
    await page.reload();
    await expect(row).toContainText('Ordem: 98 · Inativo');
    await cam.snap('neighborhood inactive');
    await page.goto(`${base}/pt-BR/neighborhoods`);
    await expect(page.locator('main').getByText(name)).toHaveCount(0);

    await cam.open('neighborhoods before delete', `${m}/settings/neighborhoods`, 'Bairros');
    await row.getByRole('button', { name: 'Remover' }).click();
    await expect(page.getByText('Remover este bairro?')).toBeVisible();
    await page.getByRole('button', { name: 'Remover', exact: true }).last().click();
    await expect(row).toHaveCount(0);
    expect((await stored()).map((item) => item.name).sort()).toEqual(before);
    await cam.snap('neighborhood removed');
  } finally {
    for (const item of await stored()) {
      if (item.name === name) await api.call('DELETE', `neighborhoods/${item.id}`, { expect: [204, 404] });
    }
  }
}

interface Publication { id: string; state: string; content: { title: string; description: string } }

async function publications(page: Page, cam: Camera, api: ManagerApi) {
  const property = (await api.post<{ id: string }>('properties',
    { title: label('Imóvel publicação'), city: 'Guarulhos', neighborhood: 'Centro' }, { expect: 201 })).body;
  await cam.open('publications', `${m}/publications`, 'Publicações de imóveis');
  await page.getByLabel('Origem do rascunho').selectOption({ label: 'Imóvel do Manager' });
  await page.getByLabel('Imóvel do Manager').selectOption(property.id);
  await cam.snap('publication draft filled');
  await page.getByRole('button', { name: 'Criar rascunho' }).click();
  await expect(page).toHaveURL(/\/publications\/[0-9a-f-]{36}$/);
  const id = page.url().split('/').pop()!;
  const draft = (await api.get<Publication>(`publications/${id}`)).body;
  expect(draft.state).toBe('draft');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(draft.content.title || 'Publicação sem título');
  await cam.snap('publication draft');

  const title = label('Apartamento publicado');
  await page.getByLabel('Título público').fill(title);
  await page.getByLabel('Descrição pública').fill('Apartamento fictício criado pelo teste visual.');
  await page.getByRole('button', { name: 'Salvar conteúdo e fotos' }).click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title);
  expect((await api.get<Publication>(`publications/${id}`)).body).toMatchObject({
    state: 'draft', content: { title, description: 'Apartamento fictício criado pelo teste visual.' },
  });
  await cam.snap('publication saved');

  await cam.open('publications with the draft', `${m}/publications`, 'Publicações de imóveis');
  const item = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: new RegExp(`^${escapeRegExp(title)}$`) }) });
  await expect(item).toContainText('Rascunho');
  await expect(item.getByRole('link')).toHaveAttribute('href', new RegExp(`/publications/${id}$`));
  await cam.snap('publication listed');
}

test.describe('Manager Settings Journey', () => {
  test('home, brand, neighborhoods and publications', async ({ page }) => {
    test.setTimeout(300_000);
    const { api } = await signIn(page);
    const cam = camera(page, 'manager-settings');
    await test.step('home and brand settings', () => homeAndBrand(page, cam, api));
    await test.step('neighborhoods: create, edit, refuse a duplicate, deactivate, remove', () => neighborhoods(page, cam, api));
    await test.step('publications: draft from a property, edit, list', () => publications(page, cam, api));
  });
});
