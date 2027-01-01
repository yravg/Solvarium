// U08: version isolation, the unsaved guard, ViewTabs, and side-by-side schedule comparison.
export default async function u08(h) {
  const { pg, T, ok, app } = h;
  console.log('U08');
  await h.reset();
  const active = () => app(() => window.__wsApp.projActive());
  const waitVersion = (cid) => pg.waitForFunction(id => window.__wsApp.projActive()?.cutoff.id === id, cid);
  const duration = (id) => app(key => window.__wsApp.project.activities.find(a => a.id === key).dur, id);
  const editDuration = (id, delta) => app(([key, change]) => {
    const a = window.__wsApp, project = structuredClone(a.project);
    project.activities.find(row => row.id === key).dur += change;
    a.wsCommit(project, key + ' duration edit');
  }, [id, delta]);
  const picker = pg.getByTestId('version-picker-btn');
  const menu = pg.getByTestId('version-menu');
  const openPicker = async () => { await picker.click(); await menu.waitFor(); };
  const pickVersion = async (cid, keyboard = false) => {
    await openPicker();
    const row = menu.getByTestId('ver-pick-' + cid);
    if (keyboard) await row.press('Enter');
    else await row.click();
  };
  const versions = menu.locator('[data-testid^="ver-row-"]');
  const newUpdate = async (name) => {
    await openPicker();
    await menu.getByTestId('picker-new-update').click();
    await pg.getByTestId('new-update-label').fill(name);
    await pg.getByTestId('new-update-submit').click();
    await picker.filter({ hasText: name }).waitFor();
    return (await active()).cutoff.id;
  };
  const dirty = pg.getByTestId('wq-vtab-dirty');
  const guard = pg.getByTestId('ws-unsaved').getByRole('alertdialog');

  // A regular local project on the same Riverside schedule exercises the real guard.
  const project = await app(async () => {
    const a = window.__wsApp;
    const row = await a.projApi.createProject({
      project: structuredClone(a.project), startDate: a.state.startDate, code: 'W3-RIV', cutoff_date: '2024-07-15',
    });
    await a.projLoad();
    await a.projGo(row);
    return row;
  });
  await h.toGantt();
  await picker.waitFor();
  const cid1 = (await active()).cutoff.id;
  const baseA2 = await duration('A2'), baseA3 = await duration('A3');
  await editDuration('A14', 3);
  const cid2 = await newUpdate('Update 2');
  await openPicker();
  ok(await versions.count() === 2, 'the Version dropdown lists both stored versions');
  const baseRow = menu.getByTestId('ver-row-' + cid1), currentRow = menu.getByTestId('ver-row-' + cid2);
  ok(await menu.getByText(project.code + ' · Project versions', { exact: true }).isVisible() &&
    /Update 1/.test(await baseRow.innerText()) && /Update 2/.test(await currentRow.innerText()) &&
    await baseRow.locator('.cps-row-sub').innerText() === 'Mon 15-Jul-24' &&
    await currentRow.locator('.cps-row-sub').innerText() === 'Mon 22-Jul-24',
  'the Version menu shows the project, both versions and their data dates');
  ok(await currentRow.locator('.cps-chk').textContent() === '✓' && await baseRow.locator('.cps-chk').textContent() === '', 'the current version is checked');
  ok(await baseRow.getByText('Baseline', { exact: true }).isVisible(), 'the oldest version is marked as the compare baseline');
  await h.shot('u08-versions');
  await pg.keyboard.press('Escape');
  const stamp = pg.getByTestId('ws-sb-stamp');
  const calcStamp = await app(() => window.__wsApp.calcStamp());
  ok(await stamp.isVisible() && calcStamp.length > 0 && (await stamp.innerText()).trim() === calcStamp,
    'the status bar shows the calculation stamp for the open version');
  ok(await dirty.count() === 0, 'a freshly saved update has no unsaved dot');

  await editDuration('A2', 1);
  await dirty.waitFor();
  ok(true, 'an edit puts the unsaved dot on the active view tab');
  await pickVersion(cid1);
  await guard.waitFor();
  ok(/unsaved changes/i.test(await guard.innerText()) &&
    (await Promise.all(['save', 'discard', 'cancel'].map(choice => guard.getByTestId('ws-unsaved-' + choice).isEnabled()))).every(Boolean),
  'switching versions offers Save, Discard and Cancel');
  await guard.getByTestId('ws-unsaved-cancel').click();
  ok((await active()).cutoff.id === cid2 && await duration('A2') === baseA2 + 1, 'Cancel keeps the open version and its exact edit');
  await pickVersion(cid1);
  await guard.waitFor();
  await pg.keyboard.press('Escape');
  await guard.waitFor({ state: 'hidden' });
  ok((await active()).cutoff.id === cid2 && await duration('A2') === baseA2 + 1, 'Escape cancels the question and preserves the edit');
  await pickVersion(cid1);
  await guard.getByTestId('ws-unsaved-save').click();
  await waitVersion(cid1);
  ok(await duration('A2') === baseA2, 'Save and switch opens the unchanged baseline');
  await pickVersion(cid2, true);
  await waitVersion(cid2);
  ok(await duration('A2') === baseA2 + 1 && await dirty.count() === 0, 'keyboard selection reopens Update 2 with the saved edit and no unsaved dot');

  const cid3 = await newUpdate('Update 3');
  await openPicker();
  ok(await versions.count() === 3 && await menu.getByTestId('ver-pick-' + cid3).isVisible(), 'explicit New Update adds a third selectable version');
  await pg.keyboard.press('Escape');
  await pickVersion(cid1);
  await waitVersion(cid1);
  await editDuration('A3', 1);
  await dirty.waitFor();
  await pickVersion(cid2);
  await guard.getByTestId('ws-unsaved-discard').click();
  await waitVersion(cid2);
  await pickVersion(cid1);
  await waitVersion(cid1);
  ok(await duration('A3') === baseA3 && await dirty.count() === 0, 'Discard leaves the original version and clears the unsaved dot');
  await pickVersion(cid2);
  await waitVersion(cid2);

  // The browser tab is the version isolation boundary. Open the baseline and reload it.
  await openPicker();
  const opening = pg.waitForEvent('popup');
  await menu.getByTestId('ver-newtab-' + cid1).click();
  const peer = await opening;
  await peer.getByTestId('version-picker-btn').filter({ hasText: 'Update 1' }).waitFor();
  await peer.reload();
  await peer.getByTestId('version-picker-btn').filter({ hasText: 'Update 1' }).waitFor();
  ok((await active()).cutoff.id === cid2 && /Update 2/.test(await picker.innerText()) &&
    await peer.evaluate(() => window.__wsApp.projActive().cutoff.label) === 'Update 1',
  'another browser tab keeps the baseline across reload without switching the source tab');
  await peer.close();

  await openPicker();
  await menu.getByTestId('ver-compare-u08').click();
  await pg.getByTestId('u08-split').waitFor();
  ok(await pg.getByTestId('u08-pane-l').count() === 1 && await pg.getByTestId('u08-pane-r').count() === 1, 'Compare with Baseline opens both panes');
  const eng = await app(async ([c1, c2]) => {
    const A = window.__wsApp, E = A.E, v1 = await A.projApi.loadVersion(c1), v2 = await A.projApi.loadVersion(c2);
    const r1 = E.solveCPM(v1.project), r2 = E.solveCPM(v2.project);
    const moved = v2.project.activities.filter(a => r1.ES[a.id] !== r2.ES[a.id] || r1.EF[a.id] !== r2.EF[a.id]).map(a => a.id);
    return { wd: r2.makespanWd - r1.makespanWd, a14: r2.EF.A14 - r1.EF.A14, moved: moved.sort() };
  }, [cid1, cid2]);
  const chip = await pg.innerText(T('u08-diff'));
  ok(new RegExp('finish \\+' + eng.wd + ' wd').test(chip) && eng.wd > 0, 'the chip says finish +' + eng.wd + ' wd, the engine\'s difference between the two versions: ' + chip);
  const movedUi = await pg.locator('[data-testid^="u08-row-l-"][data-moved="1"]').evaluateAll(els => els.map(e => e.getAttribute('data-testid').slice(10)).sort());
  ok(JSON.stringify(movedUi) === JSON.stringify(eng.moved), 'difference markers sit on exactly the ' + eng.moved.length + ' activities whose dates moved');
  ok(await pg.locator(T('u08-row-l-A1')).getAttribute('data-moved') === '0' && await pg.locator(T('u08-row-l-A14')).getAttribute('data-moved') === '1', 'A1 did not move, A14 did');
  ok(await pg.innerText(T('u08-delta-l-A14')) === '+' + eng.a14 + 'd', 'the marker states the exact shift: ' + await pg.innerText(T('u08-delta-l-A14')));
  ok((await pg.innerText(T('u08-shift-A14'))).startsWith('+' + eng.a14 + ' wd') && await pg.locator(T('u08-diffs')).count() === 1, 'the difference list gives A14 its exact shift in working days: ' + await pg.innerText(T('u08-shift-A14')));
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
  ok(await pg.getByTestId('u08-head-l').getByTestId('u08-base-tag').isVisible() &&
    await pg.getByTestId('u08-delta-r-A14').innerText() === '+' + eng.a14 + 'd' &&
    await pg.locator('[data-testid^="u08-row-r-"][data-moved="1"]').count() === eng.moved.length,
  'Swap puts the baseline left and the exact markers stay on the current version');
  await pg.click(T('u08-swap'));


  // The right-click shortcut must open the same comparison without changing the active version.
  await pg.getByTestId('ws-close-U08').click();
  await pg.getByTestId('switcher').click({ button: 'right' });
  await pg.getByTestId('pill-compare-u08').click();
  await pg.getByTestId('u08-split').waitFor();
  ok(/Update 2/.test(await pg.getByTestId('u08-head-l').innerText()) &&
    /Update 1/.test(await pg.getByTestId('u08-head-r').innerText()) && (await active()).cutoff.id === cid2,
  'the shortcut opens Update 1 on the right beside the unchanged live Update 2');
  await pg.getByTestId('ws-close-U08').click();

  // ViewTabs operate on views inside the project and provide Close others and Close.
  const viewTabs = pg.getByTestId('wq-viewtabs');
  const openView = async (id) => {
    await viewTabs.getByTestId('wq-vtab-add').click();
    await viewTabs.getByTestId('wq-vtab-pick-' + id).click();
    await viewTabs.getByTestId('wq-vtab-' + id).waitFor();
  };
  await openView('data');
  await openView('risk');
  const gantt = viewTabs.getByTestId('wq-vtab-gantt');
  await gantt.press('Enter');
  ok(await gantt.getAttribute('aria-selected') === 'true' && (await active()).cutoff.id === cid2,
    'keyboard view switching preserves the active project version');
  await viewTabs.getByTestId('wq-vtab-risk').click({ button: 'middle' });
  await viewTabs.getByTestId('wq-vtab-risk').waitFor({ state: 'detached' });
  await viewTabs.getByTestId('wq-vtab-add').click();
  await viewTabs.getByTestId('wq-vtab-close-others').click();
  ok(await viewTabs.getByRole('tab').count() === 1 && (await active()).cutoff.id === cid2,
    'Close others leaves the active view and keeps the project open');

  await pg.keyboard.press('Control+k');
  await pg.fill(T('wq-palette-input'), 'beside');
  ok(await pg.locator(T('wq-pal-row-split-compare')).count() === 1, 'the palette has Compare beside the open version');
  await pg.keyboard.press('Escape');

  // The project catalogue now owns revealing and duplicating a project.
  await pg.getByTestId('switcher').click();
  await pg.getByTestId('switch-home').click();
  await pg.getByTestId('home-shelf-mine').click();
  const original = pg.getByTestId('pf-project-' + project.code);
  await original.waitFor();
  ok(await app(() => window.__wsApp.state.tab) === 'projects', 'the project switcher opens Projects with the original project listed');
  const count = await app(() => window.__wsApp.state.projRows.length);
  await original.getByTestId('project-duplicate-' + project.code).click();
  await pg.waitForFunction(({ originalId, n }) => window.__wsApp.state.projRows.length === n + 1 &&
    window.__wsApp.projActive()?.project.id !== originalId, { originalId: project.id, n: count });
  const duplicate = (await active()).project;
  ok(duplicate.id !== project.id && duplicate.cutoffs.length > 0, 'Duplicate creates and opens a separate project');
  ok(await app(pid => window.__wsApp.state.projRows.find(row => row.id === pid).cutoffs.length, project.id) === 3,
    'duplicating leaves all three original versions intact');
}
