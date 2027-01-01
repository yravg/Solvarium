// E-04 UI smoke: the PBS table tab of F75 in the workspace harness (dev server, UI_URL), on the engine's synthetic Riverside demo programme (no client data).
// Rename and unique code, new node / child, reorder, indent / outdent, delete with its confirmation, expand to level, one undo step per edit, viewer read-only, tips.
// Usage: UI_URL=http://localhost:33517 node scripts/test-pbs-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33517';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const browser = await chromium.launch();
const errors = [];
async function start(role) {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await pg.goto(BASE + '/ws-harness.html?f=F75');
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await pg.click('[data-testid="f75-demo"]'); await pg.waitForSelector('[data-testid="f75-row-depot"]');
  if (role) await pg.evaluate((r) => window.__wsApp.setState({ role: r }), role); // after the demo is loaded: a viewer cannot write
  await pg.click('[data-testid="f75-tab-pbs"]'); await pg.waitForSelector('[data-testid="pbs-table"]');
  return pg;
}
const order = (pg) => pg.evaluate(() => [...document.querySelectorAll('[data-testid="pbs-table"] tbody tr')].map(r => r.getAttribute('data-testid').slice(8)));
const rowText = (pg, id) => pg.evaluate((i) => { const r = document.querySelector('[data-testid="pbs-row-' + i + '"]'); return (r.innerText + ' ' + [...r.querySelectorAll('input')].map(x => x.value).join(' ')).replace(/\s+/g, ' ').trim(); }, id); // the selected node shows its code and name as inputs
const edits = (pg) => pg.evaluate(() => window.__wsApp.state.editRev);
const stored = (pg) => pg.evaluate(() => JSON.stringify(window.__wsApi.ext('F75').prog.pbs.map(n => [n.id, n.parent, n.code || null])));

