// PLG-031 / PLG-033: the engine rules inside the app, pure logic on a stand-in app (no DOM). The installed records -> the rule list, the Level
// menu items, Compare rules (finish, peak, plan hash; a rule that returns LST's order gives LST's hash), a priority rule levelled and recorded on
// the version, the fallback to LST, check.pack rows in the Validation group, field.calc columns in the activity catalog, calendar / duration
// proposals through the window's runPoint, and the calc stamp (x:key/id@version#hash) on the KPI / Gantt print text, CSV, XER and report HTML,
// with "not installed" and one toast when a version names a rule this computer does not have. Rules run in a worker_threads stand-in.
//   node scripts/test-plg-engine-app.mjs
import * as E from '../src/engine/engine.js';
import { nodeRuleWorker } from './lib-rule-worker.mjs';
import { rulePackage, ALL_POINT_RULES } from './lib-plg-rules.mjs';
import { rulesOf, compareRules, usePriorityRule, priorityOrder, runPoint, planHash } from '../src/plugins/engineRules.js';
import { setEngineRules, engineRules, pointResults, ruleMenuItems, fieldCalcCols, usedRules, missingRules, watchEngineRules } from '../src/plugins/engineList.js';
import { openRegistry, memoryBackend } from '../src/plugins/localRegistry.js';
import { ruleStampItems, ruleRef } from '../src/analysis/parity/stamp.js';
import { spiderActions } from '../src/state/spider.js';
import { ioActions } from '../src/state/io.js';
import { levelWithOptions } from '../src/workspace/logic/engineOptions.js';
import { catalog } from '../src/workspace/logic/tableEngine.js';
import { parseXER } from '../src/io/xer.js';
import { stamp, execHtml } from '../src/analysis/reports/pack.js';
import { tr } from '../src/i18n/index.js';
import { ganttSvg } from '../src/analysis/gantt/svgExport.js';

globalThis.Worker = function NodeWorker() { return nodeRuleWorker(); }; // engineHost's browser path, served by worker_threads

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' | got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));
const tick = () => new Promise(r => setTimeout(r, 0));
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise(r => setTimeout(r, 20)); return f(); };

// ---- the stand-in app: the methods engineRules.js / engineList.js / ruleStamp / the exports call
function fakeApp(project) {
  const app = {
    E, project, baseline: E.solveCPM(project), order: E.makeOrder(project, 'LST'), orderRule: 'LST', state: { display: 'cpm', extRev: 0 },
    leveled: null, toasts: [], files: [], levels: 0, opened: [],
    setState(f) { this.state = { ...this.state, ...(typeof f === 'function' ? f(this.state) : f) }; },
    safeLevel(order, p = this.project) { try { return levelWithOptions(E, p, order); } catch (e) { return { ok: false, error: e.message }; } },
    span(res) { return this.project.defaultCal === 'wd5' ? res.makespanWd : res.makespan; },
    runLevel(animate, res) { res = res || this.safeLevel(this.order, this.project); if (res.ok === false) return; this.snapUndo('Level'); this.levels++; this.leveled = res; this.state = { ...this.state, display: 'airl' }; },
    // the one-step snapshot of schedule.js snapOnce / undoOnce: one Undo must take back everything one action did
    undos: 0, snapUndo(label) { this.undos++; this._undo = { label, project: this.project, order: this.order.slice(), orderRule: this.orderRule, leveled: this.leveled }; },
    undo() { const u = this._undo; if (!u) return; this._undo = null; Object.assign(this, { project: u.project, order: u.order, orderRule: u.orderRule, leveled: u.leveled }); },
    pushUpdate() {},
    setRule(k) { this.orderRule = k; this.order = E.makeOrder(this.project, k); },
    wsSetExt(id, data) { this.snapUndo('ext'); this.project = { ...this.project, ext: { ...(this.project.ext || {}), [id]: data } }; return { ok: true }; },
    wsOpen(id) { this.opened.push(id); return { ok: true }; },
    toastUndo(t) { this.toasts.push(t); },
    downloadText(name, text) { this.files.push({ name, text }); },
    day0ISO: () => '2024-07-15', startUTC: () => Date.UTC(2024, 6, 15), exportBase: () => 'acme', minuteOut: () => null, calcProfile: () => 'day', calcState: () => ({ level: false }),
    _custom: null,
  };
  for (const k of ['ruleStamp', 'ruleMissNotify', 'onExportCSV', 'onExportXER', 'xerTextOpen', 'exportRes']) app[k] = (k.startsWith('rule') ? spiderActions : ioActions)[k].bind(app);
  app.calcStamp = () => ['Day grid', app.ruleStamp()].filter(Boolean).join(' · '); // the shape of spiderActions.calcStamp: profile, then the rule part
  return app;
}

