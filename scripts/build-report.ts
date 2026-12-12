import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

interface JourneyResult {
  name: string;
  id: string;
  status: 'passed' | 'failed';
  steps: Array<{
    description: string;
    screenshot?: string;
    status: 'passed' | 'failed';
    duration: number;
    error?: string;
  }>;
  duration: number;
}

function buildHtmlReport(results: JourneyResult[]) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const reportPath = join(process.cwd(), 'playwright', 'reports', `visual-report-${timestamp}.html`);

  const totalSteps = results.reduce((acc, j) => acc + j.steps.length, 0);
  const passedSteps = results.reduce((acc, j) => acc + j.steps.filter(s => s.status === 'passed').length, 0);

  const journeysHtml = results.map(journey => {
    const stepsHtml = journey.steps.map(step => {
      const statusColor = step.status === 'passed' ? '#22c55e' : '#ef4444';
      const statusIcon = step.status === 'passed' ? '✅' : '❌';
      const screenshotHtml = step.screenshot
        ? `<div class="screenshot"><img src="${step.screenshot}" alt="Step screenshot" /></div>`
        : '';

      return `
        <div class="step ${step.status}">
          <div class="step-header">
            <span class="step-status" style="color: ${statusColor}">${statusIcon}</span>
            <span class="step-description">${step.description}</span>
            <span class="step-duration">${step.duration}ms</span>
          </div>
          ${screenshotHtml}
          ${step.error ? `<div class="step-error">${step.error}</div>` : ''}
        </div>
      `;
    }).join('');

    const journeyColor = journey.status === 'passed' ? '#22c55e' : '#ef4444';

    return `
      <div class="journey" style="border-left: 4px solid ${journeyColor}">
        <div class="journey-header">
          <h2>${journey.name}</h2>
          <span class="journey-id">${journey.id}</span>
          <span class="journey-status" style="color: ${journeyColor}; font-weight: bold;">
            ${journey.status === 'passed' ? 'PASSED' : 'FAILED'}
          </span>
          <span class="journey-duration">${journey.duration}ms</span>
        </div>
        <div class="steps">
          ${stepsHtml}
        </div>
      </div>
    `;
  }).join('');

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Domus Visual Test Report</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      background: #0f172a;
      color: #e2e8f0;
      padding: 2rem;
      line-height: 1.6;
    }
    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      padding: 2rem;
      border-radius: 12px;
      margin-bottom: 2rem;
    }
    .header h1 { font-size: 2rem; margin-bottom: 0.5rem; }
    .header .meta { opacity: 0.9; font-size: 0.9rem; }
    .summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1rem;
      margin-bottom: 2rem;
    }
    .summary-card {
      background: #1e293b;
      padding: 1.5rem;
      border-radius: 8px;
      border: 1px solid #334155;
    }
    .summary-card .label { font-size: 0.85rem; color: #94a3b8; }
    .summary-card .value { font-size: 2rem; font-weight: bold; margin-top: 0.5rem; }
    .journey {
      background: #1e293b;
      border-radius: 12px;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
      border: 1px solid #334155;
    }
    .journey-header {
      display: flex;
      align-items: center;
      gap: 1rem;
      margin-bottom: 1rem;
    }
    .journey-header h2 { font-size: 1.25rem; }
    .journey-id { color: #94a3b8; font-size: 0.85rem; }
    .journey-status { margin-left: auto; }
    .journey-duration { color: #94a3b8; font-size: 0.85rem; }
    .step {
      background: #0f172a;
      border-radius: 8px;
      padding: 1rem;
      margin-bottom: 0.75rem;
      border: 1px solid #1e293b;
    }
    .step.passed { border-left: 3px solid #22c55e; }
    .step.failed { border-left: 3px solid #ef4444; }
    .step-header {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.5rem;
    }
    .step-status { font-size: 1.2rem; }
    .step-description { flex: 1; }
    .step-duration { color: #64748b; font-size: 0.85rem; }
    .screenshot {
      margin-top: 0.75rem;
      border-radius: 8px;
      overflow: hidden;
      border: 1px solid #334155;
    }
    .screenshot img {
      width: 100%;
      height: auto;
      display: block;
    }
    .step-error {
      margin-top: 0.5rem;
      padding: 0.75rem;
      background: #450a0a;
      border-radius: 4px;
      color: #fca5a5;
      font-family: monospace;
      font-size: 0.85rem;
    }
  </style>
</head>
<body>
  <div class="header">
    <h1>🎯 Domus Visual Test Report</h1>
    <div class="meta">
      Generated: ${new Date().toLocaleString('pt-BR')} |
      Total journeys: ${results.length} |
      Passed: ${results.filter(r => r.status === 'passed').length} |
      Failed: ${results.filter(r => r.status === 'failed').length}
    </div>
  </div>

  <div class="summary">
    <div class="summary-card">
      <div class="label">Total Journeys</div>
      <div class="value">${results.length}</div>
    </div>
    <div class="summary-card">
      <div class="label">Passed</div>
      <div class="value" style="color: #22c55e">${results.filter(r => r.status === 'passed').length}</div>
    </div>
    <div class="summary-card">
      <div class="label">Failed</div>
      <div class="value" style="color: #ef4444">${results.filter(r => r.status === 'failed').length}</div>
    </div>
    <div class="summary-card">
      <div class="label">Total Steps</div>
      <div class="value">${totalSteps}</div>
    </div>
    <div class="summary-card">
      <div class="label">Steps Passed</div>
      <div class="value" style="color: #22c55e">${passedSteps}/${totalSteps}</div>
    </div>
  </div>

  <div class="journeys">
    ${journeysHtml}
  </div>
</body>
</html>`;

  mkdirSync(join(process.cwd(), 'playwright', 'reports'), { recursive: true });
  writeFileSync(reportPath, html);
  console.log(`\n📊 Report generated: file://${reportPath}`);
  return reportPath;
}

export { buildHtmlReport };
