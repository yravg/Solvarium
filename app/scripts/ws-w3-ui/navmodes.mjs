// The header navigation default is the grouped ribbon ('groups'); the flat tab row ('tabs') stays selectable; the U06 breadcrumb and quick toggles, U09 focus mode and the palette work in both modes ('tabs' and 'groups').
export default async function navmodes(h) {
  const { pg, ok, app, T } = h;
  console.log('Navigation modes');
  await h.reset();
  const mode = () => pg.evaluate(async () => (await import('/src/workspace/logic/panels.js')).getPanels().get('header').nav);
  ok(await mode() === 'groups', 'a fresh profile has the grouped ribbon (nav "groups")');
  for (const m of ['tabs', 'groups']) {
    await pg.evaluate(async (v) => (await import('/src/workspace/logic/panels.js')).getPanels().patch('header', { nav: v }), m);
    await h.toGantt();
    ok(await mode() === m, m + ': header navigation set');
    await app(() => window.__wsApp.setState({ selection: null }));
    await pg.click(T('gt-row-A14'));
    await pg.waitForSelector(T('wq-bc-act'));
    const hdr = await pg.locator('.gtop').boundingBox();
    const bc = await pg.getByTestId('wq-breadcrumb').boundingBox();
    ok(!!hdr && !!bc && /A14 Steel frame A/.test(await pg.innerText(T('wq-bc-act'))) && bc.y >= hdr.y + hdr.height - 1, m + ': the breadcrumb shows below the header');
    if (await pg.locator(T('rb-gtopts')).count()) await pg.click(T('rb-gtopts')); // the quick toggles live in the Gantt options popover (ribbon button in groups mode, the same action from the app in tabs mode)
    else await app(() => window.__wsApp.setState({ gtOptsOpen: true }));
    await pg.click(T('wq-tg-days'));
    ok(await app(() => window.__wsApp.state.gantt.floatUnit) === 'd', m + ': a quick toggle works');
    await pg.click(T('wq-tg-days'));
    await pg.keyboard.press('Escape');
    await pg.getByTestId('gantt-opts-pop').waitFor({ state: 'hidden' });
    await pg.locator('[data-rowkey="A14"]').focus();
    await pg.keyboard.press('Control+Alt+f');
    const focused = await pg.waitForFunction(() => document.documentElement.classList.contains('ws-focus'), null, { timeout: 3000 }).then(() => true, () => false);
    ok(focused && await pg.getByTestId('hdr-focus').isVisible() &&
      await pg.locator('.gt-row').isHidden() && await pg.locator('.gtop').isVisible(),
    m + ': focus mode hides the title row; the tab row and Focus control stay (focus state ' + focused + ')');
    await pg.keyboard.press('Escape');
    await pg.waitForFunction(() => !document.documentElement.classList.contains('ws-focus'));
    ok(await pg.locator('.gtop').isVisible() && await mode() === m, m + ': Esc restores the header and keeps the mode');
    await pg.keyboard.press('Control+k');
    await pg.waitForSelector(T('wq-palette-input'));
    await pg.fill(T('wq-palette-input'), 'F53');
    ok(await pg.waitForSelector(T('wq-pal-row-open:F53'), { timeout: 2000 }).then(() => true, () => false), m + ': the palette opens and lists the features');
    await pg.keyboard.press('Escape');
  }
  await pg.evaluate(async () => (await import('/src/workspace/logic/panels.js')).getPanels().patch('header', { nav: 'tabs' }));
}
