import { test } from '@playwright/test';
import { visitAll } from './support';

// Public pt-BR routes that are on for the dev tenant. The city name comes from the tenant, so those
// headings only check the fixed part. Feature-gated pages (insurance, valuation, retrofit simulator)
// answer 404 while their flag is off and are left out.
test.describe('Public Pages Journey', () => {
  test('opens every public pt-BR page', async ({ page }) => {
    await visitAll(page, 'public-pages', [
      { label: 'about', path: '/pt-BR/about', heading: /^Sobre \S/ },
      { label: 'account terms', path: '/pt-BR/account/terms', heading: 'Termos da conta de cliente' },
      { label: 'account sign-in', path: '/pt-BR/account/verify', heading: 'Entrar na sua conta' },
      { label: 'brokers', path: '/pt-BR/brokers', heading: 'Portal do Corretor' },
      { label: 'buying guide', path: '/pt-BR/buying-guide', heading: /^Compre ou venda seu imóvel em \S/ },
      { label: 'city', path: '/pt-BR/city', heading: /^Descubra \S/ },
      { label: 'domus pro', path: '/pt-BR/domus-pro', heading: /^O portal completo de gestão/ },
      { label: 'neighborhoods', path: '/pt-BR/neighborhoods', heading: /^Inteligência de Bairros/ },
      { label: 'list property', path: '/pt-BR/list-property', heading: /^Anuncie e venda imóveis/ },
      { label: 'properties', path: '/pt-BR/properties', heading: /^Imóveis disponíveis em \S/ },
      { label: 'renting guide', path: '/pt-BR/renting-guide', heading: /^Alugue seu imóvel em \S/ },
      { label: 'retrofit', path: '/pt-BR/retrofit', heading: 'Engenharia e arquitetura de retrofit' },
      { label: 'financing', path: '/pt-BR/tools/financing', heading: /^Simulador de Financiamento Bancário/ },
      { label: 'rent adjustment', path: '/pt-BR/tools/rent-adjustment', heading: 'Calculadora de reajuste de aluguel' },
    ]);
  });
});
