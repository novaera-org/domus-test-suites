import { expect, test, type Page } from '@playwright/test';
import { type Camera, m, pageAlerts } from './manager-support';

const uuidAtEnd = /\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export type Role = 'Proprietário' | 'Inquilino' | 'Fiador' | 'Cliente';

export interface PersonInput { name: string; roles: Role[]; email?: string; phone?: string; taxId?: string }

function idFromUrl(page: Page): string {
  const match = new URL(page.url()).pathname.match(uuidAtEnd);
  expect(match, 'detail page URL ends with the new id').toBeTruthy();
  return match![1];
}

const textbox = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });

/** Creates a person through /parties/new, with a screenshot of the filled form and of the detail page. */
export async function createPersonInUi(page: Page, cam: Camera, person: PersonInput): Promise<string> {
  return test.step(`create person ${person.roles.join(' + ')}`, async () => {
    const tag = person.roles.join(' ').toLowerCase();
    await cam.open(`new person form ${tag}`, `${m}/parties/new`, 'Nova pessoa');
    await textbox(page, 'Nome').fill(person.name);
    for (const role of person.roles) await page.getByRole('checkbox', { name: role, exact: true }).check();
    if (person.taxId) await textbox(page, 'CPF/CNPJ').fill(person.taxId);
    if (person.email) await textbox(page, 'E-mail').fill(person.email);
    if (person.phone) await textbox(page, 'Telefone').fill(person.phone);
    await cam.snap(`person filled ${tag}`);
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.waitForURL(uuidAtEnd);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar pessoa');
    await expect(textbox(page, 'Nome')).toHaveValue(person.name);
    for (const role of person.roles) await expect(page.getByRole('checkbox', { name: role, exact: true })).toBeChecked();
    await expect(pageAlerts(page)).toHaveCount(0);
    await cam.snap(`person created ${tag}`);
    return idFromUrl(page);
  });
}

export interface PropertyInput { fields: Record<string, string>; selects?: Record<string, string> }

/** Creates a property through /properties/new and lands on its detail page. */
export async function createPropertyInUi(page: Page, cam: Camera, input: PropertyInput): Promise<string> {
  return test.step('create property', async () => {
    await cam.open('new property form', `${m}/properties/new`, 'Novo imóvel');
    for (const [name, option] of Object.entries(input.selects ?? {})) {
      await page.getByRole('combobox', { name, exact: true }).selectOption({ label: option });
    }
    for (const [name, value] of Object.entries(input.fields)) await textbox(page, name).fill(value);
    await cam.snap('property filled');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    await page.waitForURL(uuidAtEnd);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Editar imóvel');
    await expect(textbox(page, 'Título')).toHaveValue(input.fields['Título']);
    await expect(pageAlerts(page)).toHaveCount(0);
    await cam.snap('property created');
    return idFromUrl(page);
  });
}

/** Adds each owner (by exact name) in the owners editor of the property detail page. */
export async function addOwners(page: Page, names: string[]): Promise<void> {
  for (const name of names) {
    await page.getByRole('searchbox', { name: 'Buscar proprietário' }).fill(name);
    await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Adicionar' }).click();
  }
}

/** Saves the owners editor and waits for its confirmation. */
export async function saveOwners(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Salvar proprietários' }).click();
  await expect(page.getByText('Proprietários salvos.')).toBeVisible();
}

/** Saves the person or property form of a detail page and waits for "Dados salvos.". */
export async function saveDetail(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Dados salvos.' })).toBeVisible();
  await expect(pageAlerts(page)).toHaveCount(0);
}

function cpfCheckDigit(prefix: number[]): number {
  const sum = prefix.reduce((total, digit, i) => total + digit * (prefix.length + 1 - i), 0);
  const rest = sum % 11;
  return rest >= 2 ? 11 - rest : 0;
}

/** A random valid synthetic CPF, so runs never collide on the per-tenant unique tax id. */
export function randomCPF(): string {
  let digits: number[];
  do digits = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10));
  while (digits.every((d) => d === digits[0]));
  digits.push(cpfCheckDigit(digits));
  digits.push(cpfCheckDigit(digits));
  return digits.join('');
}