try {
  console.log('PBS table');
  const pg = await start();
  eq(await order(pg), ['root', 'civ', 'road', 'util', 'bld', 'depot', 'pub', 'land'], 'nodes and projects, depth first');
  ok(/Riverside quarter/.test(await rowText(pg, 'root')) && /3 of 4 read, 1 failed/.test(await rowText(pg, 'root')), 'the root rolls up its four projects, one failed: ' + await rowText(pg, 'root'));
  ok(/Failed to read/.test(await rowText(pg, 'util')) && await pg.locator('[data-testid="pbs-retry-util"]').count() === 1, 'a failed project says so and offers Retry');
  ok(/Not read|Read/.test(await rowText(pg, 'depot')), 'a read project says Read');
  ok(await pg.isDisabled('[data-testid="pbs-child"]') && await pg.isDisabled('[data-testid="pbs-delete"]'), 'node tools wait for a selected node');

  // select, edit the code live: a duplicate is refused in text, Apply stays off
  await pg.click('[data-testid="pbs-row-civ"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="pbs-f-code"]')?.value === 'civ');
  eq(await pg.inputValue('[data-testid="pbs-f-code"]'), 'civ', 'the pane shows the node code (the id when no code is set)');
  await pg.fill('[data-testid="pbs-f-code"]', 'bld');
  ok(/already used by Buildings/.test(await pg.innerText('[data-testid="pbs-code-err"]')) && /unique/.test(await pg.innerText('[data-testid="pbs-code-err"]')), 'a duplicate code is said in text: ' + (await pg.innerText('[data-testid="pbs-code-err"]')));
  ok(await pg.isDisabled('[data-testid="pbs-apply"]'), 'Apply is off while the code is not unique');
  await pg.fill('[data-testid="pbs-f-code"]', 'CIV-1'); await pg.fill('[data-testid="pbs-f-name"]', 'Civil package'); await pg.fill('[data-testid="pbs-f-manager"]', 'Ana Silva'); await pg.fill('[data-testid="pbs-f-priority"]', '2');
  ok(!(await pg.isDisabled('[data-testid="pbs-apply"]')), 'a free code enables Apply');
  const e0 = await edits(pg);
  await pg.click('[data-testid="pbs-apply"]');
  ok(/CIV-1/.test(await rowText(pg, 'civ')) && /Civil package/.test(await rowText(pg, 'civ')) && /Ana Silva/.test(await rowText(pg, 'civ')), 'Apply writes code, name and manager into the row');
  eq(await edits(pg), e0 + 1, 'in one undo step');
  await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
  ok(/civ/.test(await rowText(pg, 'civ')) && !/CIV-1/.test(await rowText(pg, 'civ')), 'Undo puts the old code back');

  // board E-04: programme tag, drag handle, file icon, level highlight, footer bar; the selected row edits in place
  ok(/programme/.test(await rowText(pg, 'root')) && !/programme/.test(await rowText(pg, 'civ')), 'the top node carries the programme tag');
  ok(await pg.locator('[data-testid="pbs-row-root"] .pbs-grip').innerText() !== '' && await pg.locator('[data-testid="pbs-row-depot"] svg').count() === 1, 'node rows have a drag handle, project rows a file icon');
  ok(await pg.getAttribute('[data-testid="pbs-level-3"]', 'aria-pressed') === 'true', 'with everything open the deepest level is highlighted');
  await pg.click('[data-testid="pbs-row-civ"]');
  await pg.fill('[data-testid="pbs-in-code"]', 'bld');
  eq(await pg.inputValue('[data-testid="pbs-f-code"]'), 'bld', 'the code typed in the row is the pane draft');
  eq(await pg.getAttribute('[data-testid="pbs-in-code"]', 'aria-invalid'), 'true', 'a duplicate code marks the row input');
  const bc = (sel) => pg.evaluate((q) => { const c = getComputedStyle(document.querySelector(q)); return c.borderTopColor; }, sel);
  ok((await bc('[data-testid="pbs-in-code"]')) === (await bc('[data-testid="pbs-f-code"]')) && (await bc('[data-testid="pbs-f-code"]')) !== 'rgb(216, 205, 184)', 'a bad code has a red border on the row input and the pane input: ' + await bc('[data-testid="pbs-f-code"]'));
  ok(/Apply is off until the code is unique/.test(await pg.innerText('[data-testid="pbs-apply-off"]')), 'the Apply-off reason is visible text');
  await pg.fill('[data-testid="pbs-in-code"]', 'civ'); await pg.fill('[data-testid="pbs-in-name"]', 'Civil X');
  ok(await pg.locator('[data-testid="pbs-apply-off"]').count() === 0, 'a free code removes it');
  await pg.click('[data-testid="pbs-cancel"]');
  ok(!/Civil X/.test(await rowText(pg, 'civ')), 'Cancel puts the stored values back in the row');
  ok(/nodes/.test(await pg.innerText('[data-testid="pbs-status"] span:first-child')) && /undo step/.test(await pg.innerText('[data-testid="pbs-status"] span:last-child')), 'the footer bar has counts and the undo note');

  // new child, indent, outdent, up, down
  await pg.click('[data-testid="pbs-row-bld"]');
  await pg.click('[data-testid="pbs-child"]');
  ok((await order(pg)).includes('n5') && /bld-1/.test(await pg.inputValue('[data-testid="pbs-f-code"]')), 'New child adds a node under the selection with a suggested code: ' + await pg.inputValue('[data-testid="pbs-f-code"]'));
  await pg.click('[data-testid="pbs-row-pub"]'); await pg.click('[data-testid="pbs-up"]');
  eq((await order(pg)).filter(x => ['civ', 'bld', 'pub'].includes(x)), ['civ', 'pub', 'bld'], 'Up moves Public realm before Buildings');
  await pg.click('[data-testid="pbs-down"]');
  eq((await order(pg)).filter(x => ['civ', 'bld', 'pub'].includes(x)), ['civ', 'bld', 'pub'], 'Down moves it back');
  await pg.click('[data-testid="pbs-indent"]');
  ok(JSON.parse(await stored(pg)).find(r => r[0] === 'pub')[1] === 'bld', 'Indent makes Public realm a child of Buildings');
  await pg.click('[data-testid="pbs-outdent"]');
  ok(JSON.parse(await stored(pg)).find(r => r[0] === 'pub')[1] === 'root', 'Outdent returns it to the root');
  await pg.click('[data-testid="pbs-row-root"]'); await pg.click('[data-testid="pbs-up"]');
  ok(/first/i.test(await pg.innerText('[data-testid="pbs-msg"]')), 'a move that cannot happen says why');

  // alt+ins shortcut
  await pg.click('[data-testid="pbs-row-civ"]'); const n0 = (await order(pg)).length;
  await pg.keyboard.press('Alt+Insert'); await pg.waitForTimeout(300);
  eq((await order(pg)).length, n0 + 1, 'Alt+Ins adds a node');

  // delete with confirmation: the projects move up, not deleted
  await pg.click('[data-testid="pbs-row-civ"]'); await pg.click('[data-testid="pbs-delete"]');
  const conf = await pg.innerText('[data-testid="pbs-confirm"]');
  const dbg = (sel) => pg.evaluate((q) => getComputedStyle(document.querySelector(q)).backgroundColor, sel);
  ok((await dbg('[data-testid="pbs-delete"]')) !== 'rgb(155, 59, 29)' && (await dbg('[data-testid="pbs-confirm-yes"]')) !== 'rgb(155, 59, 29)', 'the Delete buttons are outlined (light fill, red text), not solid');
  ok(await pg.locator('[data-testid="pbs-confirm"] svg').count() >= 1, 'the delete confirm has a warning icon');
  ok(/holds 2 projects/.test(conf) && /move up to root/.test(conf) && /not deleted/.test(conf), 'the confirmation names what moves: ' + conf.replace(/\s+/g, ' '));
  await pg.click('[data-testid="pbs-confirm-cancel"]');
  ok(await pg.locator('[data-testid="pbs-row-civ"]').count() === 1, 'Cancel keeps the node');
  await pg.click('[data-testid="pbs-delete"]'); await pg.click('[data-testid="pbs-confirm-yes"]');
  ok(await pg.locator('[data-testid="pbs-row-civ"]').count() === 0 && await pg.locator('[data-testid="pbs-row-road"]').count() === 1 && await pg.locator('[data-testid="pbs-row-util"]').count() === 1, 'the node is gone, its two projects stay');
  eq(JSON.parse(await pg.evaluate(() => JSON.stringify(window.__wsApi.ext('F75').prog.members.map(m => [m.id, m.node])))).filter(m => ['road', 'util'].includes(m[0])), [['road', 'root'], ['util', 'root']], 'and now sit under the parent');

  // expand to level
  await pg.click('[data-testid="pbs-level-1"]');
  eq(await order(pg), ['root'], 'level 1 shows the top node only');
  await pg.click('[data-testid="pbs-level-2"]');
  ok((await order(pg)).includes('bld') && !(await order(pg)).includes('depot'), 'level 2 shows the next level, not the projects below it');
  await pg.click('[data-testid="pbs-toggle-bld"]');
  ok((await order(pg)).includes('depot'), 'a toggle opens one node');
  await pg.click('[data-testid="f75-tab-gantt"]'); await pg.click('[data-testid="f75-tab-pbs"]');
  ok(await pg.locator('[data-testid="pbs-table"]').count() === 1, 'the tab comes back after the other tabs');

  // every control has a tip
  const controls = '[data-testid="pbs-table-tab"] :is(button, input, select)[data-testid]';
  await pg.waitForFunction(selector => {
    const nodes = [...document.querySelectorAll(selector)];
    return nodes.length > 0 && nodes.every(e => e.getAttribute('data-tip') && e.getAttribute('title'));
  }, controls, { timeout: 5000 }).catch(() => {});
  const bad = await pg.evaluate(selector => [...document.querySelectorAll(selector)].filter(e => !(e.getAttribute('data-tip') && e.getAttribute('title'))).map(e => e.getAttribute('data-testid')), controls);
  eq(bad, [], 'every button and field of the tab has a hover tip');
  await pg.context().close();

  // empty programme: the empty card adds the first node
  console.log('PBS table, no nodes yet');
  const pe = await browser.newContext({ viewport: { width: 1560, height: 1000 } }); await pe.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const p2 = await pe.newPage(); p2.on('pageerror', e => errors.push(e.message));
  await p2.goto(BASE + '/ws-harness.html?f=F75'); await p2.waitForSelector('[data-ws-harness] .c11');
  await p2.click('[data-testid="f75-new"]'); await p2.click('[data-testid="f75-tab-pbs"]');
  ok(/no pbs yet/i.test(await p2.innerText('[data-testid="pbs-empty"]')), 'a programme with no node shows the empty card');
  await p2.click('[data-testid="pbs-add-first"]');
  eq(await order(p2), ['n1'], 'Add first node creates the first node');
  await pe.close();

  // viewer: the table is there, no edit control works
  console.log('PBS table, viewer');
  const pv = await start('viewer');
  ok(await pv.locator('[data-testid="pbs-viewer"]').count() === 1, 'a viewer sees the read-only note');
  ok(await pv.isDisabled('[data-testid="pbs-new"]') && await pv.isDisabled('[data-testid="pbs-delete"]'), 'every edit tool is disabled');
  ok(/viewer role/.test(await pv.innerText('[data-testid="pbs-reason"]')) && await pv.locator('[data-testid="pbs-assign"] svg').count() === 1 && /F74/.test(await pv.innerText('[data-testid="pbs-role-note"]')), 'Assign shows a lock, the reason and where the role comes from');
  await pv.click('[data-testid="pbs-row-civ"]');
  ok(await pv.isDisabled('[data-testid="pbs-f-code"]') && await pv.isDisabled('[data-testid="pbs-apply"]'), 'the pane is read-only');
  await pv.context().close();
} finally {
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
  await browser.close();
}
console.log(`\ntest-pbs-ui: ${fails} failed`);
process.exit(fails ? 1 : 0);
