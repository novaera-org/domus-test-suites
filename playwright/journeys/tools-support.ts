// Expected results of the site tools, computed independently of the page so a wrong formula on the page fails.

/** SAC and Price figures of a loan, in reais, as the financing simulator defines them. */
export function financing(value: number, down: number, annualPercent: number, months: number) {
  const principal = value - down;
  const rate = (1 + annualPercent / 100) ** (1 / 12) - 1;
  const amortization = principal / months;
  const sacFirst = amortization + principal * rate;
  return {
    principal,
    sharePercent: Math.round((principal / value) * 100),
    sacFirst,
    sacLast: amortization * (1 + rate),
    price: (principal * rate) / (1 - (1 + rate) ** -months),
    income: sacFirst / 0.3,
  };
}

// IPCA rent adjustment, the way the site computes it (domustech-site src/lib/indices.ts), from the Central Bank
// SGS 433 series read through the site's own GET /api/public/indices/ipca (the bank refuses CI runner addresses).
const SGS_IPCA = 433;

function monthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** "YYYY-MM" of the anniversary `back` months before now, in São Paulo. */
export function anniversaryBack(back: number, now: Date = new Date()): string {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit' })
    .format(now).split('-').map(Number) as [number, number];
  const index = year * 12 + (month - 1) - back;
  return monthKey(Math.floor(index / 12), (index % 12) + 1);
}

async function fetchSeries(url: string): Promise<Response> {
  let failure = '';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      if (response.ok) return response;
      failure = `HTTP ${response.status}`;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  throw new Error(`SGS ${SGS_IPCA} series answered ${failure} after 3 tries`);
}

/** The accumulated IPCA of the 12 months before the anniversary and the adjusted rent in cents. */
export async function ipcaRentAdjustment(siteUrl: string, anniversary: string, rentCents: number) {
  const [year, month] = anniversary.split('-').map(Number) as [number, number];
  const response = await fetchSeries(`${siteUrl}/api/public/indices/ipca?from=${monthKey(year - 2, month)}`);
  const body = (await response.json()) as { series: number; points: Array<{ month: string; percent: number }> };
  if (body.series !== SGS_IPCA) throw new Error(`index API served series ${body.series}, want ${SGS_IPCA}`);
  const byMonth = new Map(body.points.map((point) => [point.month, point.percent] as const));
  const window: string[] = [];
  for (let offset = 12; offset >= 1; offset -= 1) {
    const index = year * 12 + (month - 1) - offset;
    window.push(monthKey(Math.floor(index / 12), (index % 12) + 1));
  }
  const missing = window.filter((key) => !byMonth.has(key));
  if (missing.length) throw new Error(`SGS ${SGS_IPCA} is missing ${missing.join(', ')}`);
  const factor = window.reduce((acc, key) => acc * (1 + (byMonth.get(key) as number) / 100), 1);
  const exact = Math.round(rentCents * factor * 1e6) / 1e6;
  return { percent: (factor - 1) * 100, newCents: Math.floor(exact + 0.5) };
}

/** pt-BR money with cents, without the no-break space. */
export function brlCents(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/ /g, ' ');
}

/** The percent the page renders: two decimals with a comma, then "%". */
export function percentLabel(percent: number): string {
  return `${percent.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}
