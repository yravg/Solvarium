// e2e flow "import" (T-08-05): a generated P6 .xer goes through the import preview into the app, and the
// Gantt, switcher and CSV export show the imported activities. Usage: node scripts/test-e2e-import.mjs
import * as E from '../src/engine/engine.js';
import { projectToXER } from '../src/io/xer.js';
import { synthProject } from './synth-fixtures.mjs';
import { runFlow, tab, exportAs } from './e2e-lib.mjs';

const project = synthProject(77, 25), cpm = E.solveCPM(project);
const xer = projectToXER(project, cpm, { cpm, start: '2027-01-04' });

await runFlow('import', async (pg, ok) => {
  await pg.setInputFiles('[data-testid="import-input"]', { name: 'e2e-import.xer', mimeType: 'text/plain', buffer: Buffer.from(xer) });
  await pg.click('[data-testid="import-preview-confirm"]');
  const panel = pg.locator('[data-testid="import-panel"]');
  await panel.waitFor({ timeout: 60000 });
  const n = +(((await panel.innerText()).match(/ACTIVITIES\s+(\d+)/i) || [])[1] || 0);
  ok(n >= 25, 'import panel counts the activities (' + n + ')');
  await panel.locator('button[title="Close"]').click();
  ok(/XER/.test(await pg.locator('[data-testid="switcher"]').innerText()), 'the switcher shows the imported XER');
  await tab(pg, 'Gantt');
  const csv = (await exportAs(pg, 'csv')).text;
  const ids = project.activities.map(a => a.id);
  ok(ids.every(id => csv.includes(id)), 'the CSV export lists all ' + ids.length + ' imported activity ids');
});
