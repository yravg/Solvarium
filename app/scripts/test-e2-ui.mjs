// UI smoke for help wave E2 on the shipped 1km_road_5 demo: Links window (second link of a pair, Add / Properties / Delete, auto close, extra columns),
// the Search / replace bar with Backward + From cursor, the Activity Network Shift-drag between phases, and every Resource Gantt menu.
// Usage: node scripts/test-e2-ui.mjs   (UI_URL=http://127.0.0.1:33202)
import { chromium } from 'playwright';
import fs from 'node:fs';
import { openTab } from './nav-lib.mjs';
import { groupOf } from '../src/workspace/logic/headerNav.js';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33202';
const demo = 'public/uploads/spider-demo/1km_road_5.json';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
if (!fs.existsSync(demo)) { console.log('SKIP: ' + demo + ' missing'); process.exit(0); }
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 2200, height: 1100 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage(); pg.setDefaultTimeout(10000);
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.goto(BASE);
await pg.waitForSelector('.gtop');
await openTab(pg, 'Projects');
await pg.setInputFiles('[data-testid="project-import-input"]', { name: '1km_road_5.json', mimeType: 'application/json', buffer: fs.readFileSync(demo) });
await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
await pg.waitForTimeout(600);
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await pg.waitForSelector(GATE, { timeout: 3000 }).catch(() => {}); if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(500); } };
const gotoTab = async (id) => { await pg.click('[data-testid="hdr-group-' + groupOf(id) + '"]'); await signIn(); await pg.click('[data-testid="hdr-item-' + id + '"]').catch(() => {}); };

console.log('links window');
const pairInfo = await pg.evaluate(() => { const a = window.__wsApp.project.activities.find(x => (x.preds || []).length); const p = a.preds[0]; return { pred: p.id, succ: a.id, type: p.type || 'FS' }; });
await pg.evaluate(() => window.__wsApp.wsOpen('F15', {}));
await pg.waitForSelector('[data-testid="f15"]');
const n0 = await pg.locator('[data-testid^="f15-row-"]').count();
await pg.selectOption('[data-testid="f15-new-pred"]', pairInfo.pred);
await pg.selectOption('[data-testid="f15-new-succ"]', pairInfo.succ);
await pg.click('[data-testid="f15-new-add"]');
await pg.waitForSelector('[data-testid="f15-pair"]');
ok(true, 'Add on an already linked pair opens the Links window');
ok(await pg.locator('[data-testid^="f15-pair-row-"]').count() === 1, 'it lists the one existing link');
await pg.click('[data-testid="f15-pair-add"]');
await pg.waitForFunction((n) => document.querySelectorAll('[data-testid^="f15-row-"]').length === n + 1, n0);
ok(await pg.locator('[data-testid^="f15-pair-row-"]').count() === 2, 'Add made the 2nd link and the window lists both');
await pg.locator('[data-testid^="f15-pair-row-"]').last().click();
await pg.click('[data-testid="f15-pair-props"]');
ok(await pg.locator('[data-testid="f15-notes"]').count() === 1, 'Properties selects the link and shows its properties with Notes');
await pg.fill('[data-testid="f15-notes"]', 'agreed');
await pg.click('[data-testid="f15-apply"]');
await pg.click('[data-testid="f15-cols-open"]');
for (const c of ['Notes', 'Index', 'Primary', 'Identifier']) await pg.locator('[data-testid="f15-cols-menu"] label:has-text("' + c + '")').first().locator('input').check();
await pg.waitForTimeout(200);
ok(await pg.locator('[data-testid^="f15-row-"]:has-text("agreed")').count() === 1, 'the Notes column shows the note');
await pg.locator('[data-testid="f15-pair"] [data-testid^="f15-pair-row-"]').last().click();
await pg.check('[data-testid="f15-pair-auto"]');
await pg.click('[data-testid="f15-pair-del"]');
await pg.waitForFunction((n) => document.querySelectorAll('[data-testid^="f15-row-"]').length === n, n0);
ok(await pg.locator('[data-testid="f15-pair"]').count() === 0, 'Delete removed the link and Automatically close window closed the window');

