// F28: command palette, hotkey sheet, remap, platform table, registry coverage, Spider keys.
export default async function f28(h) {
  const { pg, T, ok, app } = h;
  console.log('F28');
  await h.toGantt();
  // the key dispatcher is a lazy chunk (quick/QuickAccess.jsx): press again until it has mounted
  for (let i = 0; i < 40 && !(await pg.locator(T('wq-palette')).count()); i++) { await pg.keyboard.press('Control+k'); await pg.waitForTimeout(200); }
  await pg.waitForSelector(T('wq-palette'));
  await pg.waitForFunction(() => document.activeElement?.getAttribute('data-testid') === 'wq-palette-input');
  ok(await pg.locator(T('wq-palette-input')).evaluate(el => el === document.activeElement), 'Ctrl+K opens the palette with the search box focused');
  ok(await pg.locator('[data-testid^="wq-pal-row-"]').count() >= 6, 'empty query lists suggestions');
  await pg.fill(T('wq-palette-input'), 'level');
  ok(await pg.locator(T('wq-pal-row-level')).count() === 1, 'search "level" finds the level command');
  const level = pg.getByTestId('wq-pal-row-level');
  const mac = await pg.evaluate(() => /^Mac/i.test(navigator.platform));
  const ctrl = mac ? 'Cmd' : 'Ctrl', alt = mac ? 'Opt' : 'Alt';
  ok(await level.locator('kbd').innerText() === ctrl + '+F9' && await level.locator('.cmdp-path').innerText() === 'Scheduling', 'a result shows its shortcut chip and scheduling category');
  await pg.fill(T('wq-palette-input'), 'project window');
  await pg.waitForSelector(T('wq-pal-row-open:U01')).catch(() => {});
  ok(await pg.locator('[data-testid="wq-pal-row-open:U01"], [data-testid="wq-pal-row-project-window"]').count() >= 1, 'the palette reaches the feature screens');
  await pg.fill(T('wq-palette-input'), 'delete');
  await pg.waitForSelector(T('wq-pal-row-delete-rows'));
  ok(await pg.getAttribute(T('wq-pal-row-delete-rows'), 'aria-disabled') === 'true' && /Select one or more/.test(await pg.innerText(T('wq-pal-why-delete-rows'))), 'a command that cannot run is greyed with the reason');
  const disabled = pg.getByTestId('wq-pal-row-delete-rows');
  await disabled.hover();
  await disabled.and(pg.locator('[aria-selected="true"]')).waitFor();
  await pg.getByTestId('wq-palette-input').press('Enter');
  await pg.getByTestId('wq-palette-flash').waitFor();
  ok(await pg.locator(T('wq-palette')).count() === 1 && /Select one or more/.test(await pg.innerText(T('wq-palette-flash'))), 'Enter on a disabled command keeps the palette open and says why');
  await pg.fill(T('wq-palette-input'), 'exit');
  ok(/no Exit/.test(await pg.innerText(T('wq-pal-why-exit'))), 'a not-available command shows its registry reason');
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('wq-palette')).count() === 0, 'Esc closes the palette');

  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'cpm');
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => /Schedule calculated|CPM calculated/.test(document.body.innerText));
  ok(true, 'Enter runs Calculate CPM from the palette');

  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'hotkeys');
  await pg.keyboard.press('Enter');
  await pg.waitForSelector(T('f28-sheet'));
  ok(await pg.locator('[data-testid^="f28-row-"]').count() === 52, 'the hotkey sheet lists the 52 Spider rows');
  const order = await pg.locator('[data-testid^="f28-row-"]').evaluateAll(els => els.map(e => Number(e.getAttribute('data-testid').slice(8))));
  ok(order.join() === Array.from({ length: 52 }, (_, i) => i + 1).join(), 'rows are in the 17.6 order');
  ok(/Alt\+Shift\+Enter/.test(await pg.innerText(T('f28-row-7'))), 'the F5 row says which key replaces it');
  await pg.fill(T('f28-search'), 'F9');
  ok(await pg.locator('[data-testid^="f28-row-"]').count() >= 2, 'the sheet is searchable by key');
  await pg.fill(T('f28-search'), '');
  await pg.selectOption(T('f28-status'), 'na'); // board A-04: the filter is a Status select
  ok(await pg.locator('[data-testid^="f28-row-"]').count() >= 3 && await pg.locator('[data-status="built"]').count() === 0, 'filter: not available');
  await pg.selectOption(T('f28-status'), 'all');
  await h.shot('f28-sheet');

  await pg.click(T('f28-tab-keyboard'));
  await pg.click(T('f28-change-peaks'));
  await pg.locator(T('f28-capture')).press('Control+F9');
  ok(/already bound to/.test(await pg.innerText(T('f28-conflict'))), 'a conflicting key is warned about with the other command');
  await pg.click(T('f28-cancel'));
  await pg.click(T('f28-change-peaks'));
  await pg.locator(T('f28-capture')).press('F2');
  ok(/window manager/.test(await pg.innerText(T('f28-conflict'))), 'a window-host key cannot be taken');
  await pg.click(T('f28-cancel'));
  ok(await pg.locator(T('ws-win-U01')).count() === 0, 'pressing a key in the capture field does not run it');
  await pg.click(T('f28-change-peaks'));
  await pg.locator(T('f28-capture')).press('Control+Alt+q'); // Ctrl+Alt+P is the inspector's Props key (shell/keys.js), so it cannot carry a command
  ok(await pg.locator(T('f28-yours-peaks')).innerText() === ctrl + '+' + alt + '+Q' && /differs/.test(await pg.innerText(T('f28-parity-peaks'))), 'a free key is bound at once, parity says differs');
  ok(await app(() => !!localStorage.getItem('airl.ws.keymap.v1:local')), 'the remap is stored per user');
  // the remapped key now runs the command, the old one does not
  await h.toGantt();
  await app(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, view: 'act' } })));
  await pg.keyboard.press('Control+Alt+q');
  await pg.waitForFunction(() => window.__wsApp.state.gantt.view === 'res');
  ok(true, 'the remapped key runs Peak workloads');
  await app(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, view: 'act' } })));
  await pg.keyboard.press('Control+F8');
  await pg.waitForTimeout(150);
  ok(await app(() => window.__wsApp.state.gantt.view) === 'act', 'the old key no longer runs it');
  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'hotkeys');
  await pg.keyboard.press('Enter');
  await pg.click(T('f28-tab-keyboard'));
  await pg.click(T('f28-reset-peaks'));
  ok(/same as Spider/.test(await pg.innerText(T('f28-parity-peaks'))), 'Reset restores the Spider default');
  await pg.click(T('f28-change-peaks'));
  await pg.locator(T('f28-capture')).press('Control+F9');
  await pg.click(T('f28-replace'));
  ok(await pg.locator(T('f28-yours-peaks')).innerText() === ctrl + '+F9' &&
    await pg.getByTestId('f28-yours-level').count() === 0, 'Replace moves the key and clears the other command');
  await pg.click(T('f28-reset-all'));
  ok(/0 changed/.test(await pg.innerText(T('f28-changed'))), 'Reset to Spider defaults clears every remap');
  // export / import round trip
  await pg.click(T('f28-change-cpm'));
  await pg.locator(T('f28-capture')).press('Control+Alt+j');
  const dumped = await app(() => localStorage.getItem('airl.ws.keymap.v1:local'));
  ok(JSON.parse(dumped).cpm[0] === 'Ctrl+Alt+J', 'the remap is saved as canonical JSON');
  await pg.setInputFiles(T('f28-import-file'), { name: 'k.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ v: 1, keys: { cpm: ['Ctrl+Alt+K'] } })) });
  await pg.waitForSelector(T('f28-msg'));
  ok(/1 commands remapped/.test(await pg.innerText(T('f28-msg'))) && await pg.locator(T('f28-yours-cpm')).innerText() === ctrl + '+' + alt + '+K', 'JSON import applies the keymap');
  await pg.setInputFiles(T('f28-import-file'), { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
  await pg.waitForFunction(() => /not a (SchedMate|Solvarium) keymap/.test(document.body.innerText));
  ok(true, 'a file that is not a keymap is refused with a message');
  await pg.click(T('f28-reset-all'));
  await pg.click(T('f28-tab-platforms'));
  ok(await pg.locator('[data-testid^="f28-pc-"]').count() >= 14, 'the per-platform conflict table');
  await pg.click(T('f28-plat-mac'));
  ok(/Cmd/.test(await pg.innerText(T('f28-pc-Ctrl+S'))) && /Ctrl to Cmd/.test(await pg.innerText(T('f28-mac-note'))), 'macOS shows Cmd');
  await pg.click(T('f28-plat-win'));
  await pg.click(T('f28-tab-registry'));
  ok(Number(await pg.innerText(T('f28-cov-handled'))) >= 70 && Number(await pg.innerText(T('f28-cov-na'))) >= 2 && await pg.locator(T('f28-doc-api')).count() === 1, 'registry coverage and the data structure / API page');
  await h.shot('f28-registry');
  await pg.click(T('ws-close-F28')).catch(() => {});
  await pg.waitForTimeout(100);

  const before = await h.makespan();
  await pg.keyboard.press('F9');
  await pg.waitForFunction(() => /Schedule calculated|CPM calculated/.test(document.body.innerText));
  ok(true, 'F9 recalculates CPM');
  await pg.keyboard.press('Control+F8');
  await pg.waitForFunction(() => window.__wsApp.state.gantt && window.__wsApp.state.gantt.view === 'res');
  ok(true, 'Ctrl+F8 shows the peak workloads (Gantt resources)');
  await app(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, view: 'act' } })));
  await pg.keyboard.press('F8');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'timecost');
  ok(true, 'F8 opens the cost view');
  await h.toGantt();
  await pg.keyboard.press('Alt+2');
  await pg.waitForFunction(() => window.__wsApp.state.gantt && window.__wsApp.state.gantt.expandLevel === 2);
  ok(true, 'Alt+2 expands the WBS to level 2');
  await pg.keyboard.press('Escape'); // Alt+2 is also the rail's slot-2 key (U03): its flyout opens beside the Gantt's own expand
  await app(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, expandLevel: null, collapsed: {} } })));
  await pg.keyboard.press('F4');
  await pg.waitForSelector(T('f16-text'), { timeout: 30000 });
  ok(true, 'F4 opens the Import from text dialog (A-04, I-03: in F16)'); await app(() => window.__wsApp.wsClose('F16'));
  ok(before === await h.makespan(), 'navigation keys leave the schedule alone');
}
