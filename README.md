# domus-test-suites

Visual BDD journey tests and E2E test suites for all Domus Tech modules.

## What this repo contains

- **Playwright journey tests** — BDD-style scenarios for the main user flows
- **Screenshots at every step** — automatic capture before/after each step
- **HTML reports** — self-contained visual evidence of test execution
- **Journeys:** broker portal (feed, claim, pipeline, portal search, account, sign-out, pages before
  sign-in), public site (catalog and filters, property detail, neighborhoods, city guide, tools and
  guides, institutional pages, menus, language, feature-gated pages), owner listing flow, privacy,
  Manager cadastros and leasing. See the coverage tables below.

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
scripts/devbox.sh run -- npx playwright test --project=site-catalog --reporter=line
scripts/devbox.sh run -- npx playwright test --project=site-guides --reporter=line
scripts/devbox.sh run -- npx playwright test --project=sourcing-public --reporter=line

# run protected journeys (requires E2E_LOGIN_SECRET)
scripts/devbox.sh run -- npx playwright test --project=broker-portal --reporter=line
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

### Broker portal (Domus Sourcing, `/sourcing/pt-BR`)

Expected values come from the broker API the pages read (`/sourcing/api/v1/...`), never from the page.

| Page | Journey (project) | What is checked |
|------|-------------------|-----------------|
| `/` (landing) | `sourcing-public` | h1, links to the owner form, the search and the feed |
| `/sign-in` | `sourcing-public` | magic link for an address without account shows the neutral "sent" text |
| `/sign-in/verify` | `sourcing-public` | without a token: "Link inválido ou expirado" |
| `/listings`, `/search`, `/pipeline`, `/account` signed out | `sourcing-public` | each one lands on `/sign-in` |
| Language switch | `sourcing-public` | pt-BR to en and back, h1 in each language |
| `/privacy`, `/privacy/request` | `sourcing-public` | policy h1 and contact; request form options and fields (not submitted) |
| `/remove-data`, `/unsubscribe` | `sourcing-public` | an invalid link is refused with the exact message |
| `/verify-contact` | `sourcing-public` | form with the e-mail and SMS channels |
| `/list-property` | `sourcing-public` | hands the owner to the public site form |
| `/listings` | `broker-portal` (`broker-feed`) | nav per flags, cards equal to `GET listings`; filters rent, apartment, price (empty state) |
| `/listings/[id]` | `broker-portal` (`broker-feed`) | claim of an open listing ("Quero captar (n)"), owner contact, status moved to Contatado with a note, reload |
| `/pipeline` | `broker-portal` | every status section equals `GET pipeline`: count, titles, kind badge |
| `/search` (flag `scraped_search`) | `broker-portal` (`broker-search`) | default focus, rent, bedrooms, unknown word (empty state), clear; results equal `GET scraped-listings`; flag off: no nav link and 404 |
| `/search/[id]` | `broker-portal` (`broker-search`) | h1 and original link from the API, status moved with a note, history entry after reload |
| `/account` | `broker-portal` (`broker-account`) | h1 = broker name, region checkboxes = `GET regions`, toggle saved and restored |
| `/account/privacy` | `broker-portal` (`broker-account`) | export download carries the broker e-mail; deletion refused for a wrong e-mail |
| `/admin`, `/admin/*` | `broker-portal` (`broker-account`) | the e2e broker is not an admin (`admin/overview` 403): every admin page sends it to the feed, no Admin link |
| Account menu and sign-out | `broker-portal` (`broker-account`) | menu items, "Sair" lands on `/sign-in`, `GET me` 401, `/pipeline` sends to sign-in |

Not covered, on purpose: "Ver telefone" on a portal listing (it reveals a real third party's phone),
submitting the privacy request (it creates a request and sends a code), `/brand` (404 outside
development builds), saved searches (the portal has no such feature).

The claim is permanent: each run claims one more owner listing that is still open to the e2e broker.
When the dev feed has none left, the step fails and says so; a new owner listing must be approved in
`/sourcing/pt-BR/admin/review` by a portal admin.

### Public site (`/pt-BR`)

City, neighborhoods and listings differ per tenant: they are read from the pages and the public
tenant settings, never written in the tests.

| Page | Journey (project) | What is checked |
|------|-------------------|-----------------|
| `/` | `site-catalog`, `public-pages` | h1 with tenant city and name; home search for rent; header menus (every link answers 200) |
| `/properties` | `site-catalog` | count = cards; filters sale, rent, each type (every listing under exactly one), neighborhood, sale price band, 2+ bedrooms, 1+ parking: each shows exactly the matching cards; empty state |
| `/properties/[slug]` | `site-catalog` | h1, rent and facts equal the card, photo counter and next photo, back to the catalog |
| `/neighborhoods` | `site-guides` (`site-territory`) | h1 count = listed neighborhoods |
| `/neighborhoods/[slug]` | `site-guides` (`site-territory`) | report heading, the four tabs, "Alugar em" opens the catalog filtered to it |
| `/city` | `site-guides` (`site-territory`) | h1, map view to satellite, zoom, map point chips, neighborhood count |
| `/tools/financing` | `site-guides` (`site-tools`) | SAC and Price figures computed by the test |
| `/tools/rent-adjustment` | `site-guides` (`site-tools`) | IPCA result computed from the SGS 433 series |
| `/renting-guide` | `site-guides` (`site-tools`) | h1, steps and FAQ, link to the rent tool |
| `/buying-guide` | `site-guides` (`site-tools`) | ITBI at the rate the page states, total, financing simulator |
| `/list-property` | `owner-portal` | visitor: step 1 then e-mail sign-in (invalid e-mail refused, back keeps data); owner: steps 1 to 4 |
| `/owner-portal`, `/owner-portal/thanks` | `owner-portal` | without session back to step 1 with the notice; DTU protocol, title and status checked in the customer API |
| `/account/verify`, `/account/terms` | `public-pages` | h1 and content |
| `/about`, `/brokers`, `/domus-pro`, `/retrofit`, `/privacy` | `public-pages`, `privacy` | h1 and the page's own content; brokers page leads to the broker sign-in |
| `/en` | `public-pages` (`public-navigation`) | language switch to English and back, `lang` and h1 |
| `/insurance`, `/valuation`, `/simulador-retrofit` and every other flagged page | `public-pages` (`public-features`) | 200 when the tenant feature is on, exactly 404 with the not-found page when off |

Not covered, on purpose: photo upload in the owner flow (Vercel Blob challenges CI runner addresses,
founder decision 2026-11-27); sending the owner sign-in link (protected by a captcha).

### Manager (require auth + deploy)

| App | Route | Status |
|-----|-------|--------|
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
(`broker-portal`, `manager-cadastros`, `leasing`) sign in as the e2e broker, which holds the
Manager modules; `owner-portal` signs in as the e2e owner (customer).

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
