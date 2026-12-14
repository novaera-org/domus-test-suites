# domus-test-suites

Visual BDD journey tests and E2E test suites for all Domus Tech modules.

## What this repo contains

- **Playwright journey tests** — BDD-style scenarios for the main user flows
- **Screenshots at every step** — automatic capture before/after each step
- **HTML reports** — self-contained visual evidence of test execution
- **6 journeys:**
  1. Owner Portal — Submit Property
  2. Broker Pipeline — Search and Claim
  3. Manager Cadastros — Create Person and Property
  4. Leasing — Contract Activation and ERP
  5. Privacy — LGPD Data Request
  6. Public Pages — Smoke Test of all public pt-BR routes

## Structure

```
playwright/
  journeys/          # one spec per journey; support.ts holds login, page checks and screenshots
  fixtures/          # Test data and helpers
  reports/           # Screenshots, HTML reports, JSON results
scenarios/
  journeys.yml       # journey ids and names used by the visual report
scripts/
  build-report.ts    # Generate HTML report from results
docs/
  README.md          # How to add new journeys
```

## Running (always on Contabo)

Tests run on the Contabo dev box via `scripts/devbox.sh`. Do not run Playwright locally.

```bash
# from domus-test-suites
scripts/devbox.sh run -- npx playwright test --reporter=line

# run a specific journey
scripts/devbox.sh run -- npx playwright test --project=owner-portal --reporter=line
scripts/devbox.sh run -- npx playwright test --project=privacy --reporter=line
scripts/devbox.sh run -- npx playwright test --project=public-pages --reporter=line

# run protected journeys (requires E2E_LOGIN_SECRET)
scripts/devbox.sh run -- npx playwright test --project=broker-pipeline --reporter=line
scripts/devbox.sh run -- npx playwright test --project=manager-cadastros --reporter=line
scripts/devbox.sh run -- npx playwright test --project=leasing --reporter=line
```

Outputs:
- `playwright/reports/html-report/` — Playwright HTML report
- `playwright/reports/screenshots/<journey-slug>/` — raw PNG screenshots
- `playwright/reports/visual-report.html` — custom report with embedded evidence
- `test-results/` — per-test videos/traces on failure

### Generate the visual report

```bash
npx tsx scripts/build-report.ts
```

## Environment variables

```bash
# Target dev environment
DOMUS_DEV_URL=https://domustech-app-dev.vercel.app

# Optional: enables auth for protected journeys
E2E_LOGIN_SECRET=<same secret as e2e suite>
E2E_IDENTITY_URL=https://domus-identity.vercel.app
E2E_TENANT=domus
E2E_BROKER_EMAIL=e2e-broker@e2e.domustech.test
E2E_MANAGER_EMAIL=e2e-manager@e2e.domustech.test
E2E_CUSTOMER_EMAIL=e2e-customer@e2e.domustech.test
```

## Coverage

### Public routes (all smoke-tested by `public-pages`)

| Route | Status |
|-------|--------|
| `/pt-BR/` | ✅ covered |
| `/pt-BR/about` | ✅ covered |
| `/pt-BR/account/terms` | ✅ covered |
| `/pt-BR/account/verify` | ✅ covered |
| `/pt-BR/brokers` | ✅ covered |
| `/pt-BR/buying-guide` | ✅ covered |
| `/pt-BR/city` | ✅ covered |
| `/pt-BR/domus-pro` | ✅ covered |
| `/pt-BR/insurance` | ⚠️ 404 — feature flag `insurance` is disabled |
| `/pt-BR/list-property` | ✅ covered |
| `/pt-BR/neighborhoods` | ✅ covered |
| `/pt-BR/neighborhoods/mooca` | ⚠️ 404 — feature-gated or missing slug |
| `/pt-BR/owner-portal` | ✅ covered |
| `/pt-BR/owner-portal/thanks` | ✅ covered |
| `/pt-BR/privacy` | ✅ covered |
| `/pt-BR/properties` | ✅ covered |
| `/pt-BR/renting-guide` | ✅ covered |
| `/pt-BR/retrofit` | ✅ covered |
| `/pt-BR/simulador-retrofit` | ⚠️ 404 — feature-gated (`retrofit_simulator`) |
| `/pt-BR/tools/financing` | ✅ covered |
| `/pt-BR/tools/rent-adjustment` | ✅ covered |
| `/pt-BR/valuation` | ⚠️ 404 — feature-gated (`valuation`) |

### Protected routes (require auth + deploy)

| App | Route | Status |
|-----|-------|--------|
| Sourcing | `/sourcing/pt-BR/pipeline` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/parties/new` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/properties/new` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/leasing/contracts` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/leasing/contracts/new` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/leasing/billing` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/leasing/calendar` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/leasing/settings` | 🔒 requires `E2E_LOGIN_SECRET` |
| Manager | `/manager/pt-BR/erp/invoices` | 🔒 requires `E2E_LOGIN_SECRET` |

## Auth for protected journeys

`login()` in `playwright/journeys/support.ts` calls the identity test-session endpoint and sets the
session cookie on the dev gateway origin, which serves the site, `/manager` and `/sourcing`.

Identity test sessions know two account types, `broker` and `customer`. The protected journeys
(`broker-pipeline`, `manager-cadastros`, `leasing`) sign in as the e2e broker, which holds the
Manager modules.

Without `E2E_LOGIN_SECRET` the protected journeys fail; they are never skipped. Each page step checks
the HTTP status, that no sign-in page came back, and the exact h1 of the page.

## Adding a new journey

1. Add the journey id and name to `scenarios/journeys.yml`
2. Create `playwright/journeys/<id>.journey.ts` with `visitAll()` steps (path and real h1)
3. Add the project to `playwright.config.ts`

## Reports

After running tests, open the generated HTML report in your browser.
It contains:
- Journey name and overall status
- Step-by-step execution with screenshots
- Pass/fail status per step
- Duration per step
- Error details if any step failed