console.log('Resource Gantt menus');
await pg.evaluate(() => window.__wsApp.wsOpen('F14', {}));
await pg.waitForSelector('[data-testid="f14-root"]');
await pg.waitForTimeout(500);
await pg.click('[data-testid="f14-group-department"]');
await pg.click('[data-testid="f14e-newdept"]');
await pg.fill('[data-testid="f14e-dname"]', 'Smoke dept');
await pg.click('[data-testid="f14e-go"]');
await pg.waitForSelector('[data-testid^="f14-row-d:"]');
const rowsNow = () => pg.locator('[data-testid^="f14-row-"]').evaluateAll(els => els.map(e => e.getAttribute('data-testid').slice(8)));
const menuKeys = async (rowId) => {
  await pg.evaluate(() => window.__wsApp.wsOpen('F14', {}));
  await pg.waitForSelector('[data-testid="f14-row-' + rowId + '"]');
  await pg.locator('[data-testid="f14-row-' + rowId + '"]').first().click({ button: 'right' });
  await pg.waitForSelector('[data-testid^="wq-cm-"]');
  return pg.locator('[data-testid^="wq-cm-"]').evaluateAll(els => els.map(e => e.getAttribute('data-testid').slice(6)));
};
const pickMenu = async (rowId, key) => {
  await menuKeys(rowId);
  await pg.click('[data-testid="wq-cm-' + key + '"]');
  await pg.waitForTimeout(150);
};
const dismiss = async () => { await pg.waitForTimeout(80); const c = pg.locator('[data-testid="f14e-box"] button:has-text("Cancel")'); if (await c.count()) await c.first().click().catch(() => {}); };
const ids0 = await rowsNow();
const resId = ids0.find(i => !i.startsWith('d:') && !i.startsWith('c:'));
const deptId = ids0.find(i => i.startsWith('d:'));
const resKeys = await menuKeys(resId); await pg.mouse.click(5, 5);
ok(['props', 'report', 'copycolor', 'pastecolor', 'only', 'hide', 'over', 'cut', 'copy', 'enclose', 'replace', 'delres'].every(k => resKeys.includes(k)), 'resource row menu has every wave B item: ' + resKeys.join(','));
const deptKeys = await menuKeys(deptId); await pg.mouse.click(5, 5);
ok(['props', 'new_same', 'new_sub', 'paste', 'top', 'deldept'].every(k => deptKeys.includes(k)), 'department row menu has every wave B item: ' + deptKeys.join(','));
for (const k of resKeys) {
  if (k === 'cut' || k === 'copy') continue;
  const before = errors.length;
  await pickMenu(resId, k);
  ok(errors.length === before, 'resource menu ' + k + ' runs without a page error');
  await dismiss();
  await pg.click('[data-testid="f14e-unhide"]').catch(() => {});
}
for (const k of deptKeys) {
  if (k === 'deldept' || k === 'paste') continue;
  const before = errors.length;
  await pickMenu(deptId, k);
  ok(errors.length === before, 'department menu ' + k + ' runs without a page error');
  await dismiss();
  await pg.click('[data-testid="f14e-unhide"]').catch(() => {});
}
// cut a resource then paste it into the department
await pickMenu(resId, 'cut');
await pickMenu(deptId, 'paste');
await pg.waitForTimeout(200);
const inDept = await pg.evaluate((r) => JSON.stringify(window.__wsApp.project).includes(r), resId);
ok(inDept, 'Cut then Paste into a department keeps the resource');
await pickMenu(deptId, 'deldept');
await pg.waitForTimeout(200);
ok(!(await rowsNow()).includes(deptId), 'Delete department removes the department row');

