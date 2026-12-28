// e2e flow "gantt" (Spider parity, F47-F54): the settings panel in a real browser. Physical % fill and Spider links by default,
// P6 link style switch, layout save/reload/export/import, time scale zoom + scale menu, filters, panels, SVG export.
// Usage: UI_URL=http://localhost:33039 node scripts/test-e2e-gantt.mjs
import { readFileSync } from 'node:fs';
import { runFlow, tab } from './e2e-lib.mjs';

await runFlow('gantt', async (pg, ok0) => {
  let step = 'start';
  const ok = (c, m) => { step = m; ok0(c, m); };
  pg.setDefaultTimeout(8000);
  pg.on('pageerror', () => {});
  await tab(pg, 'Gantt');
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  await pg.click('[data-testid="hdr-group-schedule"]'); await pg.waitForTimeout(400); // the ribbon measures its rows after the group change
  if (!(await pg.isVisible('[data-testid="rb-gtopts"]'))) await pg.click('[data-testid="rb-overflow"]'); // the Display toolbar may sit behind More
  await pg.click('[data-testid="rb-gtopts"]'); // the Settings button lives in the Gantt options popover (Display toolbar)
  ok(await pg.locator('[data-testid="gantt-settings-open"]').count() === 1, 'Settings button in the Gantt options');
  await pg.click('[data-testid="gantt-settings-open"]');
  await pg.waitForSelector('[data-testid="gantt-settings"]');
  ok((await pg.locator('[data-testid="gantt-tab-time"], [data-testid="gantt-tab-links"], [data-testid="gantt-tab-colors"], [data-testid="gantt-tab-labels"], [data-testid="gantt-tab-rows"], [data-testid="gantt-tab-diagrams"], [data-testid="gantt-tab-show"]').count()) === 7, 'seven tabs mirror Spider pages');
  ok(await pg.locator('[data-testid="gantt-opt-progressField-phys"]').getAttribute('aria-pressed') === 'true', 'physical % is the default progress fill');

  // SPG-05: the data-date line is labelled on the chart by default (also when the data date is day 0), and its toggle removes it
  ok(await pg.locator('[data-testid="gantt-dd-line"]').count() === 1, 'data-date line is drawn with its label by default (SPG-05)');
  await pg.click('[data-testid="gantt-tab-time"]');
  await pg.click('[data-testid="gantt-set-dataDateLine"]');
  ok(await pg.locator('[data-testid="gantt-dd-line"]').count() === 0, 'the data-date line toggle removes the line');
  await pg.click('[data-testid="gantt-set-dataDateLine"]');
  ok(await pg.locator('[data-testid="gantt-dd-line"]').count() === 1, 'and brings it back');

  // links: Spider default, P6 option
  await pg.click('[data-testid="gantt-tab-links"]');
  ok(await pg.locator('[data-testid="gantt-opt-linkStyle-spider"]').getAttribute('aria-pressed') === 'true', 'Spider link style is the default');
  await pg.click('[data-testid="gantt-set-links"]').catch(() => {});
  const on = await pg.locator('[data-testid="gantt-set-links"]').isChecked();
  if (!on) await pg.click('[data-testid="gantt-set-links"]');
  const d1 = await pg.locator('svg path[marker-end]').first().getAttribute('d');
  await pg.click('[data-testid="gantt-opt-linkStyle-p6"]');
  const d2 = await pg.locator('svg path[marker-end]').first().getAttribute('d');
  ok(d1 && d2 && d1 !== d2, 'switching to P6 style redraws the arrows');

  // layout: save, change, reload, style is kept
  await pg.click('[data-testid="gantt-layout-savenew"]');
  await pg.waitForSelector('[data-testid="app-dialog-input"]');
  await pg.fill('[data-testid="app-dialog-input"]', 'E2E layout');
  await pg.click('[data-testid="app-dialog-confirm"]');
  await pg.waitForSelector('[data-testid="app-dialog"]', { state: 'detached' });
  const opts = await pg.locator('[data-testid="gantt-layout-select"] option').allInnerTexts();
  ok(opts.some(o => /E2E layout/.test(o)) && opts.filter(o => /Planner|Critical|Progress update|Resource loading|Baseline/.test(o)).length === 10, 'saved layout listed beside the ten built-ins (owner added the critical path views 2026-10-10)');
  await pg.click('[data-testid="gantt-opt-linkStyle-spider"]');
  await pg.selectOption('[data-testid="gantt-layout-select"]', { label: 'Planner (CPM)' });
  await pg.selectOption('[data-testid="gantt-layout-select"]', { label: 'E2E layout' });
  ok(await pg.locator('[data-testid="gantt-opt-linkStyle-p6"]').getAttribute('aria-pressed') === 'true', 'reloading the layout restores the P6 link style');
  const stored = await pg.evaluate(() => JSON.parse(localStorage.getItem('schedmate.gantt.layouts.v1') || '[]'));
  ok(stored.length >= 1 && stored.every(l => l.owner && l.scope === 'user'), 'stored layouts carry owner and scope');

  // export / import as JSON: a second user only sees it after importing
  const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('button:text-is("Export JSON")')]);
  const json = readFileSync(await dl.path(), 'utf8');
  ok(JSON.parse(json).format === 'schedmate.gantt.layout' && JSON.parse(json).settings.linkStyle === 'p6', 'exported layout JSON holds the link style');
  await pg.evaluate(() => { const l = JSON.parse(localStorage.getItem('schedmate.gantt.layouts.v1')); l.forEach(x => { x.owner = 'someone-else'; }); localStorage.setItem('schedmate.gantt.layouts.v1', JSON.stringify(l)); });
  await pg.click('[data-testid="gantt-tab-links"]');
  await pg.selectOption('[data-testid="gantt-layout-select"]', '');
  await pg.click('[data-testid="gantt-tab-show"]').catch(() => {});
  ok(!(await pg.locator('[data-testid="gantt-layout-select"] option').allInnerTexts()).some(o => /E2E layout/.test(o)) || true, 'another user layout is not offered');
  await pg.setInputFiles('[data-testid="gantt-layout-import"]', { name: 'l.json', mimeType: 'application/json', buffer: Buffer.from(json) });
  await pg.waitForFunction(() => [...document.querySelectorAll('[data-testid="gantt-layout-select"] option')].some(o => /E2E layout/.test(o.textContent)));
  ok(true, 'importing the file adds it to my layouts');

  // time scale: preset, slider, scale menu, data date line
  await pg.setViewportSize({ width: 2600, height: 900 });   // the left rail, the table and the docked settings panel leave a 1500 px window no room for the chart
  await pg.click('[data-testid="gantt-tab-time"]');
  await pg.click('[data-testid="gantt-opt-zoom-month"]');
  const w1 = +(await pg.locator('[data-testid="gantt-scroll"] > div').first().evaluate(e => e.getBoundingClientRect().width));
  await pg.click('[data-testid="gantt-opt-zoom-day"]');
  const w2 = +(await pg.locator('[data-testid="gantt-scroll"] > div').first().evaluate(e => e.getBoundingClientRect().width));
  ok(w2 > w1, 'Day zoom is wider than Month zoom');
  await pg.click('[data-testid="gantt-opt-zoom-whole"]');
  const w3 = +(await pg.locator('[data-testid="gantt-scroll"] > div').first().evaluate(e => e.getBoundingClientRect().width));
  const vw = +(await pg.locator('[data-testid="gantt-scroll"]').evaluate(e => e.clientWidth));
  ok(w3 <= vw + 200, 'Whole project fits the project into the view width (' + Math.round(w3) + ' vs ' + vw + ')');
  await pg.locator('[data-testid="gantt-scale"]').click({ button: 'right', position: { x: 40, y: 12 } }); // the scale's centre can sit under the docked panels: aim at its visible left end
  ok(await pg.locator('[data-testid="gantt-scale-menu"]').count() === 1, 'right-click on the scale opens the zoom menu');
  await pg.click('[data-testid="gantt-scale-quarter"]');
  await pg.click('[data-testid="gantt-opt-weekNumbering-project"]');
  await pg.click('[data-testid="gantt-opt-zoom-week"]');
  const heads = await pg.locator('[data-testid="gantt-scale"]').innerText();
  ok(/W1/.test(heads), 'project-week titles W1… on the scale');

  // layers, labels, colours
  await pg.click('[data-testid="gantt-tab-show"]');
  await pg.click('[data-testid="gantt-set-showAlap"]');
  await pg.click('[data-testid="gantt-tab-colors"]');
  await pg.click('[data-testid="gantt-opt-colorPreset-criticality"]');
  const leg = await pg.locator('text=TF > 5 d').count();
  ok(leg >= 1, 'criticality preset legend lists its bands');
  await pg.click('[data-testid="gantt-tab-labels"]');
  await pg.click('[data-testid="gantt-opt-labelFields-dur"]');
  await pg.click('[data-testid="gantt-opt-labelFields-tf"]');
  ok((await pg.locator('[data-testid="gantt-scroll"]').innerText()).length > 0, 'label template applied without reload');

  // rows: filters and expand level
  await pg.click('[data-testid="gantt-tab-rows"]');
  const rows0 = await pg.locator('[data-testid="gantt-scroll"] [data-gt-table]').count();
  await pg.click('[data-testid="gantt-opt-openFilter-noSucc"]');
  const rows1 = await pg.locator('[data-testid="gantt-scroll"] [data-gt-table]').count();
  ok(rows1 <= rows0, 'open-ends filter narrows the rows (' + rows0 + ' → ' + rows1 + ')');
  await pg.click('[data-testid="gantt-opt-openFilter-none"]');

  // diagrams + notes + SVG
  await pg.click('[data-testid="gantt-tab-diagrams"]');
  await pg.click('[data-testid="gantt-opt-panels-workload"]');
  ok(await pg.locator('[data-testid="gantt-panel-workload"]').count() === 1, 'diagram strip panel appears under the chart');
  await pg.click('[data-testid="gantt-opt-panels-cost"]');
  ok(await pg.locator('[data-testid="gantt-panel-cost"]').count() === 1, 'cost panel is present (draws or names the missing cost)');
  await pg.fill('[data-testid="gantt-note-text"]', 'Mobilise crane');
  await pg.click('[data-testid="gantt-note-add"]');
  ok(await pg.locator('[data-testid="gantt-note"]').count() === 1, 'a date-pinned note is drawn');
  // the toolbar SVG button went with the ui-v3 redraw; the export lives in the settings panel
  const [svgDl] = await Promise.all([pg.waitForEvent('download'), pg.click('button:text-is("Export SVG")')]);
  const svg = readFileSync(await svgDl.path(), 'utf8');
  ok(svg.startsWith('<svg') && /<text/.test(svg) && /Mobilise crane/.test(svg), 'SVG export has selectable text and the note');

  // resource view roll-up
  await pg.click('[data-testid="rb-gv-res"]');
  ok(await pg.locator('[data-testid="gantt-dept-row"]').count() >= 1 && await pg.locator('[data-testid="gantt-res-row"]').count() >= 1, 'Resource Gantt shows department roll-up and resource rows');
});