const pkg = rulePackage(ALL_POINT_RULES), record = { key: pkg.manifest.key, version: pkg.manifest.version, enabled: true, manifest: pkg.manifest, files: pkg.files };
const con = E.buildConstruction();

// ================= nothing installed: everything as before
console.log('— no rule installed —');
{
  const app = fakeApp(con);
  setEngineRules([], app);
  eq(ruleMenuItems(app, tr), [], 'Level menu: no priority rule, no extra items');
  eq(app.ruleStamp(), '', 'calc stamp: no rule part');
  eq(pointResults('check.pack', con), null, 'check.pack: nothing to run');
  eq(fieldCalcCols(con), [], 'field.calc: no column');
  ok(!catalog('activities', con).some(f => /^x\./.test(f.key)), 'activity catalog: no extension column');
  app.onExportCSV(); app.onExportXER();
  ok(!/x:/.test(app.files[0].text.split('\r\n')[0]), 'CSV first line has no rule ref');
  ok(app.files[1].text.trimEnd().endsWith('%E'), 'XER ends at %E as before');
  eq(rulesOf([{ ...record, enabled: false }]), [], 'a disabled record ships no rule');
}

console.log('— the registry drives the rule list —');
{
  const app = fakeApp(con), reg = openRegistry({ backend: memoryBackend() }), off = watchEngineRules(app, reg);
  ok((await reg.install(pkg)).ok, 'the rule package installs (manifest engine entries valid)');
  ok(await until(() => engineRules().length === ALL_POINT_RULES.length), 'install: the rules appear');
  await reg.setEnabled(pkg.manifest.key, false);
  ok(await until(() => engineRules().length === 0), 'disable: the rules go');
  await reg.setEnabled(pkg.manifest.key, true); await until(() => engineRules().length);
  await reg.uninstall(pkg.manifest.key);
  ok(await until(() => engineRules().length === 0), 'uninstall: the rules go');
  off();
}