console.log('Activity Network Show WBS');
const mv = await pg.evaluate(() => { const acts = window.__wsApp.project.activities; const a = acts.find(x => x.wbs); const b = acts.find(x => x.wbs && x.wbs !== a.wbs && x.dur > 0); return a && b ? { from: a.id, to: b.id, was: a.wbs, target: b.wbs } : null; });
ok(!!mv, 'the demo has two phases');
await pg.evaluate(() => window.__wsApp.wsOpen('F55', { view: 'network' }));
await pg.waitForSelector('[data-testid="f55-show-wbs"]');
await pg.click('[data-testid="f55-show-wbs"]');
await pg.waitForSelector('[data-testid^="dg-box-wbs:"]');
ok(await pg.locator('[data-testid^="dg-box-wbs:"]').count() >= 2, 'Show WBS draws a frame per phase');
const bb = async (id) => (await pg.locator('[data-testid="dg-box-' + id + '"] rect').first().boundingBox());
const f = await bb(mv.from), tg = await bb(mv.to);
await pg.keyboard.down('Shift');
await pg.mouse.move(f.x + f.width / 2, f.y + f.height / 2); await pg.mouse.down();
await pg.mouse.move(tg.x + tg.width / 2, tg.y + tg.height / 2, { steps: 8 });
await pg.mouse.up(); await pg.keyboard.up('Shift');
await pg.waitForTimeout(300);
const nowWbs = await pg.evaluate((id) => window.__wsApp.project.activities.find(x => x.id === id).wbs, mv.from);
ok(nowWbs === mv.target, 'Shift-drag onto an activity of another phase moves the activity: ' + mv.was + ' -> ' + nowWbs);

console.log('Preceding and succeeding diagram menus');
await pg.evaluate((id) => window.__wsApp.wsOpen('F55', { view: 'neighbours', id }), mv.to);
await pg.waitForSelector('[data-testid="dg-svg"]');
const nAct = await pg.evaluate(() => window.__wsApp.project.activities.length);
const sv = await pg.locator('[data-testid="dg-svg"]').boundingBox();
await pg.mouse.click(sv.x + 4, sv.y + sv.height - 4, { button: 'right' });
await pg.click('[data-testid="wq-cm-pred"]');
await pg.waitForTimeout(300);
ok(await pg.evaluate(() => window.__wsApp.project.activities.length) === nAct + 1, 'Create preceding activity adds an activity');
await pg.mouse.click(sv.x + 4, sv.y + sv.height - 4, { button: 'right' });
await pg.click('[data-testid="wq-cm-succ"]');
await pg.waitForTimeout(300);
ok(await pg.evaluate(() => window.__wsApp.project.activities.length) === nAct + 2, 'Create succeeding activity adds an activity');
await pg.locator('[data-testid="dg-box-' + mv.to + '"]').click({ button: 'right' });
ok(await pg.locator('[data-testid="wq-cm-props"]').count() === 1 && await pg.locator('[data-testid="wq-cm-del"]').count() === 1, 'the activity menu has Properties and Delete');
await pg.click('[data-testid="wq-cm-props"]');
await pg.waitForSelector('[data-testid="f01-root"], [data-testid^="f01"]');
ok(true, 'Properties opens the activity window');

await pg.evaluate((id) => window.__wsApp.wsOpen('F55', { view: 'neighbours', id }), mv.to);
await pg.waitForSelector('[data-testid="dg-svg"]');
await pg.locator('[data-testid="dg-box-' + mv.to + '"]').click({ button: 'right' });
await pg.click('[data-testid="wq-cm-color"]');
await pg.waitForSelector('[data-testid="f55-look"]');
await pg.fill('[data-testid="f55-look-color"]', '#ff0000');
await pg.selectOption('[data-testid="f55-look-form"]', 'pill');
await pg.waitForTimeout(300);
const lk = await pg.locator('[data-testid="dg-box-' + mv.to + '"] rect').first().evaluate(r => ({ fill: r.getAttribute('fill'), rx: r.getAttribute('rx') }));
ok(lk.fill === '#ff0000' && lk.rx === '14', 'Color and Form change the box: ' + JSON.stringify(lk));
await pg.click('[data-testid="f55-grid"]');
ok(await pg.locator('[data-testid="dg-grid"]').count() === 1, 'the grid toggle draws the grid');
await pg.click('[data-testid="f55-general"]'); await pg.click('[data-testid="f55-unselect"]');
ok(await pg.locator('[data-testid="dg-svg"]').count() === 1, 'General structure and Undo selection run');
await pg.evaluate((id) => window.__wsApp.wsOpen('F01', { id, page: 'links' }), mv.to);
await pg.waitForSelector('[data-testid="f01-link-diagram"]', { timeout: 8000 }).catch(() => {});
if (await pg.locator('[data-testid="f01-link-diagram"]').count()) {
  await pg.click('[data-testid="f01-link-diagram"]');
  await pg.waitForSelector('[data-testid="f55-nb"]');
  ok(true, 'the Links page Diagram button opens the preceding and succeeding diagram');
} else ok(false, 'the Links page has a Diagram button');

