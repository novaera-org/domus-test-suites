import { readFileSync, existsSync, mkdirSync, readdirSync } from 'fs';
import { join } from 'path';

interface JourneyResult {
  name: string;
  id: string;
  status: 'passed' | 'failed';
  steps: Array<{
    description: string;
    screenshotBefore?: string;
    screenshotAfter?: string;
    status: 'passed' | 'failed' | 'skipped';
    duration: number;
    error?: string;
  }>;
  duration: number;
}

function listScreenshots(journeyId: string): string[] {
  const dir = join(process.cwd(), 'playwright', 'reports', 'screenshots', journeyId.replace(/\s+/g, '-').toLowerCase());
  if (!existsSync(dir)) return [];
  return readdirSync(dir).sort().map((f) => join(dir, f));
}

export function buildHtmlReport() {
  const reportPath = join(process.cwd(), 'playwright', 'reports', 'visual-report.html');
  const screenshotsBase = join('playwright', 'reports', 'screenshots');

  // Read journeys from YAML
  const yamlPath = join(process.cwd(), 'scenarios', 'journeys.yml');
  const yaml = existsSync(yamlPath) ? readFileSync(yamlPath, 'utf-8') : '';
  const journeyBlocks = yaml.split(/^\s*- id:/m).slice(1);

  const journeysHtml = journeyBlocks.map((block) => {
    const id = block.split('\n')[0]?.trim() || 'unknown';
    const nameMatch = block.match(/name:\s*(.+)/);
    const name = nameMatch ? nameMatch[1].trim() : id;

    const screenshots = listScreenshots(id);
    const screenshotsHtml = screenshots
      .map((s) => {
        const relativePath = s.replace(/^.*playwright\/reports\//, '');
        const label = s.split('/').pop()?.replace('.png', '') || '';
        return `<div style="margin: 0.5rem 0;"><div style="color:#94a3b8;font-size:0.8rem;margin-bottom:0.25rem;">${label}</div><img src="../${relativePath}" style="max-width:100%;border-radius:8px;border:1px solid #334155;" /></div>`;
      })
      .join('');

    return `
      <div style="background:#1e293b;border-radius:12px;padding:1.5rem;margin-bottom:1.5rem;border:1px solid #334155;">
        <div style="display:flex;align-items:center;gap:1rem;margin-bottom:1rem;">
          <h2 style="font-size:1.25rem;">${name}</h2>
          <span style="color:#94a3b8;font-size:0.85rem;">${id}</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:1rem;">
          ${screenshotsHtml || '<div style="color:#64748b;">Nenhum screenshot capturado</div>'}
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
    img { max-width: 100%; height: auto; border-radius: 8px; }
  </style>
</head>
<body>
  <div class="header">
    <h1>🎯 Domus Visual Test Report</h1>
    <div class="meta">Generated: ${new Date().toLocaleString('pt-BR')}</div>
  </div>
  <div class="journeys">
    ${journeysHtml}
  </div>
</body>
</html>`;

  mkdirSync(join(process.cwd(), 'playwright', 'reports'), { recursive: true });
  const out = join(process.cwd(), 'playwright', 'reports', 'visual-report.html');
  const ws = require('fs').createWriteStream(out);
  ws.write(html);
  ws.end();
  console.log(`\n📊 Report generated: file://${out}\n`);
}

// Run directly (npx tsx scripts/build-report.ts); stay quiet when imported by run-journeys.
if (require.main === module) {
  buildHtmlReport();
}