// ================= installed
console.log('— PLG-031 priority rules, checks, fields —');
const rules = rulesOf([record]);
eq(rules.map(r => r.point), ALL_POINT_RULES.map(r => r.point), 'rulesOf: one rule per engine entry, in manifest order');
ok(rules.every(r => /^[0-9a-f]{8}$/.test(r.hash) && r.code.length > 0), 'rulesOf: code decoded and hashed');
{
  const app = fakeApp(con);
  setEngineRules(rules, app);
  ok(app.state.extRev > 0, 'setEngineRules refreshes the app');
  eq(engineRules('priority.rule').map(r => r.id), ['work-first', 'lst-order'], 'two priority rules installed');
  const items = ruleMenuItems(app, tr);
  eq(items.map(i => i.testid || i.type), ['head', 'hdr-menu-rule-LST', 'hdr-menu-rule-MTS', 'hdr-menu-rule-x-work-first', 'hdr-menu-rule-x-lst-order', 'hdr-menu-rule-compare'], 'Level menu: head, LST, MTS, the two rules, Compare');
  ok(items[1].on && !items[3].on, 'Level menu: LST ticked');
  items[5].run(); eq(app.opened, ['F179'], 'Compare opens the Engine rules window');
  items[2].run(); eq([app.orderRule, app.levels], ['MTS', 1], 'Level menu MTS: rule set and levelled');

  const rows = await compareRules(app, engineRules('priority.rule'));
  eq(rows.map(r => r.key), ['LST', 'MTS', 'x:acme.rules/work-first', 'x:acme.rules/lst-order'], 'Compare: LST, MTS, then every rule');
  const lst = levelWithOptions(E, con, E.makeOrder(con, 'LST'));
  eq([rows[0].finish, rows[0].hash], [lst.makespanWd, planHash(con, lst)], 'Compare LST row = plain airl on the LST order');
  ok(rows.every(r => Number.isFinite(r.finish) && r.peak > 0 && /^[0-9a-f]{8}$/.test(r.hash)), 'Compare: every row has finish, peak, hash');
  const again = await compareRules(app, engineRules('priority.rule'));
  eq(again.map(r => r.hash), rows.map(r => r.hash), 'Compare twice: identical hashes (deterministic)');
  const po = await priorityOrder(app, engineRules('priority.rule')[1]);
  ok(!po.fallback && po.order.length === con.activities.length, 'the lst-order rule gives a full order');

  const wf = engineRules('priority.rule')[0], p0 = app.project;
  const before = { rule: app.orderRule, order: app.order, plan: app.leveled };
  app.undos = 0;
  await usePriorityRule(app, wf, tr);
  eq(app.orderRule, 'x:acme.rules/work-first', 'Use rule: orderRule names the rule');
  ok(app.project !== p0 && usedRules(app.project).length === 1 && usedRules(app.project)[0].hash === wf.hash, 'Use rule: recorded on the version (project.ext.PLG.engine)');
  eq(app.leveled.makespanWd, rows[2].finish, 'Use rule: the plan on screen is the compared plan');
  eq(planHash(app.project, app.leveled), rows[2].hash, 'Use rule: same plan hash as Compare');
  ok(ruleMenuItems(app, tr)[3].on, 'Level menu: the rule is ticked');
  eq(app.undos, 1, 'Use rule: one undo step (the level and the record together)');
  app.undo();
  ok(app.project === p0 && app.orderRule === before.rule && JSON.stringify(app.order) === JSON.stringify(before.order) && !usedRules(app.project).length && app.leveled === before.plan, 'Use rule: one Undo restores the order, the plan and project.ext.PLG');
  await usePriorityRule(app, wf, tr);

  // checks + fields: computed off the render, then cached per project
  eq(pointResults('check.pack', app.project), null, 'check.pack: first read starts the run');
  ok(await until(() => pointResults('check.pack', app.project)), 'check.pack: results land');
  const cr = pointResults('check.pack', app.project);
  ok(cr.length === 1 && cr[0].ok && cr[0].output.length > 0 && cr[0].output.every(c => ['pass', 'warn', 'fail'].includes(c.status)), 'check.pack: rows with pass / warn / fail');
  pointResults('field.calc', app.project); await until(() => fieldCalcCols(app.project).length);
  const col = fieldCalcCols(app.project)[0], cat = catalog('activities', app.project).find(f => f.key === col.key);
  ok(cat && cat.group === 'user' && !cat.editable, 'field.calc: a read-only user-group column in the activity catalog');
  const a0 = con.activities[0];
  eq(cat.get(a0), col.values[a0.id], 'field.calc: the column reads the rule value');

  // the fallback
  const broken = { ...wf, id: 'broken', name: 'Broken', code: 'throw new Error("rule broke");' };
  app.toasts = [];
  const r = await usePriorityRule(app, broken, tr);
  ok(r.fallback && /rule broke/.test(r.error), 'a failing rule falls back');
  eq(app.order, E.makeOrder(app.project, 'LST'), 'fallback: the built-in LST order is levelled');
  ok(app.toasts.some(t => /Broken/.test(t) && /LST/.test(t)), 'fallback: the toast says so');
  ok(/\(failed, LST used\)/.test(app.ruleStamp()), 'fallback: the stamp says so');
}

console.log('— PLG-032 points through the window —');
{
  const app = fakeApp(con);
  setEngineRules(rules, app);
  const of = (id) => engineRules().find(r => r.id === id);
  const cal = await runPoint(app, of('holidays'));
  ok(cal.ok && cal.view.calendars.length > 0 && cal.project && usedRules(cal.project).some(u => u.id === 'holidays'), 'calendar.pack: calendars to apply, rule recorded');
  const dur = await runPoint(app, of('weather'));
  ok(dur.ok && Array.isArray(dur.view.rows), 'duration.model: rows of before / after');
  const risk = await runPoint(app, of('ranges'));
  ok(risk.ok && risk.view.risk && risk.view.risk.p80Wd >= risk.view.risk.p50Wd, 'risk.model: P50 <= P80');
  const risk2 = await runPoint(app, of('ranges'));
  eq(risk2.view.risk, risk.view.risk, 'risk.model: same seed, same numbers');
  const cost = await runPoint(app, of('cost'));
  ok(cost.ok && cost.view.cost.total > 0, 'cost.rule: a total');
  const ex = await runPoint(app, of('export-csv'));
  ok(ex.ok && ex.file && ex.file.text.split('\n').length > con.activities.length, 'export.format: a file of the schedule');
  const im = await runPoint(app, of('import-csv'), { text: ex.file.text, name: 'back.acme.txt' });
  ok(im.ok && im.imported.activities.length === con.activities.length, 'import.format: the exported file reads back');
}

