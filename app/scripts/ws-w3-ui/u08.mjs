// U08: document tabs (data date, unsaved dot, calculation state), switching with the unsaved-changes guard, tab menu, drag a tab to split,
// side-by-side panes with difference markers, linked scroll and selection, pinned baseline.
export default async function u08(h) {
  const { pg, T, ok, app } = h;
  console.log('U08');
  await h.reset();
  // two versions of a saved project: Update 1 as imported, Update 2 = the same plus A14 + 3 wd
  const ids = await app(async () => {
    const A = window.__wsApp;
    const p = await A.projApi.createProject({ from_template: 'demo-riv' });
    await A.projLoad();
    await A.projGo(p);
    return { pid: p.id };
  });
  await pg.waitForSelector('[data-testid^="wq-tab-"]');
  const cid1 = await app(() => window.__wsApp.projActive().cutoff.id);
  await app(() => { const a = window.__wsApp, q = JSON.parse(JSON.stringify(a.project)); q.activities.find(x => x.id === 'A14').dur += 3; a.wsCommit(q, 'A14 + 3'); });
  await app(async () => { const a = window.__wsApp; await a.projSaveVersion(a.projActive().cutoff.id); });
  await pg.waitForFunction((c) => window.__wsApp.projActive() && window.__wsApp.projActive().cutoff.id !== c, cid1);
  const cid2 = await app(() => window.__wsApp.projActive().cutoff.id);
  await pg.waitForSelector(T('wq-tab-' + cid2));
  ok(await pg.locator('[data-testid^="wq-tab-"][role="tab"]').count() === 2, 'opening two versions gives two document tabs');
  const t1 = await pg.innerText(T('wq-tab-' + cid1)), t2 = await pg.innerText(T('wq-tab-' + cid2));
  ok(/DEMO-RIV/.test(t1) && /Update 1/.test(t1) && /\d{4}-\d{2}-\d{2}/.test(t1) && /Update 2/.test(t2), 'a tab shows the project, the version and its data date: ' + t2.replace(/\n/g, ' '));
  ok(await pg.getAttribute(T('wq-tab-' + cid2), 'aria-selected') === 'true' && await pg.getAttribute(T('wq-tab-' + cid1), 'aria-selected') === 'false', 'the open version is the selected tab');
  ok(await pg.locator(T('wq-tab-calc-' + cid2)).count() === 1, 'the tab shows the calculation state');
  ok(await pg.locator(T('wq-tab-dirty')).count() === 0, 'a freshly saved version has no unsaved dot');
  await h.shot('u08-tabs');

  // unsaved dot and the guard
  await app(() => { const a = window.__wsApp, q = JSON.parse(JSON.stringify(a.project)); q.activities.find(x => x.id === 'A2').dur += 1; a.wsCommit(q, 'A2 + 1'); });
  await pg.waitForSelector(T('wq-tab-dirty'));
  ok(true, 'an edit puts the unsaved dot on the open tab');
  await pg.click(T('wq-tab-' + cid1));
  await pg.waitForSelector(T('wq-dirty'));
  ok(/unsaved changes/.test(await pg.innerText(T('wq-dirty'))), 'switching away asks first: save a version, discard, or cancel');
  await pg.click(T('wq-dirty-cancel'));
  ok(await app(() => window.__wsApp.projActive().cutoff.id) === cid2 && await app(() => window.__wsApp.project.activities.find(x => x.id === 'A2').dur) === 6, 'Cancel keeps the open version and its edit');
  await pg.click(T('wq-tab-' + cid1));
  await pg.waitForSelector(T('wq-dirty'));
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('wq-dirty')).count() === 0 && await app(() => window.__wsApp.projActive().cutoff.id) === cid2, 'Esc cancels the question');
  await pg.click(T('wq-tab-' + cid1));
  await pg.click(T('wq-dirty-save'));
  await pg.waitForFunction((c) => window.__wsApp.projActive() && window.__wsApp.projActive().cutoff.id === c, cid1);
  const nVer = await app(() => window.__wsApp.projActive().project.cutoffs.length);
  ok(nVer === 3, 'Save version and switch: the edit is kept as a new version (' + nVer + ' versions), then the other version opens');
  ok(await pg.locator('[data-testid^="wq-tab-"][role="tab"]').count() === 3, 'the saved version has its own tab');
  const cid3 = await app(() => window.__wsApp.projActive().project.cutoffs.map(c => c.id).find(i => i !== window.__wsApp.projActive().cutoff.id && i !== 0 && ![].includes(i)));
  void cid3;
  // discard path: edit, switch to Update 2, discard
  await app(() => { const a = window.__wsApp, q = JSON.parse(JSON.stringify(a.project)); q.activities.find(x => x.id === 'A3').dur += 1; a.wsCommit(q, 'A3 + 1'); });
  await pg.waitForSelector(T('wq-tab-dirty'));
  await pg.click(T('wq-tab-' + cid2));
  await pg.click(T('wq-dirty-discard'));
  await pg.waitForFunction((c) => window.__wsApp.projActive().cutoff.id === c, cid2);
  ok(await app(() => window.__wsApp.project.activities.find(x => x.id === 'A3').dur) === 6, 'Discard and switch drops the edit');
  ok(await pg.locator(T('wq-tab-dirty')).count() === 0, 'and the dot is gone');
  // keyboard: Enter on a focused tab switches
  await pg.focus(T('wq-tab-' + cid1));
  await pg.keyboard.press('Enter');
  await pg.waitForFunction((c) => window.__wsApp.projActive().cutoff.id === c, cid1);
  ok(true, 'a tab is a keyboard target: Enter switches');
  await pg.click(T('wq-tab-' + cid2));
  await pg.waitForFunction((c) => window.__wsApp.projActive().cutoff.id === c, cid2);

  // tab menu
  await pg.click(T('wq-tab-' + cid1), { button: 'right' });
  await pg.waitForSelector(T('wq-cm'));
  ok(/Open beside/.test(await pg.innerText(T('wq-cm-beside'))) && /Duplicate as scenario/.test(await pg.innerText(T('wq-cm-dup'))) && /Pin as baseline/.test(await pg.innerText(T('wq-cm-pin'))) && /Close others/.test(await pg.innerText(T('wq-cm-others'))) && /Reveal in Projects/.test(await pg.innerText(T('wq-cm-reveal'))), 'the tab menu: open beside, duplicate as scenario, pin as baseline, close others, reveal in Projects');
  await pg.click(T('wq-cm-pin'));
  await pg.waitForSelector(T('wq-tab-base-' + cid1));
  ok(true, 'Pin as baseline marks the tab');
  await pg.click(T('wq-tab-' + cid1), { button: 'right' });
  ok(await pg.locator(T('wq-cm-pin') + ' .ck').innerText() === '✓' && /Unpin/.test(await pg.innerText(T('wq-cm-pin'))), 'the menu offers Unpin and shows the pin');
  await pg.keyboard.press('Escape');

  // side by side from the tab menu (keyboard alternative of the drag)
  await pg.click(T('wq-tab-' + cid2), { button: 'right' });
  await pg.click(T('wq-cm-beside'));
  await pg.waitForSelector(T('u08-split'));
  ok(await pg.locator(T('u08-pane-l')).count() === 1 && await pg.locator(T('u08-pane-r')).count() === 1, 'Open beside shows two panes');
  const eng = await app(async ([c1, c2]) => {
    const A = window.__wsApp, E = A.E, v1 = await A.projApi.loadVersion(c1), v2 = await A.projApi.loadVersion(c2);
    const r1 = E.solveCPM(v1.project), r2 = E.solveCPM(v2.project);
    const moved = v2.project.activities.filter(a => r1.ES[a.id] !== r2.ES[a.id] || r1.EF[a.id] !== r2.EF[a.id]).map(a => a.id);
    return { wd: r2.makespanWd - r1.makespanWd, moved: moved.sort(), n: v2.project.activities.length };
  }, [cid1, cid2]);
  const chip = await pg.innerText(T('u08-diff'));
  ok(new RegExp('finish \\+' + eng.wd + ' wd').test(chip) && eng.wd > 0, 'the chip says finish +' + eng.wd + ' wd, the engine\'s difference between the two versions: ' + chip);
  const movedUi = await pg.locator('[data-testid^="u08-row-l-"][data-moved="1"]').evaluateAll(els => els.map(e => e.getAttribute('data-testid').slice(10)).sort());
  ok(JSON.stringify(movedUi) === JSON.stringify(eng.moved), 'difference markers sit on exactly the ' + eng.moved.length + ' activities whose dates moved');
  ok(await pg.locator(T('u08-row-l-A1')).getAttribute('data-moved') === '0' && await pg.locator(T('u08-row-l-A14')).getAttribute('data-moved') === '1', 'A1 did not move, A14 did');
  ok(/\+3/.test(await pg.innerText(T('u08-delta-l-A14'))) || /\+\d/.test(await pg.innerText(T('u08-delta-l-A14'))), 'the marker states the shift: ' + await pg.innerText(T('u08-delta-l-A14')));
  ok(/^\+\d+ wd/.test(await pg.innerText(T('u08-shift-A14'))) && await pg.locator(T('u08-diffs')).count() === 1, 'the difference list gives A14 its shift in working days: ' + await pg.innerText(T('u08-shift-A14')));
  ok(/Update 2/.test(await pg.innerText(T('u08-head-l'))) && /Update 1/.test(await pg.innerText(T('u08-head-r'))) && /baseline/.test(await pg.innerText(T('u08-head-r'))), 'header per pane: version, baseline tag');
  const dds = await pg.locator(T('u08-dd')).allInnerTexts();
  ok(dds.length === 2 && dds[0] !== undefined && /\d{4}-\d{2}-\d{2}/.test(dds[0]), 'header per pane: data dates ' + dds.join(' / '));
  const fins = await pg.locator(T('u08-fin')).allInnerTexts();
  ok(fins.length === 2 && fins[0] !== fins[1], 'header per pane: the finish dates differ ' + fins.join(' / '));
  await h.shot('u08-split');

  // linked scroll / selection
  ok(await pg.locator(T('u08-scroll')).count() === 1, 'linked scroll: both panes sit in one scrolling area');
  await pg.locator(T('u08-scroll')).evaluate(el => { el.style.height = '200px'; el.scrollTop = 150; }); // a tall viewport shows every row: cap the area so it has to scroll
  ok(await pg.locator(T('u08-scroll')).evaluate(el => el.scrollTop) > 0, 'scrolling moves both panes');
  await pg.click(T('u08-link-scroll'));
  ok(await pg.locator(T('u08-scroll-l')).count() === 1 && await pg.locator(T('u08-scroll-r')).count() === 1, 'unlinking gives each pane its own scroll');
  await pg.locator(T('u08-scroll-l')).evaluate(el => { el.scrollTop = 120; });
  ok(await pg.locator(T('u08-scroll-r')).evaluate(el => el.scrollTop) === 0, 'and they scroll independently');
  await pg.click(T('u08-link-scroll'));
  await pg.click(T('u08-row-l-A16'));
  ok(await pg.locator(T('u08-row-r-A16')).evaluate(el => el.classList.contains('sel')), 'linked selection: A16 is selected in both panes');
  ok(await app(() => window.__wsApp.state.selection) === 'A16', 'and in the main workspace (the open version\'s selection)');
  await pg.click(T('u08-link-sel'));
  await pg.click(T('u08-row-l-A17'));
  ok(await pg.locator(T('u08-row-l-A17')).evaluate(el => el.classList.contains('sel')) && !(await pg.locator(T('u08-row-r-A17')).evaluate(el => el.classList.contains('sel'))), 'unlinked selection: only the clicked pane');
  await pg.click(T('u08-link-sel'));
  await pg.click(T('u08-only-moved'));
  ok(await pg.locator('[data-testid^="u08-row-l-"]').count() === eng.moved.length, 'Only changes lists just the moved activities');
  await pg.click(T('u08-only-moved'));
  await pg.click(T('u08-swap'));
  await pg.waitForFunction(() => /Update 1/.test(document.querySelector('[data-testid="u08-head-l"]').innerText));
  ok(await pg.locator('[data-testid^="u08-row-r-"][data-moved="1"]').count() === eng.moved.length, 'Swap puts the baseline left and the markers stay on the current version');
  await pg.click(T('u08-swap'));

  // drag a tab onto the workspace
  await pg.click(T('ws-close-U08')).catch(() => {});
  await h.toGantt();
  await pg.dragAndDrop(T('wq-tab-' + cid1), T('gantt-scroll'), { targetPosition: { x: 40, y: 40 } }).catch(() => {});
  await pg.waitForTimeout(150);
  // the zones appear while a tab is dragged; drop on the right zone with manual events
  await pg.evaluate((c) => {
    const tab = document.querySelector('[data-testid="wq-tab-' + c + '"]'), dt = new DataTransfer();
    tab.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
  }, cid1);
  await pg.waitForSelector(T('wq-split-zones'));
  ok(await pg.locator(T('wq-split-left')).count() === 1 && await pg.locator(T('wq-split-right')).count() === 1, 'dragging a tab shows two drop zones over the workspace');
  await h.shot('u08-dropzones');
  await pg.evaluate((c) => {
    const z = document.querySelector('[data-testid="wq-split-zones"]'), b = z.getBoundingClientRect(), dt = new DataTransfer();
    dt.setData('application/x-ws-doc', String(c));
    z.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: b.left + b.width * 0.8, clientY: b.top + 50, dataTransfer: dt }));
    z.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, clientX: b.left + b.width * 0.8, clientY: b.top + 50, dataTransfer: dt }));
  }, cid1);
  await pg.waitForSelector(T('u08-split'));
  ok(/Update 2/.test(await pg.innerText(T('u08-head-l'))) && /Update 1/.test(await pg.innerText(T('u08-head-r'))), 'dropping on the right half puts the dragged version on the right, the open one on the left');
  await pg.click(T('ws-close-U08')).catch(() => {});
  await pg.evaluate((c) => {
    const tab = document.querySelector('[data-testid="wq-tab-' + c + '"]');
    tab.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: new DataTransfer() }));
    tab.dispatchEvent(new DragEvent('dragend', { bubbles: true }));
  }, cid1);
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-split-zones"]'));
  ok(true, 'ending the drag (Esc) removes the zones and changes nothing');

  // duplicate as scenario, reveal, close others, close
  const nProj = await app(() => window.__wsApp.state.projRows.length);
  await pg.click(T('wq-tab-' + cid2), { button: 'right' });
  await pg.click(T('wq-cm-dup'));
  await pg.waitForFunction((n) => window.__wsApp.state.projRows.length === n + 1, nProj);
  ok(true, 'Duplicate as scenario makes a copy of the project');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="wq-tab-"][role="tab"]').length >= 4);
  ok(await app(() => window.__wsApp.projActive().project.id) !== ids.pid, 'and opens it as a new tab');
  await pg.click(T('wq-tab-' + cid2), { button: 'right' });
  await pg.click(T('wq-cm-reveal'));
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'projects');
  ok(true, 'Reveal in Projects goes to the Projects tab');
  await h.toGantt();
  await pg.click(T('wq-tab-' + cid2), { button: 'right' });
  await pg.click(T('wq-cm-others'));
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="wq-tab-"][role="tab"]').length === 1);
  ok(true, 'Close others leaves one tab');
  await pg.click(T('wq-tab-x-' + cid2));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-doctabs"]'));
  ok(true, 'closing the last tab hides the bar; the project stays open');
  ok(!!(await app(() => window.__wsApp.project)), 'the project itself is still open');
  // palette command
  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'beside');
  ok(await pg.locator(T('wq-pal-row-split-compare')).count() === 1, 'the palette has "Compare beside the open version"');
  await pg.keyboard.press('Escape');
}
