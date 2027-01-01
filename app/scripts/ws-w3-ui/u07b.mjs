// U07 (part 2): pointer drags (bar edge, link handle), an activity into the Agent composer, files (viewer refusal, format named), Esc, one undo step.
export default async function u07b(h) {
  const { pg, T, ok, app, act, expect } = h;
  console.log('U07 pointer drags and files');
  const base = await h.makespan();
  const order = () => app(() => window.__wsApp.project.activities.map(a => a.id).join(','));
  const order0 = await order();
  const box = async (id) => pg.locator(T('gt-row-' + id)).boundingBox();
  await app(() => window.__wsApp.wsClose('U07')); // the Gantt gets the whole width back: wide bars on screen
  await pg.waitForFunction(() => !document.querySelector('[data-testid="ws-dock-right"]'));
  await h.toGantt();
  await pg.waitForTimeout(250);

  // ---- bar edge: drag the finish edge, live tooltip, one commit ----
  const ppdOf = async (id) => pg.evaluate((i) => { const w = document.querySelector('[data-testid="gt-row-' + i + '"]').parentElement, bar = [...w.children[1].children].find(c => (c.getAttribute('title') || c.getAttribute('data-wq-title') || c.hasAttribute('data-bar')) && c.getBoundingClientRect().width > 0), c = window.__wsApp.baseline; return { w: bar.getBoundingClientRect().width, days: c.EF[i] - c.ES[i] }; }, id);
  // the four-panel frame docks the inspector (several panes) beside the chart and leaves it too narrow for these drags: close the dock for this section
  await pg.evaluate(async () => (await import('/src/workspace/logic/panels.js')).getPanels().patch('insp', { open: false }));
  await app(() => window.__wsApp.setState({ selection: null }));
  await pg.locator(T('gt-row-A14')).scrollIntoViewIfNeeded();
  const barBox14 = async () => pg.evaluate(() => { const w = document.querySelector('[data-testid="gt-row-A14"]').parentElement, bar = [...w.children[1].children].find(c => (c.getAttribute('title') || c.getAttribute('data-wq-title') || c.hasAttribute('data-bar')) && c.getBoundingClientRect().width > 0), b = bar.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; });
  let b14 = await barBox14();
  // wide bars (day zoom) with the bars of interest on screen
  await app(() => window.__wsApp.gtSetZoom('day'));
  await pg.waitForTimeout(300);
  const focusBars = (ids) => pg.evaluate((list) => {
    const sc = document.querySelector('[data-testid="gantt-scroll"]');
    const lefts = list.map(i => { const w = document.querySelector('[data-testid="gt-row-' + i + '"]').parentElement; const bar = [...w.children[1].children].find(c => (c.getAttribute('title') || c.getAttribute('data-wq-title') || c.hasAttribute('data-bar')) && c.getBoundingClientRect().width > 0); return bar.getBoundingClientRect().left + sc.scrollLeft; });
    sc.scrollLeft = Math.max(0, Math.min(...lefts) - sc.getBoundingClientRect().left - Math.min(560, Math.max(0, sc.clientWidth - 440))); // the inspector panel narrows the chart: keep the bar inside it
  }, ids);
  await focusBars(['A14']);
  await pg.waitForTimeout(150);
  b14 = await barBox14();
  await pg.mouse.move(b14.x + b14.w / 2 - 6, b14.y + b14.h / 2, { steps: 4 });
  await pg.mouse.move(b14.x + b14.w / 2, b14.y + b14.h / 2, { steps: 4 });
  await pg.waitForSelector(T('wq-edge'));
  ok(await pg.locator(T('wq-linkhandle')).count() === 1, 'pointing at a bar shows the edge strip and the link handle');
  const pp = await ppdOf('A14'), ppd = pp.w / pp.days;
  const expDur = await expect("p.activities.find(a => a.id === 'A14').dur = 15;");
  const eb = await pg.locator(T('wq-edge')).boundingBox();
  await pg.mouse.move(eb.x + 4, eb.y + eb.height / 2); await pg.mouse.down();
  await pg.mouse.move(eb.x + 4 + 7 * ppd * 0.5, eb.y + eb.height / 2, { steps: 4 });
  await pg.mouse.move(eb.x + 4 + 7 * ppd, eb.y + eb.height / 2, { steps: 4 });
  await pg.waitForSelector(T('wq-barghost'));
  const btxt = await pg.innerText(T('wq-dndtip'));
  ok(new RegExp('A14: 10 wd to 15 wd \\(finish \\+' + (expDur - base) + ' wd, now ' + expDur + ' wd\\)').test(btxt), 'the live tooltip shows 10 wd to 15 wd and the finish, as the engine says (+' + (expDur - base) + '): ' + btxt);
  await h.shot('u07-baredge');
  await pg.keyboard.press('Escape');
  await pg.mouse.up();
  await pg.waitForTimeout(150);
  ok((await act('A14')).dur === 10 && await pg.locator(T('wq-barghost')).count() === 0, 'Esc cancels the edge drag');
  b14 = await barBox14();
  await pg.mouse.move(b14.x + b14.w / 2 - 6, b14.y + b14.h / 2, { steps: 4 });
  await pg.mouse.move(b14.x + b14.w / 2, b14.y + b14.h / 2, { steps: 4 });
  await pg.waitForSelector(T('wq-edge'));
  const eb2 = await pg.locator(T('wq-edge')).boundingBox();
  await pg.mouse.move(eb2.x + 4, eb2.y + eb2.height / 2); await pg.mouse.down();
  await pg.mouse.move(eb2.x + 4 + 7 * ppd * 0.5, eb2.y + eb2.height / 2, { steps: 4 });
  await pg.mouse.move(eb2.x + 4 + 7 * ppd, eb2.y + eb2.height / 2, { steps: 4 });
  await pg.mouse.up();
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A14').dur === 15);
  ok(await h.makespan() === expDur, 'released: A14 is 15 wd and the finish is ' + expDur + ' wd');
  await h.undo();
  ok((await act('A14')).dur === 10 && await h.makespan() === base, 'one undo step restores it');

  // ---- link handle ----
  await pg.locator(T('gt-row-A12')).scrollIntoViewIfNeeded();
  await app(() => window.__wsApp.gtSetZoom('week'));
  await pg.waitForTimeout(300);
  await focusBars(['A12', 'A14']);
  await pg.waitForTimeout(150);
  const barBox = async (id) => pg.evaluate((i) => { const w = document.querySelector('[data-testid="gt-row-' + i + '"]').parentElement, bar = [...w.children[1].children].find(c => (c.getAttribute('title') || c.getAttribute('data-wq-title') || c.hasAttribute('data-bar')) && c.getBoundingClientRect().width > 0), b = bar.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; }, id);
  const linkFrom = async (from, to, mods, during) => {
    const bf = await barBox(from);
    await pg.mouse.move(bf.x + bf.w / 2 - 4, bf.y + bf.h / 2, { steps: 4 });
    await pg.mouse.move(bf.x + bf.w / 2, bf.y + bf.h / 2, { steps: 4 });
    await pg.waitForSelector(T('wq-linkhandle'));
    const lh = await pg.locator(T('wq-linkhandle')).boundingBox(), bt = await barBox(to);
    await pg.mouse.move(lh.x + 6, lh.y + 6); await pg.mouse.down();
    await pg.mouse.move(lh.x + 20, lh.y + 20, { steps: 3 });
    for (const m of mods || []) await pg.keyboard.down(m);
    await pg.mouse.move(bt.x + bt.w / 2, bt.y + bt.h / 2, { steps: 8 });
    if (during) await during();
    return async () => { for (const m of mods || []) await pg.keyboard.up(m); await pg.mouse.up(); };
  };
  const expLinkSS = await expect("p.activities.find(a => a.id === 'A13').preds.push({ id: 'A12', type: 'SS', lag: 0 });");
  let finish = await linkFrom('A12', 'A13', ['Shift'], async () => {
    await pg.waitForSelector(T('wq-dndtip'));
    ok(/A12 to A13 \(SS\)/.test(await pg.innerText(T('wq-dndtip'))) && await pg.locator(T('wq-linkline')).count() === 1, 'Shift makes it start-to-start: the tooltip says A12 to A13 (SS), a line follows the pointer');
    await h.shot('u07-link');
  });
  await finish();
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A13').preds.some(l => l.id === 'A12'));
  ok((await act('A13')).preds.find(l => l.id === 'A12').type === 'SS' && await h.makespan() === expLinkSS, 'released: A13 now has an SS link from A12, finish ' + expLinkSS + ' wd as the engine says');
  await h.undo();
  ok(!(await act('A13')).preds.some(l => l.id === 'A12') && await h.makespan() === base, 'one undo step removes the link');
  // A12 -> A14 -> A16: a link from A16 back to A12 would close a loop
  await focusBars(['A12', 'A16']);
  await pg.waitForTimeout(150);
  finish = await linkFrom('A16', 'A12', [], async () => {
    await pg.waitForSelector(T('wq-dndtip'));
    ok(/refused/.test(await pg.innerText(T('wq-dndtip'))) && /loop/.test(await pg.innerText(T('wq-dndtip'))), 'a link that would close a loop is refused with the reason: ' + await pg.innerText(T('wq-dndtip')));
  });
  await finish();
  await pg.waitForTimeout(150);
  ok(!(await act('A12')).preds.some(l => l.id === 'A16') && await h.makespan() === base, 'and nothing was linked');
  await focusBars(['A12', 'A14']);
  await pg.waitForTimeout(150);
  finish = await linkFrom('A12', 'A14', [], async () => {
    await pg.waitForSelector(T('wq-dndtip'));
    ok(/already linked/.test(await pg.innerText(T('wq-dndtip'))), 'an existing link is refused too');
  });
  await finish();
  // HT-197: the drop opens the Links window on that pair (a second link of a pair is added there)
  await pg.waitForFunction(() => /A12 Ground slab A/.test(document.body.innerText) && !!document.querySelector('[data-testid^="ws-win-F15"]'));
  ok(true, 'dropping on an existing link opens the Links window on that pair');
  await app(() => window.__wsApp.wsClose('F15'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid^="ws-win-F15"]'));
  finish = await linkFrom('A12', 'A13', [], null);
  await pg.keyboard.press('Escape');
  await finish();
  await pg.waitForTimeout(150);
  ok(!(await act('A13')).preds.some(l => l.id === 'A12'), 'Esc cancels a link drag');

  // ---- an activity into the docked Schedule Chat composer ----
  await app(() => window.__wsApp.setState({ selection: null }));
  await app(() => window.__wsApp.wsOpen('F217'));
  await pg.getByTestId('chat-input').waitFor();
  await app(() => {
    const a = window.__wsApp;
    a.wsDock(a.state.ws.groups.find(group => group.keys.includes('F217')).gid, 'right');
  });
  const comp = pg.getByTestId('ws-dock-right').getByTestId('chat-input');
  await comp.waitFor();
  ok(await comp.inputValue() === '', 'the docked Schedule Chat composer starts empty');
  const row = pg.getByTestId('gt-row-A14');
  await row.scrollIntoViewIfNeeded();
  await row.dragTo(comp, { sourcePosition: { x: 60, y: 10 } });
  const mention = await comp.inputValue();
  ok(mention === '#A14 ', 'dropping the activity inserts exactly #A14 and its following space: ' + JSON.stringify(mention));
  ok(await order() === order0, 'and no row moved');
  await app(() => window.__wsApp.wsClose('F217'));
  await comp.waitFor({ state: 'detached' });

  // ---- files: a viewer is refused with the reason, a planner gets the format named ----
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' }));
  await pg.waitForFunction(() => window.__wsApp.state.role === 'viewer');
  await pg.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['ERMHDR\t8.4'], 'Riverside-update-4.xer'));
    document.body.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 300, clientY: 300 }));
  });
  await pg.waitForSelector(T('wq-dndtip'));
  ok(/Viewer role: a schedule file cannot be imported/.test(await pg.innerText(T('wq-dndtip'))) && await pg.locator('.drop-overlay').count() === 0, 'a viewer dragging a file over the window gets the reason and no drop overlay');
  await pg.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['ERMHDR\t8.4'], 'Riverside-update-4.xer'));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 300, clientY: 300 }));
  });
  await pg.waitForFunction(() => /cannot be imported/.test(document.body.innerText) && !window.__wsApp.state.importPreview);
  ok(true, 'and the drop is refused with a message; nothing was imported');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'planner' }));
  await pg.evaluate(() => {
    const dt = new DataTransfer(); dt.items.add(new File(['ERMHDR\t8.4\nXX'], 'Riverside-update-4.xer'));
    document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 300, clientY: 300 }));
  });
  await pg.waitForFunction(() => /Riverside-update-4\.xer: Classic Layout XER/.test(document.body.innerText));
  ok(true, 'a planner dropping a .xer: the format is named at once (Classic Layout XER) before the preview');
  await pg.keyboard.press('Escape');
  // the window's own drop zone and file picker
  await app(() => window.__wsApp.wsOpen('U07'));
  await pg.waitForSelector(T('u07-file'), { state: 'attached' });
  await pg.setInputFiles(T('u07-file'), { name: 'plan.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
  await pg.getByTestId('u07-msg').filter({ hasText: /plan\.json: SDPM Layout JSON/ }).waitFor();
  ok(true, 'Choose a file names the format too (SDPM Layout JSON)');
  ok(await h.makespan() === base, 'the schedule is unchanged by a refused or failed import');
}
