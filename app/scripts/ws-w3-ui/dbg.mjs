export default async function dbg(h) {
  const { pg, T, app } = h;
  await h.toGantt();
  await pg.click(T('gt-row-A12'));
  await pg.click(T('gt-row-A15'), { button: 'right' });
  await pg.waitForTimeout(400);
  console.log('menu', await pg.locator(T('wq-cm')).count(), JSON.stringify(await app(() => window.__wsApp.state.selection)));
  console.log(await pg.evaluate(() => document.activeElement && document.activeElement.tagName + ' ' + (document.activeElement.getAttribute('data-testid') || '')));
}
