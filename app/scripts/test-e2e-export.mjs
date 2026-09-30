// e2e flow "export" (T-08-05): the demo exports as CSV, P6 .xer and Spider .json, and the .xer re-imports
// with the same activity count. Usage: node scripts/test-e2e-export.mjs
import { runFlow, exportAs } from './e2e-lib.mjs';

await runFlow('export', async (pg, ok) => {
  const csv = await exportAs(pg, 'csv');
  const rows = csv.text.trim().split(/\r?\n/).length - 1;
  ok(rows > 0, 'CSV export: ' + csv.name + ' (' + rows + ' rows)');
  const xer = await exportAs(pg, 'xer');
  const taskTable = xer.text.split(/^%T\t/m).find(t => t.startsWith('TASK\r') || t.startsWith('TASK\n')) || '';
  const tasks = (taskTable.match(/^%R\t/gm) || []).length;
  ok(/^ERMHDR/.test(xer.text) && /%T\tTASK/.test(xer.text), 'P6 export: ' + xer.name + ' is an XER with a TASK table');
  const spj = await exportAs(pg, 'spj');
  const json = spj.text.replace(/^﻿/, '').trim(); // the export starts with a byte-order mark
  ok(json.startsWith('{') && !!JSON.parse(json), 'Spider export: ' + spj.name + ' is JSON');
  await pg.setInputFiles('[data-testid="import-input"]', { name: 'reimport.xer', mimeType: 'text/plain', buffer: Buffer.from(xer.text) });
  await pg.click('[data-testid="import-preview-confirm"]');
  const panel = pg.locator('[data-testid="import-panel"]');
  await panel.waitFor({ timeout: 60000 });
  const n = +(((await panel.innerText()).match(/ACTIVITIES\s+(\d+)/i) || [])[1] || 0);
  ok(tasks > 0 && n === tasks, 'the exported .xer re-imports all ' + n + ' activities of its TASK table (' + tasks + ')');
});