console.log('Formulas window');
await pg.evaluate(() => window.__wsApp.wsSetExt('F49', { fields: [{ code: 'Cost2', name: 'Cost2', type: 'number', options: [] }], values: {}, renames: {} }, 'user field'));
await pg.evaluate(() => window.__wsApp.wsOpen('F108', {}));
await pg.waitForSelector('[data-testid="f108-root"]');
await pg.click('[data-testid="f108-new"]');
await pg.fill('[data-testid="f108-d-name"]', 'Ten times'); await pg.fill('[data-testid="f108-d-group"]', 'Cost');
await pg.fill('[data-testid="f108-d-formula"]', 'Cost2 = Duration * 10');
await pg.check('[data-testid="f108-d-sched"]');
await pg.click('[data-testid="f108-save"]');
await pg.waitForSelector('[data-testid="f108-row-1"]');
ok(await pg.locator('[data-testid="f108-g-Cost"]').count() === 1, 'a new group appears in the group list when a formula uses it');
await pg.click('[data-testid="f108-row-1"]');
await pg.click('[data-testid="f108-exec"]');
await pg.waitForSelector('[data-testid="f108-msg"]');
const cost = await pg.evaluate(() => { const a = window.__wsApp.project.activities.find(x => x.dur > 0); return { v: (window.__wsApp.project.ext.F49.values[a.id] || {}).Cost2, d: a.dur }; });
ok(cost.v === String(cost.d * 10) || cost.v === cost.d * 10, 'Execute writes Duration * 10 into the user field: ' + cost.d + ' -> ' + cost.v);
await pg.fill('[data-testid="f108-gname"]', 'Moved'); await pg.click('[data-testid="f108-put"]');
ok(await pg.locator('[data-testid="f108-g-Moved"]').count() === 1 && await pg.locator('[data-testid="f108-g-Cost"]').count() === 0, 'Put into group moves the formula and the empty group is deleted');
const before = await pg.evaluate(() => { const a = window.__wsApp.project.activities[0]; const p = { ...window.__wsApp.project, activities: window.__wsApp.project.activities.map((x, i) => (i === 0 ? { ...x, dur: x.dur + 3 } : x)) }; window.__wsApp.wsCommit(p, 'test edit'); return { d: window.__wsApp.project.activities[0].dur, v: (window.__wsApp.project.ext.F49.values[a.id] || {}).Cost2 }; });
ok(Number(before.v) === before.d * 10, 'a flagged formula runs after scheduling: duration ' + before.d + ' -> Cost2 ' + before.v);

await pg.click('[data-testid="f108-new"]');
await pg.fill('[data-testid="f108-d-formula"]', 'Cost2 = ');
await pg.selectOption('[data-testid="f108-ins-field"]', 'Duration');
await pg.selectOption('[data-testid="f108-ins-fn"]', { index: 1 });
const insText = await pg.inputValue('[data-testid="f108-d-formula"]');
ok(/^Cost2 = Duration\S/.test(insText) && insText.length > 'Cost2 = Duration'.length, 'Insert field and Insert function put text into the formula: ' + insText);
await pg.click('[data-testid="f108-cancel"]');

console.log('Formulas after performance input and cost calculation');
const hk = await pg.evaluate(() => {
  const app = window.__wsApp, P = app.project;
  const mk = (code, flag, val) => ({ id: 20 + code.length, code, name: code, group: '', formula: 'Cost2 = Duration * ' + val, notes: '', afterSched: false, afterCost: false, afterPerf: false, all: false, url: '', textColor: '', bgColor: '', [flag]: true });
  const a = app.project.activities.find(x => x.dur > 0);
  const set = (rows) => app.wsSetExt('F108', { rows }, 'test rows');
  set([mk('PERF', 'afterPerf', 7)]); app.runScriptHooks('perf');
  const v1 = (app.project.ext.F49.values[a.id] || {}).Cost2;
  set([mk('COST', 'afterCost', 5)]); app.runScriptHooks('cost');
  const v2 = (app.project.ext.F49.values[a.id] || {}).Cost2;
  return { d: a.dur, v1, v2 };
});
ok(Number(hk.v1) === hk.d * 7, 'the perf trigger runs a formula flagged after performance input: ' + hk.d + ' -> ' + hk.v1);
ok(Number(hk.v2) === hk.d * 5, 'the cost trigger runs a formula flagged after cost calculation: ' + hk.d + ' -> ' + hk.v2);

