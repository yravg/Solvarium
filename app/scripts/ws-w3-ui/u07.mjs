// U07: drag rows (re-order, re-parent, insertion line), resource chips with the peak preview, one undo step per drop, keyboard alternatives.
// HTML5 drags: the drop is a real drag (locator.dragTo); the state while the pointer is over a target is checked with the same events a browser fires
// (dragstart, dragover, dragend = what Esc does). Pointer drags (bar edge, link handle) are in u07b.mjs and use the real mouse.
export default async function u07(h) {
  const { pg, T, ok, app, act } = h;
  console.log('U07');
  await h.reset();
  await pg.setViewportSize({ width: 1500, height: 1700 }); // tall: rows far apart are on screen together (a drag cannot auto-scroll)
  await h.toGantt();
  const base = await h.makespan();
  const order = () => app(() => window.__wsApp.project.activities.map(a => a.id).join(','));
  const order0 = await order();
  // fire a drag event on an element: kind = dragstart | dragover | dragend | drop; at = fraction of the element's box
  const fire = (sel, kind, at = { x: 0.5, y: 0.5 }) => pg.evaluate(([s, k, a]) => {
    const el = document.querySelector(s), b = el.getBoundingClientRect();
    window.__dt = window.__dt || new DataTransfer();
    el.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: b.left + b.width * a.x, clientY: b.top + b.height * a.y }));
  }, [sel, kind, at]);
  const endDrag = async (sel) => { await fire(sel, 'dragend'); await pg.evaluate(() => { window.__dt = null; }); };

  // ---- the window ----
  await app(() => window.__wsApp.wsOpen('U07'));
  await pg.waitForSelector(T('u07'));
  ok(await pg.locator('[data-testid^="u07-card-"]').count() === 6, 'six drags are explained as cards');
  ok(/Ctrl\+Shift\+Up/.test(await pg.innerText(T('u07-card-rows'))) && /Ctrl\+L/.test(await pg.innerText(T('u07-card-link'))), 'each card lists its keyboard alternative, read from the registry');
  ok(await pg.locator('[data-testid^="u07-chip-"]').count() === 6, 'the resource chips are the project\'s six resources');
  await h.shot('u07-window');
  await app(() => { const A = window.__wsApp; const g = A.state.ws.groups.find(x => x.keys.includes('U07')); A.wsDock(g.gid, 'right'); });
  await pg.waitForSelector(T('ws-dock-right'));
  await h.toGantt();
  await pg.waitForTimeout(250);
  await pg.locator(T('gt-row-A9')).scrollIntoViewIfNeeded();

  // ---- rows: insertion line, re-order ----
  await fire(T('gt-row-A9'), 'dragstart');
  await fire(T('gt-row-A5'), 'dragover', { x: 0.4, y: 0.2 });
  await pg.waitForSelector(T('wq-insline'));
  ok(/Insert before A5/.test(await pg.innerText(T('wq-dndtip'))) && await pg.locator('[data-ws-drop="ok"]').count() === 1, 'an insertion line, a highlighted row and a tooltip show where the row lands: ' + await pg.innerText(T('wq-dndtip')));
  await h.shot('u07-insertion');
  await fire(T('gt-row-A5'), 'dragover', { x: 0.4, y: 0.8 });
  await pg.waitForFunction(() => /Insert after A5/.test(document.querySelector('[data-testid="wq-dndtip"]').innerText));
  ok(true, 'the lower half of a row means insert after');
  await endDrag(T('gt-row-A9'));
  ok(await pg.locator(T('wq-insline')).count() === 0 && await pg.locator('[data-ws-drop]').count() === 0 && await order() === order0, 'ending the drag (what Esc does) removes the line and moves nothing');
  await pg.locator(T('gt-row-A9')).dragTo(pg.locator(T('gt-row-A5')), { sourcePosition: { x: 60, y: 10 }, targetPosition: { x: 80, y: 4 } });
  await pg.waitForFunction(() => { const o = window.__wsApp.project.activities.map(a => a.id); return o.indexOf('A9') < o.indexOf('A5'); });
  ok(await h.makespan() === base, 'a real drop of A9 on the top half of A5 re-orders the rows; the schedule is untouched (' + base + ' wd)');
  ok((await act('A9')).wbs === 'Groundworks & foundations', 'same phase: A9 keeps its WBS');
  await h.undo();
  ok(await order() === order0, 'one undo step restores the order');

  // ---- re-parent: onto a phase row ----
  await pg.locator(T('gt-row-A9')).scrollIntoViewIfNeeded();
  await fire(T('gt-row-A9'), 'dragstart');
  await pg.evaluate(() => { const g = [...document.querySelectorAll('[data-testid="gantt-group-row"]')].find(e => /Superstructure/.test(e.textContent)); g.setAttribute('data-t', 'sup'); });
  await fire('[data-t="sup"]', 'dragover');
  await pg.waitForSelector(T('wq-dndtip'));
  ok(/into phase Superstructure/i.test(await pg.innerText(T('wq-dndtip'))) && await pg.locator('[data-ws-drop="ok"]').count() === 1, 'over a phase row the tooltip says Move into phase and the row is highlighted: ' + await pg.innerText(T('wq-dndtip')));
  await endDrag(T('gt-row-A9'));
  await pg.locator(T('gt-row-A9')).dragTo(pg.locator('[data-t="sup"]'), { sourcePosition: { x: 60, y: 10 }, targetPosition: { x: 120, y: 8 } });
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A9').wbs === 'Superstructure');
  const o2 = (await order()).split(',');
  ok(o2.indexOf('A9') === o2.indexOf('A17') + 1, 'a real drop on the phase row: A9 is now the last row of that phase');
  ok(await h.makespan() === base, 'and the schedule is untouched');
  await h.undo();
  ok(await order() === order0 && (await act('A9')).wbs === 'Groundworks & foundations', 'one undo step restores order and phase');

  // ---- refused: onto itself ----
  await pg.locator(T('gt-row-A9')).scrollIntoViewIfNeeded();
  await fire(T('gt-row-A9'), 'dragstart');
  await fire(T('gt-row-A9'), 'dragover');
  await pg.waitForSelector(T('wq-dndtip'));
  ok(/cannot be dropped on itself/.test(await pg.innerText(T('wq-dndtip'))) && await pg.locator('[data-ws-drop="no"]').count() === 1, 'a row over itself is refused with the reason');
  await fire(T('gt-row-A9'), 'drop');
  await endDrag(T('gt-row-A9'));
  await pg.waitForTimeout(100);
  ok(await order() === order0 && await pg.locator('[data-ws-drop]').count() === 0, 'nothing moved');

  // ---- keyboard alternative for rows ----
  await app(() => window.__wsApp.setState({ selection: 'A9' })); // a row click toggles, and A9 may still be selected from the drops above
  // the key dispatcher is a lazy chunk: press again until it is mounted and the row has moved
  const pressUntil = async (key, cond, arg) => { for (let i = 0; i < 25 && !(await pg.evaluate(cond, arg)); i++) { await pg.keyboard.press(key); await pg.waitForTimeout(250); } await pg.waitForFunction(cond, arg); };
  await pressUntil('Control+Shift+ArrowUp', () => { const o = window.__wsApp.project.activities.map(a => a.id); return o.indexOf('A9') < o.indexOf('A8'); });
  ok(await app(() => window.__wsApp.state.selection) === 'A9', 'Ctrl+Shift+Up moves the selected row up one place and keeps it selected');
  await pressUntil('Control+Shift+ArrowDown', (o) => window.__wsApp.project.activities.map(a => a.id).join(',') === o, order0);
  ok(true, 'Ctrl+Shift+Down moves it back');
  await app(() => window.__wsApp.setState({ selection: null }));

  // ---- resource chip onto an activity ----
  await pg.locator(T('gt-row-A14')).scrollIntoViewIfNeeded();
  await fire(T('u07-chip-PIL'), 'dragstart');
  await fire(T('gt-row-A14'), 'dragover');
  await pg.waitForSelector(T('wq-dndtip'));
  const ptxt = await pg.innerText(T('wq-dndtip'));
  ok(/PIL \+1 on A14: peak 2 to 2 of 1/.test(ptxt) && /over capacity/.test(ptxt), 'the tooltip shows the new peak before the drop: ' + ptxt);
  await h.shot('u07-chip');
  await endDrag(T('u07-chip-PIL'));
  await pg.locator(T('u07-chip-PIL')).dragTo(pg.locator(T('gt-row-A14')), { targetPosition: { x: 80, y: 8 } });
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A14').req.PIL === 1);
  ok(await h.makespan() === base, 'a real drop: A14 now needs PIL 1; CPM does not look at capacity, so the finish stays ' + base);
  await h.undo();
  ok((await act('A14')).req.PIL === undefined, 'one undo step removes it');
  // refused: a milestone, a phase row
  await pg.locator(T('gt-row-A1')).scrollIntoViewIfNeeded();
  await fire(T('u07-chip-LAB'), 'dragstart');
  await fire(T('gt-row-A1'), 'dragover');
  await pg.waitForSelector(T('wq-dndtip'));
  ok(/milestone carries no crew/.test(await pg.innerText(T('wq-dndtip'))) && await pg.locator('[data-ws-drop="no"]').count() === 1, 'a milestone refuses a crew, with the reason');
  await fire(T('gt-row-A1'), 'drop');
  await endDrag(T('u07-chip-LAB'));
  await pg.waitForTimeout(100);
  ok((await act('A1')).req.LAB === undefined, 'nothing was assigned');
  await fire(T('u07-chip-LAB'), 'dragstart');
  await fire('[data-testid="gantt-group-row"]', 'dragover');
  await pg.waitForSelector(T('wq-dndtip'));
  ok(/phase row cannot take a resource/.test(await pg.innerText(T('wq-dndtip'))), 'a phase row refuses a resource, with the reason');
  await endDrag(T('u07-chip-LAB'));
  // a chip is also a button: the keyboard alternative
  await app(() => window.__wsApp.setState({ selection: 'A14' })); // a row click toggles, so set the selection
  await pg.click(T('u07-chip-STL'));
  await pg.waitForTimeout(150);
  ok(/STL \+1 on A14/.test(await pg.innerText(T('u07-msg'))), 'clicking a chip assigns it to the selection and says the peak: ' + await pg.innerText(T('u07-msg')));
  await h.undo();
  ok(await h.makespan() === base, 'the schedule is back at ' + base);
}
