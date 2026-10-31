// e2e flow "gantt-compare" (SPG-09): a stored revision as the compared schedule. Its bar draws under the current bar, and
// "only in the comparison" lists the activities the open version lacks. Usage: UI_URL=http://localhost:33171 node scripts/test-e2e-gantt-compare.mjs
import { runFlow, openDemoProject, tab } from './e2e-lib.mjs';

await runFlow('gantt-compare', async (pg, ok) => {
  pg.setDefaultTimeout(8000);
  await openDemoProject(pg);
  const versions = () => pg.locator('[data-testid="version-picker"] option').count();
  const save = async () => {
    const n = await versions();
    await pg.click('[data-testid="version-picker"] button:text-is("Save version")');
    await pg.waitForFunction(c => document.querySelectorAll('[data-testid="version-picker"] option').length === c, n + 1);
  };
  await save(); // Update 1 keeps the demo as it is; the open version moves on
  // the open version gets a longer activity and one extra activity, then is saved too
  await tab(pg, 'Data');
  const aid = 'J2';
  const dur = pg.locator('[data-testid="dur-' + aid + '"]');
  await dur.fill(String(+(await dur.inputValue()) + 5));
  await dur.blur();
  const rows0 = await pg.locator('[data-testid^="dur-"]').count();
  await pg.click('button:has-text("Add activity")');
  await pg.waitForFunction(n => document.querySelectorAll('[data-testid^="dur-"]').length > n, rows0);
  await pg.locator('[data-testid="data-apply"]').evaluate(e => e.click()); // the docked Data layout can park the button off-screen
  await save();
  // reopen the untouched Update 1: the edited saved versions are the stored revisions to compare with
  const older = pg.locator('[data-testid="version-picker"] select');
  const label = (await older.locator('option').allInnerTexts()).find(t => t.startsWith('Update 1 '));
  await older.selectOption({ label });
  await tab(pg, 'Gantt');
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  await pg.click('[data-testid="hdr-group-schedule"]'); await pg.waitForTimeout(400); // the ribbon measures its rows after the group change
  if (!(await pg.isVisible('[data-testid="rb-gtopts"]'))) await pg.click('[data-testid="rb-overflow"]'); // the Display toolbar may sit behind More
  await pg.click('[data-testid="rb-gtopts"]');
  await pg.click('[data-testid="gantt-settings-open"]');
  await pg.click('[data-testid="gantt-tab-show"]');
  const opts = await pg.locator('[data-testid="gantt-sel-compareKey"] option').allInnerTexts();
  ok(opts.length >= 2, 'the compare picker lists the baseline and a stored revision (' + opts.join(' | ') + ')');
  await pg.selectOption('[data-testid="gantt-sel-compareKey"]', { index: opts.length - 1 });
  // the chart half of a Gantt row (the table half carries the same data-aid)
  await pg.evaluate(() => { window.chartRow = (id) => [...document.querySelectorAll('[data-aid="' + id + '"]')].pop(); });
  const barBox = async () => pg.evaluate((id) => {
    const row = chartRow(id);
    if (!row) return null;
    const kids = [...row.children].filter(d => d.style && d.style.position === 'absolute');
    const ghost = kids.find(d => /194, 182, 149/.test(d.style.background) && d.style.height === '3px');
    const bar = kids.find(d => d.getAttribute('data-bar') === id);
    if (!ghost || !bar) return null;
    const g = ghost.getBoundingClientRect(), b = bar.getBoundingClientRect();
    return { gz: +getComputedStyle(ghost).zIndex, bz: +getComputedStyle(bar).zIndex, gl: g.left, gr: g.right, br: b.right, gb: g.bottom, bb: b.bottom };
  }, aid);
  await pg.waitForFunction(id => { const r = chartRow(id); return r && [...r.children].some(d => /194, 182, 149/.test(d.style.background) && d.style.height === '3px'); }, aid);
  const b = await barBox();
  ok(b && b.gz < b.bz, 'the compared bar draws under the current bar (z ' + (b && b.gz) + ' < ' + (b && b.bz) + ')');
  ok(b && b.gr > b.br, 'the stored revision has the longer activity: its bar ends after the current one (' + (b && Math.round(b.gr - b.br)) + ' px)');

  // only in the comparison
  const only = () => pg.locator('[data-testid="gantt-scroll"] [data-gt-table]:has-text("only in")').count();
  const n0 = await only();
  await pg.click('[data-testid="gantt-set-showOnlyInCompared"]');
  await pg.waitForFunction(() => /only in/i.test(document.querySelector('[data-testid="gantt-scroll"]').innerText));
  ok(n0 === 0 && await only() === 1, 'the option lists the one activity that exists only in the comparison');
  await pg.click('[data-testid="gantt-set-showOnlyInCompared"]');
  await pg.waitForFunction(() => !/only in/i.test(document.querySelector('[data-testid="gantt-scroll"]').innerText));
  ok(await only() === 0, 'switching it off removes that row');
});
