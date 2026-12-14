# domus-test-suites

Visual BDD journey tests and E2E test suites for all Domus Tech modules.

## What this repo contains

- **Playwright journey tests** — BDD-style scenarios for the main user flows
- **Screenshots at every step** — automatic capture before/after each step
- **HTML reports** — self-contained visual evidence of test execution
- **Journeys:**
  1. Owner Portal — Submit Property
  2. Broker Pipeline — Search and Claim
  3. Manager Cadastros — People and Properties
  4. Leasing — Contract to Payout and End
  4a. Leasing Operations — Billing, Calendar and Settings
  4b. ERP — Accounts, Journal, Invoices and Periods
  4c. CRM — Leads, Agenda and Team
  4d. Manager Settings — Home, Brand, Neighborhoods and Publications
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
| Manager | all Manager routes below | ✅ real flows, see "Manager journeys" |

### Manager journeys (protected, run as the e2e broker)

Every step checks the screen and reads the result back from the Manager API; each step leaves a
full-page screenshot under `playwright/reports/screenshots/<journey>/`.

| Journey | Routes | What is driven |
|---------|--------|----------------|
| `manager-cadastros` | `parties`, `parties/new`, `parties/[id]`, `properties`, `properties/new`, `properties/[id]` | owner, tenant and guarantor created in the UI; edit; role filters and search; property created, owner linked, edited; document upload and download, photo upload and delete |
| `leasing` | `leasing/contracts`, `contracts/new`, `contracts/[id]`, `contracts/[id]/statements/[statementId]`, `owner-terms/[id]` | contract → terms → guarantor → activation → charges → receipt with allocation → allocation → refund → owner deduction → reversal → late fee → statement close, statement page and print → payout → owner defaults → end → guarantee release → list by status |
| `leasing-operations` | `leasing/billing`, `leasing/calendar`, `leasing/settings` | proposal queue and adjustments compared with the API, competence filter; calendar filters, a charge registered from the calendar, overdue filter; automation lead days refused when invalid, changed and restored |
| `erp` | `erp/invoices` (tenant `e2e-erp`) | accounts (create, rename, refuse a bad code, deactivate), journal (balanced entry, unbalanced and inactive-account entries refused), invoices (read, edit, settle in full and in two parts, too much refused), journal entries of each settlement, cash-flow, DRE and balance-sheet deltas, settlement refused in a closed period, paging |
| `crm` | `crm/leads`, `crm/leads/new`, `crm/leads/[id]`, `crm/agenda`, `crm/team` | lead → assignment → interaction → task → visit → agenda → stages → proposal sent and accepted → won; lead lost; list; team |
| `manager-settings` | `home`, `settings`, `settings/neighborhoods`, `publications`, `publications/[id]` | home; brand save refused for a member (only the tenant owner may edit it); neighborhood create, edit, duplicate refused, deactivate (gone from the public site), remove; publication draft from a property, edited, listed |

Not covered, with the reason:

- Approving charge proposals and rent adjustments: proposals and adjustments are only created by the
  leasing scheduler, which needs the cron secret this repository does not hold. The billing journey
  checks the queue against the API instead.
- Closing an ERP period: only the admin CLI closes one (database access). The journey uses a period
  the ERP fixture of the workspace suite already closed in the `e2e-erp` tenant.
- Brand save by the tenant owner: identity test sessions only sign in the e2e broker, a member.
- Publication review, approval and withdrawal: they need a consent record reference for the scope.
- A guarantor recorded as a client: the people search and the guarantor picker cannot find it. Its
  name is sealed (only the "Private client" placeholder is searchable) and its e-mail is not matched
  by the search. The journeys use a guarantor that is also a tenant, which the search finds by name.

## Auth for protected journeys

`login()` in `playwright/journeys/support.ts` calls the identity test-session endpoint and sets the
session cookie on the dev gateway origin, which serves the site, `/manager` and `/sourcing`.

Identity test sessions know two account types, `broker` and `customer`. The protected journeys
(`broker-pipeline` and the Manager journeys) sign in as the e2e broker, which holds the Manager
modules. The `erp` journey signs the same broker into the dev tenant `e2e-erp`, kept for ERP tests.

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