console.log('Gantt Messages and Managers columns');
const gx = await pg.evaluate(() => {
  const w = window.__wsApp, a = w.project.activities.find(x => x.wbs), ph = String(a.wbs).split(' / ')[0];
  w.wsSetExt('F74', { org: { name: 'T', users: [{ id: 'u1', name: 'Ann' }], grants: [], invites: [], mail: [], audit: [], security: {}, chat: { enabled: true, threads: [{ id: 'T1', scope: 'activity', activityId: a.id, node: a.wbs, messages: [{ user: 'u1', text: 'a' }, { user: 'u1', text: 'b' }] }] } } }, 'org');
  w.wsSetExt('F75', { prog: { members: [], managers: { [ph]: ['u1'] } } }, 'prog');
  w.setState({ tab: 'gantt' }); w.gtSet('msgCol', true); w.gtSet('mgrCol', true);
  return { id: a.id };
});
await pg.waitForSelector('[data-testid="gt-head-sp_msgs"]');
ok(await pg.locator('[data-testid="gt-head-sp_mgr"]').count() === 1, 'both column headers show');
const cellsM = await pg.$$eval('[data-testid="gt-cell-msgs"]', els => els.map(e => e.textContent)), cellsG = await pg.$$eval('[data-testid="gt-cell-mgr"]', els => els.map(e => e.textContent));
ok(cellsM.includes('2') && cellsG.includes('Ann'), 'a row shows 2 messages and the manager Ann');

console.log('Gantt assignment pop-up');
await pg.evaluate(() => { window.__wsApp.gtSet('asgRows', true); });
await pg.waitForSelector('[data-testid="gantt-asg-row"]');
const nAsg0 = await pg.locator('[data-testid="gantt-asg-row"]').count();
const row = pg.locator('[data-testid="gantt-asg-row"]').first(), rowRes = pg.locator('[data-testid="gantt-asg-row"][data-rowkey*="|r:"]:not([data-rowkey*="/"])').first();
await row.click({ button: 'right' });
ok(await pg.locator('[data-testid="wq-cm-asg-props"]').count() === 1 && await pg.locator('[data-testid="wq-cm-asg-del"]').count() === 0, 'a crew row pop-up has Properties and no Delete');
await pg.click('[data-testid="wq-cm-asg-props"]');
await pg.waitForSelector('[data-testid^="f104"]');
ok(true, 'Properties opens the assignment window');
await rowRes.dispatchEvent('contextmenu', { clientX: 400, clientY: 300 }); await pg.click('[data-testid="wq-cm-asg-del"]');
await pg.waitForTimeout(500);
const nAsg1 = await pg.locator('[data-testid="gantt-asg-row"]').count();
ok(nAsg1 < nAsg0, 'Delete assignment removes the assignment rows: ' + nAsg0 + ' -> ' + nAsg1);

console.log('OBS department menu');
await pg.evaluate(() => window.__wsApp.wsOpen('F55', { view: 'obs' }));
await pg.waitForSelector('[data-testid="f55-obs-edit"]');
await pg.click('[data-testid="f55-obs-edit"]');
await pg.waitForSelector('[data-testid="f55-obs-add"]');
const obsN = () => pg.evaluate(() => window.__wsApp.project.ext.F55.obs.nodes);
const ob0 = await obsN();
const obDep = ob0.find(n => n.parent);
await pg.locator('[data-testid="dg-box-' + obDep.id + '"]').click({ button: 'right' });
await pg.click('[data-testid="wq-cm-obs-same"]');
await pg.waitForTimeout(300);
const ob1 = await obsN();
ok(ob1.length === ob0.length + 1 && ob1[ob1.length - 1].parent === obDep.parent, 'New department same level adds a sibling');
await pg.locator('[data-testid="dg-box-' + obDep.id + '"]').click({ button: 'right' });
await pg.click('[data-testid="wq-cm-obs-sub"]');
await pg.waitForTimeout(300);
const ob2 = await obsN();
ok(ob2.length === ob1.length + 1 && ob2[ob2.length - 1].parent === obDep.id, 'New department one level lower adds a child');
await pg.locator('[data-testid="dg-box-' + obDep.id + '"]').click({ button: 'right' });
await pg.click('[data-testid="wq-cm-obs-del"]');
await pg.waitForTimeout(300);
const ob3 = await obsN();
ok(ob3.length === ob2.length - 1 && !ob3.some(n => n.id === obDep.id), 'Delete removes the department');

