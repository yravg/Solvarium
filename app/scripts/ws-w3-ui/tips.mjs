// The shared tooltip + right-click kit (api.tip, TipLayer, ContextMenu 'What is this?'): hover delay, keyboard focus, shortcut, the native title
// set aside and restored, never blocks a click, Esc hides, right-click on a header button / window title / panel.
export default async function (h) {
  const { pg, ok, T, app } = h;
  console.log('tips');
  await h.toGantt();
  await pg.mouse.move(5, 5);
  // the layer is a lazy chunk (quick/QuickCore.jsx): hover again until it has mounted, then leave
  for (let i = 0; i < 30 && !(await pg.locator(T('wq-tipbubble')).count()); i++) { await pg.hover(T('level-airl')); await pg.waitForTimeout(600); }
  await pg.mouse.move(5, 5);
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-tipbubble"]'));
  // not before the delay
  await pg.hover(T('level-airl'));
  await pg.waitForTimeout(150);
  ok(await pg.locator(T('wq-tipbubble')).count() === 0, 'no tooltip before the delay');
  await pg.waitForSelector(T('wq-tipbubble'), { timeout: 4000 });
  const txt = await pg.innerText(T('wq-tipbubble'));
  ok(/Level/.test(txt) && txt.includes(h.shortcutModifier + '+F9'), 'after the delay: what it is and its shortcut (' + txt.replace(/\n/g, ' ') + ')');
  ok(await pg.getAttribute(T('level-airl'), 'aria-describedby') === 'wq-tipbubble', 'the control is described by the bubble (screen readers)');
  const bb = await pg.locator(T('wq-tipbubble')).boundingBox(), vp = pg.viewportSize();
  ok(bb.x >= 0 && bb.y >= 0 && bb.x + bb.width <= vp.width && bb.y + bb.height <= vp.height, 'the bubble stays inside the window');
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector('[data-testid="wq-tipbubble"]')).pointerEvents) === 'none', 'the bubble never takes the pointer');
  await pg.mouse.move(5, 5);
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-tipbubble"]'));
  ok(true, 'leaving hides it');

  // the native title is set aside while pointed at, and comes back
  const t0 = await pg.getAttribute(T('ws-view-toggle'), 'title');
  await pg.hover(T('ws-view-toggle'));
  await pg.waitForSelector(T('wq-tipbubble'), { timeout: 4000 });
  ok(await pg.getAttribute(T('ws-view-toggle'), 'title') == null, 'while the bubble shows there is no second, native tooltip');
  await pg.mouse.move(5, 5);
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-tipbubble"]'));
  ok(await pg.getAttribute(T('ws-view-toggle'), 'title') === t0 && !!t0, 'the title is restored on leave: ' + t0);

  // keyboard focus shows it too; Esc hides it
  await pg.focus(T('hdr-search'));
  await pg.keyboard.press('Tab'); // the browser's start point after earlier clicks is arbitrary: begin at a known header control
  await pg.waitForSelector(T('wq-tipbubble'), { timeout: 4000 });
  ok(true, 'keyboard focus shows the tooltip');
  await pg.keyboard.press('Escape');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-tipbubble"]'));
  ok(true, 'Esc hides it');

  // never blocks input: a click while the bubble shows still lands
  await pg.mouse.move(5, 5);
  await pg.hover(T('ws-view-toggle'));
  await pg.waitForSelector(T('wq-tipbubble'), { timeout: 4000 });
  await pg.click(T('ws-view-toggle')); await pg.click(T('ws-pw-open'));
  await pg.waitForSelector(T('ws-win-U01'), { timeout: 8000 });
  ok(true, 'a click while the tooltip shows is not swallowed (Project Window opened)');
  ok(await pg.locator(T('wq-tipbubble')).count() === 0, 'pressing hides the tooltip');

  // the window frame: name, catalog line, key
  await pg.mouse.move(5, 5);
  await pg.hover(T('ws-win-U01') + ' [data-ws-title]');
  await pg.waitForSelector(T('wq-tipbubble'), { timeout: 4000 });
  const wt = await pg.innerText(T('wq-tipbubble'));
  ok(/Project Window/i.test(wt) && (/F2/.test(wt) || wt.includes(h.shortcutModifier + '+K')), 'a window title explains itself and names its key: ' + wt.replace(/\n/g, ' '));

  // shortcuts in tooltips can be switched off
  await app(() => localStorage.setItem('airl.ws.U12.tooltips', 'false'));
  await pg.mouse.move(5, 5);
  await pg.hover(T('level-airl'));
  await pg.waitForSelector(T('wq-tipbubble'), { timeout: 4000 });
  ok(await pg.locator(T('wq-tipbubble') + ' kbd').count() === 0, 'with "shortcuts in tooltips" off the bubble has no key');
  await app(() => localStorage.removeItem('airl.ws.U12.tooltips'));

  // right-click on a header button / window title / bare panel: What is this?
  await pg.mouse.move(5, 5);
  await pg.click(T('level-airl'), { button: 'right' });
  await pg.waitForSelector('.wq-cm');
  const menu = await pg.innerText('.wq-cm');
  ok(/Run Level/.test(menu) && /What is this\?/.test(menu), 'right-click on Level: Run Level and What is this?');
  await pg.keyboard.press('Escape');
  await pg.click(T('ws-win-U01') + ' [data-ws-title]', { button: 'right' });
  await pg.waitForSelector('.wq-cm');
  const wm = await pg.innerText('.wq-cm');
  ok(/Maximise or restore/.test(wm) && /Dock left/.test(wm) && /What is this\?/.test(wm), 'right-click on a window title: the window actions and What is this?');
  await pg.click('.wq-cm :text("What is this?")');
  await pg.waitForSelector(T('ws-win-F38'), { timeout: 4000 });
  ok(true, 'What is this? on a window without a guide opens the documentation hub window (helpFor)');
  await app(() => window.__wsApp.wsClose('F38'));
  await pg.click(T('level-airl'), { button: 'right' });
  await pg.click('.wq-cm :text("What is this?")');
  await pg.waitForFunction(() => document.querySelector('[data-testid="help-overlay"]') || document.querySelector('[data-testid="ws-win-F38"]'), null, { timeout: 4000 });
  ok(true, 'What is this? on a header control opens the help of the tab (guide or hub)');
  await app(() => window.__wsApp.wsClose('F38'));
  if (await pg.locator(T('help-overlay')).count()) { await pg.mouse.click(5, 5); await pg.waitForSelector(T('help-overlay'), { state: 'detached' }); }
  await pg.keyboard.press('Escape');
  // Shift + right-click keeps the browser's own menu: ours does not open
  await pg.click(T('level-airl'), { button: 'right', modifiers: ['Shift'] });
  ok(await pg.locator('.wq-cm').count() === 0, 'Shift + right-click leaves the browser menu alone');
}
