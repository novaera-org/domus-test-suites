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

## Quick start

```bash
npm install
npx playwright install chromium

# Run all journeys
npm run journeys

# Run with HTML report
npm run journeys:html

# Run Playwright directly
npm test
```

## Environment variables

```bash
DOMUS_DEV_URL=https://domustech-app-dev.vercel.app
```

## Adding a new journey

1. Add the journey definition to `scenarios/journeys.yml`
2. Create a new test file in `playwright/journeys/` using the runner
3. Add the project to `playwright.config.ts`

## Reports

After running `npm run journeys:html`, open the generated HTML report in your browser.
It contains:
- Journey name and overall status
- Step-by-step execution with screenshots
- Pass/fail status per step
- Duration per step
- Error details if any step failed
