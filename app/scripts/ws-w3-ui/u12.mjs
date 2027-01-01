// U12: shortcut overlay (?), tooltips with the shortcut, text alternatives, empty states, F1 context help, tips, what is new, checklist.
export default async function u12(h) {
  const { pg, T, ok, app } = h;
  console.log('U12');
  await h.reset();
  await h.toGantt();
  // the first-run tip (the mock's strip has no tip pill): it is the tooltip of the header Search field
  const tipOn = (re) => pg.waitForFunction((s) => new RegExp(s).test(document.querySelector('[data-testid="hdr-search"]').title), re);
  const tipOff = () => pg.waitForFunction(() => !/ · /.test(document.querySelector('[data-testid="hdr-search"]').title));
  await tipOn('Ctrl\\+K');
  ok(await pg.locator(T('wq-tip')).count() === 0, 'a first-run tip names the palette key in the Search tooltip: ' + await pg.getAttribute(T('hdr-search'), 'title'));
  await h.toGantt();
  await app(() => { window.__helpEvts = []; window.addEventListener('schedmate:help', e => window.__helpEvts.push(e.detail)); });

  // shortcut overlay
  await pg.keyboard.press('?');
  await pg.waitForSelector(T('wq-overlay'));
  ok(await pg.locator('[data-testid^="wq-overlay-col-"]').count() === 4, '? opens the shortcut overlay with four areas: Navigate, Edit, Calculate, Windows');
  const total = Number((await pg.innerText(T('wq-overlay-count'))).match(/\d+/)[0]);
  ok(total >= 40, 'the overlay lists every bound shortcut (' + total + ')');
  const overlayKeys = (id) => pg.getByTestId('wq-overlay-row-' + id).locator('kbd').allTextContents();
  ok((await overlayKeys('cpm')).includes('F9') &&
    (await overlayKeys('palette')).includes(h.shortcutModifier + '+K'),
  'rows show their platform shortcuts, read from the registry');
  await pg.fill(T('wq-overlay-search'), 'cpm');
  ok(await pg.locator('[data-testid^="wq-overlay-row-"]').count() >= 1 && await pg.locator(T('wq-overlay-row-undo')).count() === 0, 'the overlay is searchable');
  await h.shot('u12-overlay');
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('wq-overlay')).count() === 0, 'Esc closes the overlay');
  await pg.keyboard.press('Control+g');
  await pg.keyboard.type('?');
  ok(await pg.locator(T('wq-overlay')).count() === 0, '? typed into a text field does not open the overlay');
  await pg.keyboard.press('Escape');

  // tooltips show the shortcut; icon-only buttons have text alternatives
  const bubble = async (sel) => { await pg.mouse.move(5, 5); await pg.hover(sel); await pg.waitForSelector(T('wq-tipbubble'), { timeout: 4000 }); return pg.innerText(T('wq-tipbubble')); };
  const b1 = await bubble(T('level-airl'));
  ok(b1.includes(h.shortcutModifier + '+F9'), 'the Level button tooltip shows the platform shortcut: ' + b1.replace(/\n/g, ' '));
  const b2 = await bubble(T('ws-view-toggle'));
  ok(/F2/.test(b2) && b2.split('F2').length === 2, 'the Project Window button tooltip shows F2 once: ' + b2.replace(/\n/g, ' '));
  await h.toGantt();
  const offenders = async () => pg.evaluate(() => [...document.querySelectorAll('button, [role="button"]')].filter(b => b.offsetParent !== null && !(b.textContent || '').trim() && !b.getAttribute('aria-label') && !b.querySelector('[aria-label], img[alt]') && !b.getAttribute('aria-labelledby')).map(b => b.outerHTML.slice(0, 90)));
  await pg.waitForTimeout(300);
  const off1 = await offenders();
  ok(off1.length === 0, 'icon-only buttons on the Gantt have a text alternative' + (off1.length ? ': ' + off1.slice(0, 3).join(' | ') : ''));
  for (const tab of ['dash', 'data']) {
    await app((t) => window.__wsApp.setState({ tab: t }), tab);
    await pg.waitForTimeout(400);
    const off = await offenders();
    ok(off.length === 0, 'icon-only buttons on ' + tab + ' have a text alternative' + (off.length ? ': ' + off.slice(0, 3).join(' | ') : ''));
  }
  await h.toGantt();

  // F1: help for the control under the pointer / in focus
  await pg.hover(T('level-airl'));
  await pg.keyboard.press('F1');
  await pg.waitForSelector(T('wq-help'));
  ok(/Level/.test(await pg.innerText(T('wq-help-label'))), 'F1 names the control: ' + (await pg.innerText(T('wq-help-label'))).trim());
  await pg.click(T('wq-help-open'));
  await pg.waitForFunction(() => window.__helpEvts.length === 1);
  ok(await app(() => window.__helpEvts[0].view) === 'help', 'the card opens the Help centre');
  await pg.mouse.click(4, 4); // the Help overlay closes on its backdrop
  await pg.waitForFunction(() => !document.querySelector('[data-testid="help-overlay"]'));
  await h.shot('u12-help-card');
  await pg.keyboard.press('F1');
  await pg.waitForSelector(T('wq-help'));
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('wq-help')).count() === 0, 'Esc closes the help card');

  // the window
  await app(() => window.__wsApp.wsOpen('U12'));
  await pg.waitForSelector(T('u12'));
  ok(await pg.locator(T('u12-cols') + ' kbd').count() >= 30 && await pg.locator(T('u12-tooltip-example')).count() === 1, 'the Shortcuts tab: columns by area and the tooltip example');
  await pg.click(T('u12-tab-empty'));
  ok(await pg.locator(T('u12-es-resources')).getAttribute('data-active') === '0' && await pg.locator(T('u12-es-baseline')).getAttribute('data-active') === '1' && await pg.locator(T('u12-es-risks')).getAttribute('data-active') === '1', 'empty states: the demo has resources, no baseline set, no risks saved');
  ok(await pg.locator(T('es-resources-add')).count() === 1 && await pg.locator(T('es-resources-import')).count() === 1 && await pg.locator(T('es-baseline-set')).count() === 1 && await pg.locator(T('es-risks-mc')).count() === 1, 'each offers its next action (Add resource, Import, Set baseline, Run Monte Carlo)');
  await h.shot('u12-empty');
  await pg.click(T('es-baseline-set'));
  await pg.waitForFunction(() => !!window.__wsApp.changeBaseline);
  await pg.click(T('u12-tab-settings')); await pg.click(T('u12-tab-empty'));
  ok(await pg.locator(T('u12-es-baseline')).getAttribute('data-active') === '0', 'Set baseline works: that empty state clears');
  await pg.click(T('es-risks-mc'));
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'risk');
  ok(true, 'Run Monte Carlo goes to the Risk view');
  await h.toGantt();

  // what is new (UX-13 tucked the window into the tray on the screen switch: one click brings it back)
  await pg.click('[data-testid^="ws-restore-"]');
  await pg.click(T('u12-tab-new'));
  ok(await pg.locator('[data-testid^="u12-new-open-"]').count() >= 2 && /\d{4}-\d{2}-\d{2}/.test(await pg.innerText(T('u12-new'))), 'what is new: releases with dates and Open buttons');
  await pg.locator('[data-testid^="u12-new-open-"]').first().click();
  await pg.waitForFunction(() => window.__helpEvts.length === 2 && window.__helpEvts[1].view === 'notes');
  ok(true, 'Open shows the release notes');
  await pg.mouse.click(4, 4);
  await pg.waitForFunction(() => !document.querySelector('[data-testid="help-overlay"]'));

  // checklist (role aware)
  await pg.click(T('u12-tab-start'));
  ok(/of 6 steps done/.test(await pg.innerText(T('u12-progress'))) && await pg.locator('[data-testid^="u12-step-"]').count() === 6, 'planner checklist: six steps');
  ok(await pg.locator(T('u12-step-palette')).getAttribute('data-done') === '0', 'the palette step is open until it is used');
  await pg.keyboard.press('Control+k'); await pg.keyboard.press('Escape');
  await pg.click(T('u12-tab-settings')); await pg.click(T('u12-tab-start'));
  ok(await pg.locator(T('u12-step-palette')).getAttribute('data-done') === '1', 'opening the palette ticks its step');
  await app(() => window.__wsApp.setState({ role: 'viewer' }));
  await pg.click(T('u12-tab-settings')); await pg.click(T('u12-tab-start'));
  ok(await pg.locator('[data-testid^="u12-step-"]').count() === 3, 'a viewer gets a shorter checklist (3 steps)');
  await app(() => window.__wsApp.setState({ role: 'planner' }));
  await pg.click(T('u12-tab-settings')); await pg.click(T('u12-tab-start'));
  await pg.click(T('u12-do-preset'));
  await pg.waitForSelector(T('u09'));
  ok(true, 'a step has a "Do it" button (Try a workspace preset opens the presets)');
  await pg.click(T('ws-close-U09'));

  // switches
  await pg.click(T('u12-tab-settings'));
  await pg.click(T('u12-tips'));
  await tipOff();
  ok(true, 'switching tips off clears the tip from the Search tooltip');
  await pg.click(T('u12-tips'));
  await tipOn(' · ');
  await pg.click(T('u12-reduce'));
  await tipOff();
  ok(true, 'reduce hints hides the tips');
  await pg.click(T('u12-reduce'));
  await pg.click(T('u12-tips-next'));
  await tipOn('press \\? ');
  ok(JSON.parse(await app(() => localStorage.getItem('airl.ws.U12.tipsDismissed'))).join() === 'palette', 'Next tip dismisses the shown one: the Search tooltip shows the next tip, and the dismissal is remembered');
  await pg.reload();
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await tipOn('press \\? ');
  ok(true, 'after a reload the dismissed tip stays dismissed');
  await app(() => window.__wsApp.wsOpen('U12'));
  if (await pg.locator('[data-testid^="ws-restore-"]').count()) await pg.click('[data-testid^="ws-restore-"]');
  await pg.click(T('u12-tab-settings'));
  await pg.waitForSelector(T('u12-tips-reset'));
  await pg.click(T('u12-tips-reset'));
  await tipOn('Ctrl\\+K');
  ok(true, 'Show tips again brings the first tip back');
  await pg.click(T('u12-tooltips'));
  ok(await app(() => localStorage.getItem('airl.ws.U12.tooltips')) === 'false', 'shortcuts in tooltips can be switched off');
  await pg.click(T('u12-tooltips'));
  await h.shot('u12-window');
}
