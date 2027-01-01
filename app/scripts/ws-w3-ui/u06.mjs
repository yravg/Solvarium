// U06: mini toolbar, uniform context menus, go to / find, breadcrumb, back / forward, quick toggles, Spider row keys.
export default async function u06(h) {
  const { pg, T, ok, app, act, expect } = h;
  console.log('U06');
  await h.toGantt();
  const baseWd = await h.makespan();
  const nBefore = await app(() => window.__wsApp.project.activities.length);
  await pg.click(T('gt-row-A14'));
  await pg.click(T('gt-row-A15'), { modifiers: ['ControlOrMeta'] });
  await pg.click(T('gt-row-A16'), { modifiers: ['ControlOrMeta'] });
  ok(JSON.stringify(await app(() => window.__wsApp.state.selection)) === '["A14","A15","A16"]', 'Ctrl+click builds a multi-selection');
  await pg.waitForSelector(T('wq-mini-toolbar'));
  ok(/3/.test(await pg.innerText(T('wq-mt-count'))), 'the mini toolbar appears over the selection');
  ok(await pg.locator('[data-ws-sel]').count() === 3, 'the selected rows are marked');
  ok(/3 rows, 27 wd/.test(await pg.innerText(T('wq-sum'))), 'sum chip: 10 + 9 + 8 = 27 wd over 3 rows');
  for (const b of ['link', 'unlink', 'assign', 'duration', 'delay', 'filter']) ok(await pg.locator(T('wq-mt-' + b)).count() === 1, 'mini toolbar button: ' + b);
  const tb = await pg.locator(T('wq-mini-toolbar')).boundingBox(), rowB = await pg.locator(T('gt-row-A14')).boundingBox();
  ok(tb.y < rowB.y + rowB.height && tb.y > 0, 'the toolbar sits at the selection');
  await h.shot('u06-minitoolbar');

  // Shift+click selects a range
  await pg.click(T('gt-row-A12'));
  await pg.click(T('gt-row-A16'), { modifiers: ['Shift'] });
  ok(JSON.stringify(await app(() => window.__wsApp.state.selection)) === '["A12","A13","A14","A15","A16"]', 'Shift+click selects the range A12 to A16');
  await pg.click(T('gt-row-A14'));
  await pg.click(T('gt-row-A15'), { modifiers: ['ControlOrMeta'] });
  await pg.click(T('gt-row-A16'), { modifiers: ['ControlOrMeta'] });

  // Link selected: the chain in early-start order is A15 (ES 52) -> A14 (ES 57); A14 -> A16 exists. Cross-checked with the engine.
  const expLink = await expect("p.activities.find(a => a.id === 'A14').preds.push({ id: 'A15', type: 'FS', lag: 0 });");
  await pg.click(T('wq-mt-link'));
  await pg.waitForFunction((w) => window.__wsApp.baseline.makespanWd === w, expLink);
  ok(await h.makespan() === expLink && expLink > baseWd, 'Link selected adds A15 -> A14: finish ' + baseWd + ' -> ' + expLink + ' wd, equal to the engine on the edited copy');
  ok(JSON.stringify((await act('A14')).preds.map(l => l.id)) === '["A12","A15"]', 'the link is in the project data');
  await h.undo();
  ok(await h.makespan() === baseWd && JSON.stringify((await act('A14')).preds.map(l => l.id)) === '["A12"]', 'one undo step restores the finish ' + baseWd);
  // Unlink: the links among A14, A15, A16 (A14 -> A16 and A15 -> A16)
  const expUnlink = await expect("p.activities.find(a => a.id === 'A16').preds = [];");
  await pg.click(T('gt-row-A14'));
  await pg.click(T('gt-row-A15'), { modifiers: ['ControlOrMeta'] });
  await pg.click(T('gt-row-A16'), { modifiers: ['ControlOrMeta'] });
  await pg.click(T('wq-mt-unlink'));
  await pg.waitForFunction((w) => window.__wsApp.baseline.makespanWd === w, expUnlink);
  ok(JSON.stringify((await act('A16')).preds.map(l => l.id)) === '[]' && await h.makespan() === expUnlink, 'Unlink removes the links among the selected rows: finish ' + expUnlink + ' wd as the engine says');
  await h.undo();
  ok(await h.makespan() === baseWd, 'and one undo brings back ' + baseWd);
  await app(() => window.__wsApp.setState({ selection: null }));

  // Duration on A14 only
  const expDur = await expect("p.activities.find(a => a.id === 'A14').dur = 12;");
  await pg.click(T('gt-row-A14'));
  await pg.waitForSelector(T('wq-mt-duration'));
  await pg.click(T('wq-mt-duration'));
  await pg.fill(T('wq-mt-value'), '12');
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A14').dur === 12);
  ok(await h.makespan() === expDur && expDur > baseWd, 'Duration 12 on A14: finish ' + expDur + ' wd as the engine says');
  await h.undo();
  ok((await act('A14')).dur === 10 && await h.makespan() === baseWd, 'undo restores the duration and the finish');

  // Delay on A16: lag on both incoming links
  const expDelay = await expect("p.activities.find(a => a.id === 'A16').preds.forEach(l => { l.lag += 2; });");
  await pg.click(T('gt-row-A16'));
  await pg.click(T('wq-mt-delay'));
  await pg.fill(T('wq-mt-value'), '2');
  await pg.click(T('wq-mt-apply'));
  await pg.waitForFunction((w) => window.__wsApp.baseline.makespanWd === w, expDelay);
  ok(await h.makespan() === expDelay && expDelay > baseWd, 'Delay 2 on A16 (lag on its links): finish ' + expDelay + ' wd as the engine says');
  await h.undo();

  // Assign shows the new peak before the change
  await pg.click(T('gt-row-A14'));
  await pg.click(T('wq-mt-assign'));
  await pg.selectOption(T('wq-mt-res'), 'PIL');
  await pg.fill(T('wq-mt-units'), '1');
  // on the CPM dates the two piling activities (A7, A8) already overlap: PIL peak 2 of 1; A14 runs later, so one more unit leaves it at 2
  ok(/PIL peak 2 to 2 of 1/.test(await pg.innerText(T('wq-mt-peak'))), 'Assign previews the peak: ' + await pg.innerText(T('wq-mt-peak')));
  await pg.fill(T('wq-mt-units'), '3');
  ok(/PIL peak 2 to 3 of 1/.test(await pg.innerText(T('wq-mt-peak'))) && await pg.locator(T('wq-mt-peak') + '.over').count() === 1, 'three units on A14 raise the peak to 3 and flag it over the capacity of 1');
  await pg.fill(T('wq-mt-units'), '1');
  await pg.click(T('wq-mt-apply'));
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A14').req.PIL === 1);
  ok(true, 'Apply assigns the resource');
  await h.undo();
  ok((await act('A14')).req.PIL === undefined, 'undo removes the assignment');

  // Filter to selection (a plain click on the selected row toggles it off, so start from no selection)
  await app(() => window.__wsApp.setState({ selection: null }));
  await pg.click(T('gt-row-A14'));
  await pg.click(T('gt-row-A15'), { modifiers: ['ControlOrMeta'] });
  await pg.click(T('wq-mt-filter'));
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="gt-row-"]').length === 2);
  ok(true, 'Filter to selection shows only the selected rows');
  await app(() => window.__wsApp.setState(s => ({ gantt: { ...s.gantt, focus: null }, selection: null })));
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid^="gt-row-"]').length > 20);

  // right-click menus: a single row (and bar, column) keeps the Gantt's own menu; several selected rows get the shared menu
  await pg.click(T('gt-row-A12'));
  await pg.click(T('gt-row-A15'), { button: 'right' });
  await pg.waitForSelector(T('gt-menu-row'));
  ok(await pg.locator(T('wq-cm')).count() === 0, 'a right-click on one Gantt row opens the Gantt menu only (one menu, not two)');
  await pg.keyboard.press('Escape');
  const two = async () => { await app(() => window.__wsApp.setState({ selection: null })); await pg.click(T('gt-row-A14')); await pg.click(T('gt-row-A15'), { modifiers: ['ControlOrMeta'] }); };
  await two();
  await pg.click(T('gt-row-A15'), { button: 'right' });
  await pg.waitForSelector(T('wq-cm'));
  const menuText = await pg.innerText(T('wq-cm'));
  ok(/EDIT/i.test(menuText) && /CLIPBOARD/i.test(menuText) && /LOGIC AND RESOURCES/i.test(menuText) && /VIEW/i.test(menuText), 'the row menu has the four groups in order');
  const modifier = await pg.evaluate(() => /^Mac/i.test(navigator.platform) ? 'Cmd' : 'Ctrl');
  ok((await pg.innerText(T('wq-cm-duplicate'))).includes(modifier + '+D') && /Del/.test(await pg.innerText(T('wq-cm-delete-rows'))) && (await pg.innerText(T('wq-cm-copy'))).includes(modifier + '+C') && /Ins/.test(await pg.innerText(T('wq-cm-insert-row'))), 'menu items show their shortcut');
  ok(JSON.stringify(await app(() => window.__wsApp.state.selection)) === '["A14","A15"]' && await pg.getAttribute(T('wq-cm-link-selected'), 'aria-disabled') === null, 'a right-click inside the selection keeps it and enables Link');
  await h.shot('u06-contextmenu');
  await pg.click(T('wq-cm-duplicate'));
  await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n + 2, nBefore);
  ok((await app(() => window.__wsApp.project.activities.map(a => a.name))).filter(x => x === 'Steel frame B (copy)').length === 1, 'Duplicate from the menu adds "Steel frame B (copy)" (and the other selected row)');
  await h.undo();
  ok(await app(() => window.__wsApp.project.activities.length) === nBefore, 'one undo removes the copies');
  await two();
  await pg.click(T('gt-row-A15'), { button: 'right' });
  await pg.waitForSelector(T('wq-cm'));
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('wq-cm')).count() === 0, 'Esc closes the menu');
  await pg.keyboard.press('Shift+F10');
  await pg.waitForSelector(T('wq-cm'));
  ok(true, 'Shift+F10 opens the context menu at the selection');
  await pg.keyboard.press('Escape');
  await two();
  await pg.click(T('gt-row-A15'), { button: 'right' });
  await pg.click(T('wq-cm-duration'));
  await pg.waitForSelector(T('wq-mt-value'));
  ok(true, 'a menu item that needs a value opens the toolbar popover');
  await pg.keyboard.press('Escape');

  // Go to
  await app(() => window.__wsApp.setState({ selection: null }));
  await pg.keyboard.press('Control+g');
  await pg.waitForSelector(T('wq-goto'));
  await pg.fill(T('wq-goto-input'), 'A14');
  await pg.waitForSelector(T('wq-goto-hit-A14'));
  const prev = await pg.innerText(T('wq-goto-preview'));
  ok(/A14 Steel frame A/.test(prev) && /10 wd/.test(prev) && /Total float/.test(prev), 'Go to A14 previews its dates and float: ' + prev.replace(/\n/g, ' | '));
  await h.shot('u06-goto');
  await pg.fill(T('wq-goto-input'), 'steel');
  ok(await pg.locator('[data-testid^="wq-goto-hit-"]').count() === 2, 'Go to by name: Steel frame A and B');
  await pg.fill(T('wq-goto-input'), 'A14');
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => window.__wsApp.state.selection === 'A14');
  ok(await pg.locator(T('wq-goto')).count() === 0, 'Enter selects the activity and closes Go to');
  await pg.waitForTimeout(250);
  const inView = await pg.evaluate(() => { const r = document.querySelector('[data-testid="gt-row-A14"]').getBoundingClientRect(), s = document.querySelector('[data-testid="gantt-scroll"]').getBoundingClientRect(); return r.top >= s.top - 1 && r.bottom <= s.bottom + 1; });
  ok(inView, 'the Gantt scrolled A14 into view');
  await pg.keyboard.press('Control+g');
  await pg.fill(T('wq-goto-input'), '2024-08-20');
  await pg.waitForSelector('[data-testid^="wq-goto-hit-"]');
  const dateHits = await pg.locator('[data-testid^="wq-goto-hit-"]').evaluateAll(els => els.map(e => e.getAttribute('data-testid').slice(12)));
  // 2024-08-20 is day 36 from 2024-07-15: the activities whose CPM bar covers it
  const wantDate = await app(() => { const a = window.__wsApp, c = a.baseline; return a.project.activities.filter(x => c.ES[x.id] <= 36 && 36 < Math.max(c.EF[x.id], c.ES[x.id] + 1)).map(x => x.id).sort().join(); });
  ok(dateHits.length >= 1 && dateHits.slice().sort().join() === wantDate, 'Go to a date lists the activities running that day: ' + dateHits.join());
  await pg.keyboard.press('Escape');

  // Find
  await app(() => window.__wsApp.setState({ selection: null }));
  await pg.keyboard.press('Control+f');
  await pg.waitForSelector(T('wq-find'));
  await pg.fill(T('wq-find-input'), 'piling');
  await pg.waitForFunction(() => /1 of 2/.test(document.querySelector('[data-testid="wq-find-count"]').innerText));
  ok(true, 'Find counts the matches: 1 of 2');
  ok(await pg.locator('[data-ws-found]').count() === 2, 'matches are marked in every row');
  await pg.keyboard.press('Enter');
  await pg.waitForFunction(() => /2 of 2/.test(document.querySelector('[data-testid="wq-find-count"]').innerText));
  ok(await app(() => window.__wsApp.state.selection) === 'A8', 'Enter steps to the next match (A8 Piling zone B) and selects it');
  await pg.keyboard.press('Shift+Enter');
  await pg.waitForFunction(() => /1 of 2/.test(document.querySelector('[data-testid="wq-find-count"]').innerText));
  await pg.keyboard.press('F3');
  await pg.waitForFunction(() => /2 of 2/.test(document.querySelector('[data-testid="wq-find-count"]').innerText));
  ok(true, 'F3 repeats the search');
  await h.shot('u06-find');
  await pg.click(T('wq-find-replace-toggle'));
  await pg.fill(T('wq-find-repl'), 'Pile driving');
  await pg.click(T('wq-find-replace-all'));
  await pg.waitForFunction(() => window.__wsApp.project.activities.find(a => a.id === 'A7').name === 'Pile driving — zone A');
  ok((await act('A8')).name === 'Pile driving — zone B', 'Replace all renames both activities');
  await h.undo();
  ok((await act('A8')).name === 'Piling — zone B', 'one undo restores the names');
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('wq-find')).count() === 0, 'Esc closes the find bar');

  // breadcrumb + history
  await pg.click(T('gt-row-A14'));
  await pg.waitForSelector(T('wq-bc-act'));
  ok(await pg.getByTestId('switcher').isVisible() && /Superstructure/.test(await pg.innerText(T('wq-bc-wbs'))) &&
    /A14 Steel frame A/.test(await pg.innerText(T('wq-bc-act'))), 'the project switcher and the WBS and activity breadcrumb are visible');
  // 1500 px with the Gantt toolbar in the strip: the trail used to shrink to ~12 px per segment (quick.css); it keeps a readable width and the actions stay on screen
  const wid = await pg.evaluate(() => ({
    vw: innerWidth,
    crumbs: document.querySelector('[data-testid="wq-breadcrumb"]').getBoundingClientRect().width,
    segs: ['switcher', 'wq-bc-wbs', 'wq-bc-act'].map(id => document.querySelector('[data-testid="' + id + '"]').getBoundingClientRect().width),
  }));
  ok(wid.vw === 1500 && wid.crumbs >= 240 && wid.segs.every(w => w >= 44), 'breadcrumb at 1500 px with the Gantt toolbar: trail ' + Math.round(wid.crumbs) + ' px, segments ' + wid.segs.map(Math.round).join(' / ') + ' px (not ~12)');
  await h.shot('u06-breadcrumb');
  await pg.click(T('wq-bc-act'));
  await pg.click(T('wq-cm-aA15'));
  await pg.waitForFunction(() => window.__wsApp.state.selection === 'A15');
  ok(true, 'a breadcrumb segment opens a menu of its siblings and navigates');
  await pg.click(T('wq-bc-wbs'));
  ok(await pg.locator('[data-testid^="wq-cm-w"]').count() >= 6, 'the WBS segment lists every phase');
  await pg.keyboard.press('Escape');
  await pg.keyboard.press('Alt+ArrowLeft');
  await pg.waitForFunction(() => window.__wsApp.state.selection === 'A14');
  ok(true, 'Alt+Left goes back to A14');
  await pg.keyboard.press('Alt+ArrowRight');
  await pg.waitForFunction(() => window.__wsApp.state.selection === 'A15');
  ok(true, 'Alt+Right goes forward to A15');
  ok(await pg.isDisabled(T('wq-nav-forward')), 'forward is disabled at the end of the history');
  await pg.click(T('wq-nav-back'), { button: 'right' }); // the labelled pair is always on screen; the old chevron folds away with the Gantt toolbar at 1500 px
  ok(await pg.locator('[data-testid^="wq-cm-h"]').count() >= 3, 'the history list shows the steps');
  await pg.keyboard.press('Escape');
  // Shift+F10 / the context-menu key reaches the button as a native contextmenu event (CDP key events do not synthesise it, so dispatch it)
  await pg.dispatchEvent(T('wq-nav-back'), 'contextmenu');
  ok(await pg.locator('[data-testid^="wq-cm-h"]').count() >= 3 && /Shift\+F10/.test(await pg.getAttribute(T('wq-nav-back'), 'title')), 'the keyboard contextmenu on Back lists the history, and the tooltip names Shift+F10');
  await pg.keyboard.press('Escape');

  // quick toggles (in the Gantt options popover, opened from the Display toolbar)
  await pg.click(T('rb-gtopts'));
  await pg.click(T('wq-tg-links'));
  const links1 = await app(() => window.__wsApp.state.gantt.links);
  await pg.click(T('wq-tg-links'));
  ok(links1 === false && await app(() => window.__wsApp.state.gantt.links) === true, 'the Links toggle switches the link arrows');
  await pg.click(T('wq-tg-density'));
  ok(await app(() => window.__wsApp.state.gantt.rowsPerCell) === 2, 'the density toggle switches rows per cell');
  await pg.click(T('wq-tg-density'));
  await pg.click(T('wq-tg-days'));
  ok(await app(() => window.__wsApp.state.gantt.floatUnit) === 'd', 'the days toggle shows float in days');
  await pg.click(T('wq-tg-days'));
  await pg.keyboard.press('Escape');

  // Spider row keys: copy / paste / delete / insert
  await pg.click(T('gt-row-A13'));
  await pg.keyboard.press('Control+c');
  await pg.keyboard.press('Control+v');
  await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n + 1, nBefore);
  ok(true, 'Ctrl+C then Ctrl+V pastes a copy of the row');
  ok((await app(() => window.__wsApp.state.selection)) !== 'A13', 'the pasted row becomes the selection');
  await pg.keyboard.press('Delete');
  await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n, nBefore);
  ok(true, 'Del removes the selected (pasted) row');
  await pg.click(T('gt-row-A13'));
  await pg.keyboard.press('Insert');
  await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n + 1, nBefore);
  ok(true, 'Ins adds a new activity after the selection');
  await pg.keyboard.press('Control+z');
  await pg.waitForFunction((n) => window.__wsApp.project.activities.length === n, nBefore);
  ok(true, 'Ctrl+Z undoes it');
  await pg.click(T('gt-row-A13'));
  await pg.keyboard.press('Control+Shift+c');
  await pg.getByTestId('toast').getByText('Copied: 1 rows, 6 working days', { exact: true }).waitFor();
  ok(true, 'Ctrl+Shift+C copies the total of the selection');
  await pg.keyboard.press('Control+a');
  ok(await app(() => window.__wsApp.state.selection.length) === 30, 'Ctrl+A selects all 30 activities');
  await app(() => window.__wsApp.setState({ selection: null }));
  await pg.waitForFunction(() => window.__wsApp.state.selection === null);
  // keys are ignored while typing in a field
  await pg.keyboard.press('Control+g');
  await pg.fill(T('wq-goto-input'), 'a');
  await pg.keyboard.press('Control+a');
  await pg.waitForTimeout(150);
  ok(await app(() => window.__wsApp.state.selection) === null, 'Ctrl+A inside a text field selects text, not rows');
  await pg.keyboard.press('Escape');
  ok(await h.makespan() === baseWd && await app(() => window.__wsApp.project.activities.length) === nBefore, 'every edit was undone: the schedule is back to ' + baseWd + ' wd');

  // the Quick access window: switches, history, shortcuts
  await app(() => window.__wsApp.wsOpen('U06'));
  await pg.waitForSelector(T('u06'));
  ok(await pg.locator(T('u06-keys') + ' kbd').count() >= 15, 'the window lists the quick-access shortcuts from the registry');
  await app(() => window.__wsApp.setState({ selection: 'A14' })); // the Quick access window floats over the Gantt rows, so select by state
  ok(await pg.locator(T('wq-mini-toolbar')).count() === 1, 'the mini toolbar is on by default');
  await pg.click(T('u06-mini'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-mini-toolbar"]'));
  ok(true, 'switching the mini toolbar off hides it');
  await pg.click(T('u06-mini'));
  await pg.click(T('u06-strip'));
  await pg.waitForFunction(() => !document.querySelector('[data-testid="wq-strip"]'));
  ok(true, 'switching the strip off hides it');
  await pg.click(T('u06-strip'));
  await pg.waitForSelector(T('wq-strip'));
  ok(await pg.locator('[data-testid^="u06-hist-"]').count() >= 2, 'the history list is in the window');
  await h.shot('u06-window');
  await pg.click(T('ws-close-U06')).catch(() => {});
}
