// U12: shortcut overlay (?), tooltips with the shortcut, text alternatives, empty states, F1 context help, tips, what is new, checklist.
export default async function u12(h) {
  const { pg, T, ok, app } = h;
  console.log('U12');
  await h.reset();
  await h.toGantt();
  // the tip chip: small, in the strip, remembered when dismissed
  await pg.waitForSelector(T('wq-tip'));
  ok(/Ctrl\+K/.test(await pg.innerText(T('wq-tip'))), 'a first-run tip names the palette key: ' + (await pg.innerText(T('wq-tip'))).trim());
  const tipBox = await pg.locator(T('wq-tip')).boundingBox(), stripBox = await pg.locator(T('wq-strip')).boundingBox();
  ok(tipBox.y >= stripBox.y - 1 && tipBox.y + tipBox.height <= stripBox.y + stripBox.height + 2, 'the tip sits inside the strip: it never covers the work');
  await pg.click(T('wq-tip-x'));
  await pg.waitForFunction(() => /press \? to see every shortcut/.test(document.querySelector('[data-testid="wq-tip"]').innerText));
  ok(true, 'dismissing a tip shows the next one');
  ok(JSON.parse(await app(() => localStorage.getItem('airl.ws.U12.tipsDismissed'))).join() === 'palette', 'the dismissed tip is remembered');
  await pg.reload();
  await pg.waitForSelector(T('wq-tip'));
  ok(/\?/.test(await pg.innerText(T('wq-tip'))), 'after a reload the dismissed tip stays dismissed');
  await h.toGantt();
  await app(() => { window.__helpEvts = []; window.addEventListener('schedmate:help', e => window.__helpEvts.push(e.detail)); });

  // shortcut overlay
  await pg.keyboard.press('?');
  await pg.waitForSelector(T('wq-overlay'));
  ok(await pg.locator('[data-testid^="wq-overlay-col-"]').count() === 4, '? opens the shortcut overlay with four areas: Navigate, Edit, Calculate, Windows');
  const total = Number((await pg.innerText(T('wq-overlay-count'))).match(/\d+/)[0]);
  ok(total >= 40, 'the overlay lists every bound shortcut (' + total + ')');
  ok(/F9/.test(await pg.innerText(T('wq-overlay-row-cpm'))) && /Ctrl\+K/.test(await pg.innerText(T('wq-overlay-row-palette'))), 'rows show their keys, read from the registry');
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
  await pg.hover(T('level-airl'));
  ok(/Ctrl\+F9/.test(await pg.getAttribute(T('level-airl'), 'title')), 'the Level button tooltip shows Ctrl+F9: ' + await pg.getAttribute(T('level-airl'), 'title'));
  await pg.hover(T('ws-pw-open'));
  ok(/F2/.test(await pg.getAttribute(T('ws-pw-open'), 'title')), 'the Project Window button tooltip shows F2: ' + await pg.getAttribute(T('ws-pw-open'), 'title'));
  await pg.hover(T('ws-pw-open'));
  ok((await pg.getAttribute(T('ws-pw-open'), 'title')).split('F2').length === 2, 'pointing again does not add the key twice');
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

  // what is new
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
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-tip"]'));
  ok(true, 'switching tips off hides the tip chip');
  await pg.click(T('u12-tips'));
  await pg.waitForSelector(T('wq-tip'));
  await pg.click(T('u12-reduce'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-tip"]'));
  ok(true, 'reduce hints hides the tips');
  await pg.click(T('u12-reduce'));
  await pg.click(T('u12-tips-reset'));
  await pg.waitForSelector(T('wq-tip'));
  ok(/Ctrl\+K/.test(await pg.innerText(T('wq-tip'))), 'Show tips again brings the first tip back');
  await pg.click(T('u12-tooltips'));
  ok(await app(() => localStorage.getItem('airl.ws.U12.tooltips')) === 'false', 'shortcuts in tooltips can be switched off');
  await pg.click(T('u12-tooltips'));
  await h.shot('u12-window');
}
