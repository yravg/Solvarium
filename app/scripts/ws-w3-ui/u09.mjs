// U09: workspace presets by role (apply, preview, undo, never closes a window, my presets, role defaults, layout lock) and focus mode.
export default async function u09(h) {
  const { pg, T, ok, app } = h;
  console.log('U09');
  await h.toGantt();
  // stub screens for the ids the presets reference (the real ones land with the other clusters)
  await app(() => {
    const A = window.__wsApp, R = window.__wsReact;
    for (const id of ['F01', 'F15', 'F03', 'F21', 'F36', 'F31', 'F17', 'F14', 'F32', 'F46']) {
      A.wsRegister({ id, name: 'Stub ' + id, category: 'plan', state: 'available', minRole: 'viewer', keywords: [], stories: [], hotkey: null, singleton: true, size: { w: 420, h: 280 }, dock: null, icon: null,
        load: () => Promise.resolve({ default: () => R.createElement('div', { 'data-testid': 'stub-' + id, style: { padding: 12 } }, 'stub ' + id) }) });
    }
  });
  const wsOf = () => app(() => { const s = window.__wsApp.state.ws; return { wins: Object.keys(s.wins), groups: s.groups.map(g => ({ keys: g.keys, mode: g.mode, zone: g.zone, min: g.min })) }; });
  // UX-13 tucks the floating window into the tray a moment after a screen switch: bring it back, then click
  const uclick = async id => { for (let i = 0; i < 20 && !(await pg.locator(T(id)).isVisible()); i++) { if (await pg.locator('[data-testid^="ws-restore-"]').count()) await pg.click('[data-testid^="ws-restore-"]'); else await pg.waitForTimeout(200); } await pg.click(T(id)); };
  const pinsOf = () => app(() => JSON.parse(localStorage.getItem('airl.ws.pins.v1:local') || '[]'));
  await app(() => window.__wsApp.wsOpen('U06'));
  await app(() => window.__wsApp.wsOpen('U09'));
  await pg.waitForSelector(T('u09'));
  ok(await pg.locator('[data-testid^="u09-card-"]').count() === 6, 'six preset cards');
  ok(await pg.locator('.u09-thumb').count() >= 6, 'each card has a layout thumbnail');
  ok(/Planner/.test(await pg.innerText(T('u09-card-planner'))) && /Viewer/.test(await pg.innerText(T('u09-card-viewer'))) && /Cost controller/.test(await pg.innerText(T('u09-card-cost'))), 'Planner, Scheduler, Cost controller, Risk analyst, Manager, Viewer');
  await h.shot('u09-window');

  // an edit pending in the project: a preset switch must not touch the project undo
  const base = await h.makespan();
  await app(() => { const a = window.__wsApp, p = JSON.parse(JSON.stringify(a.project)); p.activities.find(x => x.id === 'A14').dur = 11; a.wsCommit(p, 'Test edit'); });
  const edited = await h.makespan();
  ok(edited >= base && await app(() => !!window.__wsApp._undo), 'an edit is pending its undo');

  await pg.click(T('u09-apply-planner'));
  await pg.waitForSelector(T('ws-dock-right'));
  const w1 = await wsOf();
  ok(w1.groups.some(g => g.keys.includes('F01') && g.mode === 'dock' && g.zone === 'right') && w1.groups.some(g => g.keys.includes('F31') && g.zone === 'bottom'), 'Planner docks activity properties right and the undo list below');
  ok(w1.wins.includes('U06') && w1.groups.find(g => g.keys.includes('U06')).min === true, 'the floating window the preset does not use is minimised, not closed');
  ok(w1.wins.includes('U09') && !w1.groups.find(g => g.keys.includes('U09')).min, 'the window you are working in stays');
  ok((await pinsOf()).join() === 'F01,F15,F03,F21,F36', 'the rail items are the preset\'s');
  ok(await app(() => window.__wsApp.state.tab) === 'gantt' && /Planner/.test(await pg.innerText(T('u09-active'))) && await pg.locator(T('u09-on-planner')).count() === 1, 'the default view is set and the active preset is marked');
  ok(await pg.locator(T('wq-note')).count() === 1 && await h.makespan() === edited, 'the strip offers Undo; the schedule is untouched');
  await h.shot('u09-applied');
  await pg.click(T('wq-note-undo'));
  await pg.waitForFunction(() => !JSON.parse(localStorage.getItem('airl.ws.pins.v1:local') || '[]').length);
  const w0 = await wsOf();
  ok(!w0.wins.includes('F01') && !w0.groups.find(g => g.keys.includes('U06')).min, 'Undo restores the workspace: F01 closed again, U06 back');
  ok(await app(() => !!window.__wsApp._undo && window.__wsApp._undo.label === 'Test edit'), 'the project undo step was never replaced by the preset');
  await app(() => window.__wsApp.undo()); await pg.waitForTimeout(80);
  ok(await h.makespan() === base, 'and it still undoes the project edit');

  // scheduler: the Gantt in resource mode, windows left and bottom, screens that do not exist are listed
  await pg.click(T('u09-preview-scheduler'));
  const missing = await app(() => ['F17', 'F11', 'F14', 'F51', 'F44', 'F18'].filter(id => !window.__wsApp.wsFeature(id)));
  ok(/F17/.test(await pg.innerText(T('u09-prev-rail'))) && /F17/.test(await pg.innerText(T('u09-prev-wins'))) && (missing.length ? (await pg.innerText(T('u09-prev-skipped'))).includes(missing[0]) : await pg.locator(T('u09-prev-skipped')).count() === 0), 'preview: rail items, windows, and the screens not in this build (' + (missing.join(', ') || 'none') + ')');
  await pg.click(T('u09-apply-scheduler'));
  await pg.waitForFunction(() => window.__wsApp.state.gantt && window.__wsApp.state.gantt.view === 'res');
  const w2 = await wsOf();
  ok(w2.groups.some(g => g.keys.includes('F17') && g.zone === 'left') && w2.groups.some(g => g.keys.includes('F14') && g.zone === 'bottom'), 'Scheduler: resource master left, loading below');
  ok(w2.wins.includes('U06'), 'still no window closed');
  await pg.click(T('u09-apply-manager'));
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'dash');
  ok(true, 'Manager opens on the Dashboard');
  await uclick('u09-apply-cost');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'timecost');
  ok(true, 'Cost controller opens on the Time-Cost view');
  await uclick('u09-apply-risk');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'risk');
  ok(true, 'Risk analyst opens on the Risk view');

  // customize, save, my presets
  await uclick('u09-apply-planner');
  await uclick('u09-custom-planner');
  await pg.waitForSelector(T('u09-mine'));
  ok(/Planner \(mine\)/.test(await pg.innerText(T('u09-mine'))) && /from Planner/.test(await pg.innerText(T('u09-mine'))), 'Customize copies the preset into My presets');
  await pg.fill(T('u09-name'), 'Review week');
  await uclick('u09-save');
  await pg.waitForSelector(T('u09-mine-apply-Review week'));
  ok(await app(() => !!localStorage.getItem('airl.ws.U09.mine.v1:local')), 'my presets are stored per user');
  await uclick('u09-apply-manager');
  await uclick('u09-mine-apply-Review week');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt');
  ok((await pinsOf()).join() === 'F01,F15,F03,F21,F36' && (await wsOf()).groups.some(g => g.keys.includes('F01') && g.zone === 'right'), 'my preset restores the saved rail and windows');
  await uclick('u09-mine-del-Review week');
  await uclick('u09-mine-del-Planner (mine)');
  ok(await pg.locator(T('u09-mine-empty')).count() === 1, 'my presets can be deleted');

  // role defaults and the layout lock
  ok(/Viewer/.test(await pg.innerText(T('u09-role-viewer'))) && /locked/.test(await pg.innerText(T('u09-role-viewer'))) && /Planner/.test(await pg.innerText(T('u09-role-admin'))), 'the role defaults table');
  await uclick('u09-apply-viewer');
  await pg.waitForFunction(() => document.documentElement.classList.contains('ws-locked'));
  const box0 = await pg.locator(T('ws-win-U09')).boundingBox();
  await pg.mouse.move(box0.x + 40, box0.y + 14); await pg.mouse.down(); await pg.mouse.move(box0.x + 200, box0.y + 120, { steps: 6 }); await pg.mouse.up();
  const box1 = await pg.locator(T('ws-win-U09')).boundingBox();
  ok(Math.abs(box1.x - box0.x) < 2 && Math.abs(box1.y - box0.y) < 2, 'a locked layout cannot be dragged');
  ok(await pg.locator(T('ws-grip-e-U09')).isVisible().then(v => !v), 'and shows no resize grips');
  ok(/Layout locked/.test(await pg.innerText(T('toast'))) && (await pg.innerText(T('toast-undo'))).trim() === 'Unlock', 'the refused drag says the layout is locked and offers Unlock');
  ok(await pg.locator(T('ws-sb-lock')).count() === 1, 'the status bar shows the lock chip');
  await pg.click(T('toast-undo'));
  await pg.waitForFunction(() => !document.documentElement.classList.contains('ws-locked'));
  ok(await pg.locator(T('ws-sb-lock')).count() === 0, 'Unlock on the toast lifts the lock and the chip goes');
  const boxU = await pg.locator(T('ws-win-U09')).boundingBox();
  await pg.mouse.move(boxU.x + 40, boxU.y + 14); await pg.mouse.down(); await pg.mouse.move(boxU.x + 140, boxU.y + 94, { steps: 6 }); await pg.mouse.up();
  const boxM = await pg.locator(T('ws-win-U09')).boundingBox();
  ok(Math.abs(boxM.x - boxU.x - 100) < 3 && Math.abs(boxM.y - boxU.y - 80) < 3, 'with the lock lifted the same drag moves the window again');
  await uclick('u09-lock');
  await pg.waitForFunction(() => document.documentElement.classList.contains('ws-locked'));
  ok(true, 'U09 locks the layout again');
  await app(() => window.__wsApp.setState({ role: 'viewer' }));
  await pg.waitForFunction(() => document.querySelector('[data-testid="u09-lock"]').disabled);
  ok(true, 'a viewer cannot unlock the layout');
  const box2 = await pg.locator(T('ws-win-U09')).boundingBox();
  await pg.mouse.move(box2.x + 40, box2.y + 14); await pg.mouse.down(); await pg.mouse.move(box2.x + 200, box2.y + 120, { steps: 6 }); await pg.mouse.up();
  ok(/Viewer role/.test(await pg.innerText(T('toast'))) && await pg.locator(T('toast-undo')).count() === 0, 'a viewer drag is refused with the viewing-only notice and no Unlock');
  await app(() => window.__wsApp.setState({ role: 'planner' }));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="u09-lock"]').disabled);
  await uclick('u09-lock');
  await pg.waitForFunction(() => !document.documentElement.classList.contains('ws-locked'));
  ok(true, 'a planner can switch the lock off');

  // focus mode
  await uclick('u09-focus');
  await pg.waitForSelector(T('hdr-focus'));
  ok(await pg.locator('.gt-row').isHidden() && await pg.locator('.gtop').isVisible() && await pg.locator(T('ws-status')).isHidden() && await pg.locator(T('wq-strip')).isHidden(), 'focus mode hides the title row, KPI strip, strip and status bar; the tab row stays');
  ok(await pg.locator(T('gantt-scroll')).isVisible(), 'the chart keeps the whole window');
  await h.shot('u09-focus');
  await pg.keyboard.press('Escape');
  await pg.waitForFunction(() => !document.documentElement.classList.contains('ws-focus'));
  ok(await pg.locator('.gtop').isVisible() && await pg.locator(T('ws-status')).isVisible(), 'Esc brings the chrome back');
  await pg.keyboard.press('Control+Alt+f');
  await pg.waitForSelector(T('hdr-focus'));
  await pg.click(T('hdr-focus'));
  await pg.waitForFunction(() => !document.documentElement.classList.contains('ws-focus'));
  ok(true, 'Ctrl+Alt+F toggles focus mode; the Focus button on the tab row leaves it');
  await pg.keyboard.press('F11');
  await pg.waitForTimeout(300);
  ok(!(await pg.evaluate(() => document.documentElement.classList.contains('ws-focus'))), 'F11 is the Main window command now (APP-004); focus mode keeps Ctrl+Alt+F');
  // the palette reaches the presets
  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'preset cost');
  await pg.waitForSelector(T('wq-pal-row-preset:cost'));
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'timecost');
  ok(true, 'the command palette applies a preset');
  await h.reset(); // the presets left windows docked on both sides: start the next section from a clean workspace
  await h.toGantt();
}
