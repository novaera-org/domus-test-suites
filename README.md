# domus-test-suites

Visual BDD journey tests and E2E test suites for all Domus Tech modules.

## What this repo contains

- **Playwright journey tests** — BDD-style scenarios for the main user flows
- **Screenshots at every step** — automatic capture before/after each step
- **HTML reports** — self-contained visual evidence of test execution
- **5 core journeys:**
  1. Owner Portal — Submit Property
  2. Broker Pipeline — Search and Claim
  3. Manager Cadastros — Create Person and Property
  4. Leasing — Contract Activation and ERP
  5. Privacy — LGPD Data Request

## Structure

```
playwright/
  journeys/          # BDD journey specs (one per journey)
  fixtures/          # Test data and helpers
  reports/           # Screenshots, HTML reports, JSON results
scenarios/
  journeys.yml       # Journey definitions in BDD format
scripts/
  run-journeys.ts    # Execute all journeys with screenshots
  build-report.ts    # Generate HTML report from results
docs/
  README.md          # How to add new journeys
```

## Running (always on Contabo)

Tests run on the Contabo dev box via `scripts/devbox.sh`. Do not run Playwright locally.

```bash
# from domus-test-suites
scripts/devbox.sh run -- npx playwright test --reporter=line

# with HTML report
scripts/devbox.sh run -- npx playwright test --reporter=html

# run + build visual report with embedded screenshots
scripts/devbox.sh run -- npm run test:visual
```

Outputs:
- `playwright/reports/html-report/` — Playwright HTML report
- `playwright/reports/screenshots/<journey-slug>/` — raw PNG screenshots
- `playwright/reports/visual-report.html` — custom report with embedded evidence
- `test-results/` — per-test videos/traces on failure

## Environment variables

```bash
# Target dev environment
DOMUS_DEV_URL=https://domustech-app-dev.vercel.app

# Optional: enables auth for protected journeys
E2E_LOGIN_SECRET=<same secret as e2e suite>
E2E_IDENTITY_URL=https://domus-identity.vercel.app
E2E_TENANT=domus
```

## Adding a new journey

1. Add the journey definition to `scenarios/journeys.yml`
2. Create a new test file in `playwright/journeys/` using the runner
3. Add the project to `playwright.config.ts`

## Reports

After running tests, open the generated HTML report in your browser.
It contains:
- Journey name and overall status
- Step-by-step execution with screenshots
- Pass/fail status per step
- Duration per step
- Error details if any step failed