console.log('— PLG-033 calc stamp —');
{
  const app = fakeApp(con);
  setEngineRules(rules, app);
  const wf = engineRules('priority.rule')[0], ref = ruleRef(wf);
  eq(ref, 'x:acme.rules/work-first@1.0.0#' + wf.hash, 'ruleRef: x:key/id@version#hash');
  await usePriorityRule(app, wf, tr);
  ok(app.ruleStamp() === 'rule ' + ref, 'KPI / Gantt print stamp: rule ' + ref + ' | got ' + app.ruleStamp());
  app.onExportCSV();
  ok(app.files[0].text.split('\r\n')[0].includes(ref), 'CSV: first line carries the rule ref');
  app.onExportXER();
  const xer = app.files[1].text;
  ok(xer.includes('%E\r\n% rule ' + ref), 'XER: the rule ref after %E');
  const px = parseXER(xer), pb = parseXER(xer.slice(0, xer.indexOf('%E') + 2));
  eq(Object.keys(px.tables || px), Object.keys(pb.tables || pb), 'XER: readers stop at %E (the stamp line is ignored)');
  const st = stamp({ rev: 'Update 1', name: 'Acme', dataDate: '2024-07-15' }, null, Date.UTC(2026, 9, 24), false, '', app.calcStamp());
  ok(execHtml({ title: 'Acme', sections: [] }, [], st).includes(ref), 'report HTML (and the PDF made from it): the footer carries the rule ref');
  const svg = ganttSvg({ title: 'Acme — 15 Jul 2024 — ' + app.calcStamp(), cols: [{ label: 'Activity', w: 120 }], rows: [], top: [], bottom: [], chartW: 200, headH: 30 });
  ok(svg.includes(ref), 'Gantt print (svgExport, the PDF / SVG print): the title carries the rule ref');

  // review: a crafted version file cannot put CR / LF or formulas into the CSV / XER stamp
  const bad = { ...app.project, ext: { PLG: { engine: [{ key: 'a.b\r\n=HYPERLINK("x")', id: 'r', version: '1.0.0', hash: '00000000', point: 'cost.rule' }, { ...usedRules(app.project)[0], hash: 'zz' }, usedRules(app.project)[0]] } } };
  eq(usedRules(bad).length, 1, 'usedRules: entries with a bad key / id / version / hash are dropped');
  ok(!/HYPERLINK/.test(fakeApp(bad).ruleStamp()), 'a crafted key never reaches the stamp');

  // the version opened where the rule is not installed
  const other = fakeApp(app.project);
  setEngineRules([], other);
  eq(missingRules(other.project).map(m => m.id), ['work-first'], 'missingRules: the recorded rule is not installed here');
  eq(ruleStampItems(null, usedRules(other.project), missingRules(other.project)), [{ ref, state: 'missing' }], 'ruleStampItems: missing');
  eq(ruleStampItems(null, usedRules(other.project), null), [{ ref, state: 'unverified' }], 'ruleStampItems: before the registry booted the recorded rule is unverified, not ok');
  ok(other.ruleStamp() === 'rule ' + ref + ' (not installed)', 'stamp says not installed | got ' + other.ruleStamp());
  other.ruleStamp(); await tick(); await tick();
  eq(other.toasts.filter(t => /not installed/.test(t) && /Acme engine rules 1\.0\.0/.test(t)).length, 1, 'one toast names the extension to install (from the registry sync, not the render)');
  other.toasts = []; other.ruleStamp(); await tick();
  eq(other.toasts.length, 0, 'the stamp itself raises no toast');
  setEngineRules(rules, other);
  eq(other.ruleStamp(), '', 'installed again: a recorded priority rule shows only while its order is on screen');
}

console.log(`\n${fail ? 'FAILED' : 'OK'}: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