console.log('Change codes on paste');
await pg.evaluate(() => window.__wsApp.wsOpen('F26', { tab: 'clipboard' }));
await pg.waitForSelector('[data-testid="f26-sel"]');
const rp = await pg.evaluate(() => { const x = window.__wsApp.project.activities.find(q => q.dur > 0 && (q.preds || []).some(l => window.__wsApp.project.activities.find(z => z.id === l.id && z.dur > 0))); const pa = x.preds.map(l => window.__wsApp.project.activities.find(z => z.id === l.id)).find(z => z.dur > 0); return { a: pa.id, b: x.id, dur: pa.dur }; });
await pg.fill('[data-testid="f26-sel"]', rp.a + ', ' + rp.b); await pg.click('[data-testid="f26-copy"]');
await pg.locator('[data-testid="f26-recode"] summary').click();
await pg.fill('[data-testid="f26-rc-prefix"]', 'Q'); await pg.fill('[data-testid="f26-rc-durK"]', '2');
const dur4 = rp.dur;
await pg.click('[data-testid="f26-paste"]');
await pg.waitForTimeout(500);
const q4 = await pg.evaluate(([id1, id2]) => { const a = window.__wsApp.project.activities.find(x => x.id === 'Q' + id1); const b = window.__wsApp.project.activities.find(x => x.id === 'Q' + id2); return a && b ? { dur: a.dur, link: b.preds.map(l => l.id) } : null; }, [rp.a, rp.b]);
ok(!!q4 && q4.dur === dur4 * 2 && q4.link.includes('Q' + rp.a) && q4.dur > 0, 'paste with prefix Q and duration x2: ' + JSON.stringify(q4) + ' (dur ' + dur4 + ')');
await pg.evaluate(() => window.__wsApp.undo());

console.log('Find bar Direction and Start');
await pg.evaluate(() => window.__wsApp.setState({ tab: 'gantt' }));
await pg.waitForTimeout(300);
await pg.keyboard.press('Control+f');
await pg.waitForSelector('[data-testid="wq-find-input"]', { timeout: 5000 });
const fq = await pg.evaluate(() => { const acts = window.__wsApp.project.activities; const c = {}; for (const a of acts) { const t = (a.name + ' ' + a.id).toLowerCase(), seen = new Set(); for (let i = 0; i + 3 <= t.length; i++) seen.add(t.slice(i, i + 3)); for (const g of seen) c[g] = (c[g] || 0) + 1; } const w = Object.entries(c).filter(([g, k]) => k >= 3 && k < acts.length && !g.includes(' ')).sort((x, y) => y[1] - x[1])[0]; return w ? { w: w[0], n: w[1] } : null; });
ok(!!fq, 'the demo has a 3-letter text in three or more activities');
await pg.fill('[data-testid="wq-find-input"]', fq.w);
await pg.waitForTimeout(300);
const cnt = async () => (await pg.textContent('[data-testid="wq-find-count"]')).replace(/\s+/g, ' ').trim();
ok(/^1\D+\d+/.test(await cnt()), 'Forward from the top starts at the first match: ' + await cnt());
await pg.selectOption('[data-testid="wq-find-dir"]', 'back');
await pg.waitForTimeout(300);
const cb = await cnt();
const cm = /^(\d+)\D+(\d+)/.exec(cb);
ok(!!cm && cm[1] === cm[2], 'Backward from the bottom starts at the last match: ' + cb);
await pg.selectOption('[data-testid="wq-find-from"]', 'cursor');
await pg.waitForTimeout(300);
ok((await pg.locator('[data-testid="wq-find-count"]').count()) === 1, 'From cursor runs without error: ' + await cnt());
await pg.press('[data-testid="wq-find-input"]', 'Escape');

console.log(errors.length ? 'page errors: ' + errors.slice(0, 5).join(' | ') : 'no page errors');
ok(errors.length === 0, 'no page errors');
await browser.close();
process.exit(fails ? 1 : 0);
