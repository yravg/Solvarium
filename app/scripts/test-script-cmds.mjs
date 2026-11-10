// Script commands that used to be stubs or unsupported (PRD §17: CMP-004, W-39, W-44, W-47, RSK-009, SCH-*): PROJCALCEVA, PROJSETCOST, PROJTRUNCATE,
// PROJRECREATETRENDVAR, phase distribute / consolidate / payments, portfolio distribute, success probabilities, scheduling options.
// Hand-computed expectations on small synthetic projects. No client data. The optional real-export gate reads AIRL_SPIDER_DIR and SKIPS without it.
// Usage: node scripts/test-script-cmds.mjs   (npm run test:script-cmds)
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';
import { reviveProject } from '../src/projects/store.js';
import { rcsLevelExtras } from '../src/workspace/logic/calcOptions.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, m, tol = 1e-3) => ok(typeof a === 'number' && Math.abs(a - b) <= tol, m + (typeof a === 'number' && Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 5).join(' | ')); } };

// 7-day calendar from Monday 2024-07-15 (day 0). A 5, B 4 (after A), C 3 (after B), D 5. Costs A 1000, B 800, C 300, D 500 = 2600. Baseline CPM: A 0-5, B 5-9, C 9-12, D 0-5.
const START = '2024-07-15';
const chain = (extra = {}) => {
  const H = 90, cal = E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H);
  const mk = (id, dur, preds, more = {}) => ({ id, name: 'Act ' + id, dur, preds, req: {}, crash: null, cal: 'all7', ...more });
  return { key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: cal }, resources: [{ id: 'R', name: 'Crew', cap: 5, rate: 800 }],
    activities: [mk('A', 5, [], { req: { R: 1 }, cost: 1000, wbs: 'Build' }), mk('B', 4, [{ id: 'A', type: 'FS', lag: 0 }], { cost: 800, wbs: 'Build' }), mk('C', 3, [{ id: 'B', type: 'FS', lag: 0 }], { cost: 300, wbs: 'Build' }), mk('D', 5, [], { cost: 500, wbs: 'Fit' })],
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£', ...extra };
};
const upd = (p, id, patch) => ({ ...p, activities: p.activities.map(a => (a.id === id ? { ...a, ...patch } : a)) });
const sess = (p, o = {}) => { const fs = o.fs || memFs(); return { fs, s: createSession({ E, fs, now: () => Date.UTC(2024, 6, 15, 9, 0), user: 'ana', project: p, code: o.code || 'P', ver: o.ver || '1', startDate: START, ...o.env }) }; };
const chainOpen = (s) => s.state.open.P.project.activities.length;
const rep = (r, name) => r.reports.find(x => x.command === name);
const last = (r) => r.log[r.log.length - 1];

// ---------------------------------------------------------------- PROJCALCEVA (baseline, data date 7)
await t('PROJCALCEVA: earned value against the baseline project, hand computed', () => {
  const base = chain(), fs = memFs();
  sess(base, { fs, code: 'BASE' }).s.run('PROJSAVEAS (BASE, 1, storage);');
  let p = chain({ dataDate: 7 });
  p = upd(p, 'A', { status: 'Complete', remain: 0, actCost: 1100 }); p = upd(p, 'B', { status: 'Active', remain: 3, actCost: 150 }); p = upd(p, 'D', { status: 'Complete', remain: 0, actCost: 500 });
  const { s } = sess(p, { fs, code: 'CUR' });
  const r = s.run('PROJSETBASEPROJ (BASE, 1, storage);\nPROJCALCEVA ();');
  const e = rep(r, 'PROJCALCEVA').eva;
  eq([e.bac, e.bcws, e.bcwp, e.acwp], [2600, 1900, 1700, 1750], 'BAC 2600, planned 1000 + 400 + 500 = 1900, earned 1000 + 200 + 500 = 1700, actual 1100 + 150 + 500 = 1750');
  eq([e.sv, e.cv], [-200, -50], 'SV = 1700 - 1900, CV = 1700 - 1750');
  near(e.spi, 0.8947, 'SPI = 1700 / 1900', 5e-5); near(e.cpi, 0.9714, 'CPI = 1700 / 1750', 5e-5);
  near(e.pf, 1.0294, 'default performance factor 1 / CPI', 5e-5); near(e.eac, 2676.47, 'EAC = 1750 + (2600 - 1700) x 1.02941', 0.01);
  eq(r.log.filter(x => x.command === 'PROJCALCEVA')[0].status, 'ok', 'no warning with a baseline and actual costs');
  const r2 = sess(p, { fs, code: 'CUR' }).s.run('PROJSETBASEPROJ (BASE, 1, storage);\nPROJSETCOST (PF : 1.2, DEFPF : N);\nPROJCALCEVA ();');
  const e2 = rep(r2, 'PROJCALCEVA').eva;
  eq([e2.pf, e2.eac, e2.vac], [1.2, 2830, -230], 'PF 1.2 from PROJSETCOST: EAC = 1750 + 900 x 1.2 = 2830, VAC = 2600 - 2830');
  const r3 = sess(p, { fs, code: 'CUR' }).s.run('PROJCALCEVA ();');
  ok(last(r3).status === 'warn' && /baseline/i.test(last(r3).warnings.join(' ')), 'no PROJSETBASEPROJ: the project itself is the baseline, and the run says so');
  const r4 = sess(chain(), { fs }).s.run('PROJCALCEVA ();');
  ok(last(r4).status === 'warn' && /actual/i.test(last(r4).warnings.join(' ')), 'no actual cost: CPI and EAC are not defined, and the run says so');
  const r5 = sess(p, { fs, code: 'CUR' }).s.run('PROJSETCOST (TYPEEVA : COST, CODEEVA : NOPE);\nPROJCALCEVA ();');
  ok(r5.exit === 2 && /NOPE/.test(last(r5).message), 'a cost component that does not exist is an error, not a silent total-cost EVA');
  const r6 = sess(p, { fs, code: 'CUR' }).s.run('PROJSETBASEPROJ (BASE, 1, storage);\nPROJSETCOST (TYPEEVA : COST, CODEEVA : RES);\nPROJCALCEVA ();');
  const e6 = rep(r6, 'PROJCALCEVA').eva;
  eq([e6.param, e6.bac, e6.bcws, e6.bcwp, e6.spi], ['component', 4000, 4000, 4000, 1], 'COST component RES: only A has a resource, 1 unit x 800 x 5 = 4000, all of it planned and earned by day 7');
  const r7 = sess(p, { fs, code: 'CUR' }).s.run('PROJSETBASEPROJ (BASE, 1, storage);\nPROJSETCOST (TYPEEVA : COMMON, CODEEVA : CostTotal);\nPROJCALCEVA ();');
  eq(rep(r7, 'PROJCALCEVA').eva.bac, 2600, 'COMMON / CostTotal = the total cost');
  eq(entryOf('PROJCALCEVA').status, 'implemented', 'registry: PROJCALCEVA implemented');
});

// ---------------------------------------------------------------- PROJSETCOST
await t('PROJSETCOST: validated options', () => {
  const { s } = sess(chain());
  let r = s.run('PROJSETCOST (PERIOD : Q, USEDISCOUNT : N, SIMPLE : Y, END : N, PF : 1.5, DEFPF : N, TYPEEVA : COST, CODEEVA : x, CALCEVA : Y, CODEMIRR : m, TYPEMIRR : COSTCENT);');
  eq([r.exit, s.state.costOpts.PERIOD, s.state.costOpts.PF], [0, 'QUAR', 1.5], 'all eleven keys accepted and kept (Q = the doc value QUAR)');
  for (const [bad, what] of [['PERIOD : W', 'PERIOD'], ['PF : -1', 'PF'], ['PF : abc', 'PF'], ['DEFPF : maybe', 'DEFPF'], ['CALCEVA : 2', 'CALCEVA'], ['TYPEEVA : WIDGETS', 'TYPEEVA'], ['TYPEMIRR : X', 'TYPEMIRR']]) {
    const x = sess(chain()).s.run('PROJSETCOST (' + bad + ');');
    ok(x.exit === 2 && x.log[0].message.includes(what), 'refused: ' + bad);
  }
});

// ---------------------------------------------------------------- PROJTRUNCATE
await t('PROJTRUNCATE: period start .. finish becomes the current project', () => {
  const fs = memFs();
  let { s } = sess(chain(), { fs });
  let r = s.run('PROJTRUNCATE (18/07/2024, 21/07/2024);');
  eq([r.exit, rep(r, 'PROJTRUNCATE').truncate], [0, { kept: 3, removed: 1, removedIds: ['C'], from: '2024-07-18', to: '2024-07-21' }], 'days 3..6: A, B and D overlap the period, C (day 9 on) is out');
  eq([s.state.code, Object.keys(s.state.open).sort(), s.state.project.activities.map(a => a.id)], ['P_TRUNC', ['P', 'P_TRUNC'], ['A', 'B', 'D']], 'the truncated copy is the current project, the original stays open');
  ({ s } = sess(chain()));
  r = s.run('PROJTRUNCATE (21/07/2024, 25/07/2024);\nPROJCALCSCHED ();');
  eq(s.state.project.activities.map(a => a.id), ['B', 'C'], 'days 6..10: only B and C overlap');
  eq(s.state.project.activities.find(a => a.id === 'B').cstr, { type: 'SNET', day: 6 }, 'the link from the removed A becomes a start-no-earlier-than at the period start');
  eq(rep(r, 'PROJCALCSCHED').makespan, 13, 'B 6-10 and C 10-13: 13 days');
  eq(chainOpen(s), 4, 'the original keeps its four activities');
  for (const bad of ['PROJTRUNCATE (25/07/2024, 21/07/2024);', 'PROJTRUNCATE (soon, later);', 'PROJTRUNCATE (01/01/2030, 02/01/2030);']) {
    const x = sess(chain()).s.run(bad); ok(x.exit === 2 && x.log[0].status === 'error', 'refused: ' + bad);
  }
  eq(entryOf('PROJTRUNCATE').status, 'implemented', 'registry: PROJTRUNCATE implemented');
});

// ---------------------------------------------------------------- PROJRECREATETRENDVAR
await t('PROJRECREATETRENDVAR: variance of the finish over the saved versions', () => {
  const fs = memFs();
  const withMs = (p) => ({ ...p, activities: [...p.activities, { id: 'MS', name: 'Handover', dur: 0, preds: [{ id: 'C', type: 'FS', lag: 0 }], req: {}, crash: null, cal: 'all7' }] });
  sess(withMs(chain()), { fs }).s.run('PROJSAVEAS (P, 1, storage);');
  sess(withMs(upd(chain(), 'A', { dur: 7 })), { fs, ver: '2' }).s.run('PROJSAVEAS (P, 2, storage);');
  const { s } = sess(withMs(upd(chain(), 'A', { dur: 7, dataDate: 3 })), { fs, ver: '3' });
  const r = s.run('PROJRECREATETRENDVAR ();');
  const v = rep(r, 'PROJRECREATETRENDVAR').trend;
  eq(v.rows.map(x => [x.version, x.date, x.dPrev, x.dBase]), [['1', '2024-07-26', 0, 0], ['2', '2024-07-28', 2, 2], ['3', '2024-07-28', 0, 2]], 'handover day 12 -> 14 -> 14 (it reads the last day of the work it closes, 11 -> 13 -> 13, WF-T21): +2 wd against the previous and the base');
  eq(v.object, 'MS', 'the object followed is the finish milestone');
  const none = sess(chain(), { fs: memFs() }).s.run('PROJRECREATETRENDVAR ();');
  ok(none.exit === 1 && last(none).status === 'warn' && /only one version/i.test(last(none).warnings.join(' ')), 'one version only: a trend of one point, and the run says so');
});

// ---------------------------------------------------------------- phase sub-projects: SETDISTRPROJ, SETPROJMERGEOPTIONS, PROJDISTRIBUTEPHASE, PROJCONSOLIDATEPHASE
const subPath = 'storage/P-1.1.sprj.json';
const readJson = (fs, path) => JSON.parse(fs.text(path));
const editFile = (fs, path, fn) => { const j = readJson(fs, path); fn(j.project); fs.writeFile(path, JSON.stringify(j)); };
const distributed = (script = '', p = chain()) => { const fs = memFs(), { s } = sess(p, { fs }); const r = s.run(script + 'PROJDISTRIBUTEPHASE (1, struct_main);'); return { fs, s, r }; };
await t('PROJDISTRIBUTEPHASE: the phase becomes a project file of its own', () => {
  const { fs, s, r } = distributed();
  eq([r.exit, fs.list()], [0, [subPath]], 'one file <code>-<phase code>.<ver>.sprj.json (ASSUMED name)');
  const j = readJson(fs, subPath);
  eq(j.project.activities.map(a => a.id), ['A', 'B', 'C'], 'phase 1 (Build) holds A, B, C; D (Fit) stays out');
  eq([j.project.ext.F67sub.node, j.project.ext.F67sub.master], ['Build', 'P'], 'the file knows its phase and its master');
  eq(rep(r, 'PROJDISTRIBUTEPHASE').distribute, { phase: 'Build', code: '1', file: subPath, activities: 3, links: 2 }, 'the report names the file, the activities and the links carried');
  eq(s.state.code, 'P', 'the master stays the current project');
  for (const bad of ['PROJDISTRIBUTEPHASE (9, struct_main);', 'PROJDISTRIBUTEPHASE (1, struct_rbs);', 'PROJDISTRIBUTEPHASE (1);']) { const x = sess(chain()).s.run(bad); ok(x.exit === 2 && x.log[0].status === 'error', 'refused: ' + bad + ' [' + x.log[0].message + ']'); }
  eq(sess(chain(), { fs: memFs() }).s.run('PROJDISTRIBUTEPHASE (Fit, WBS 1);').exit, 0, 'the phase can be named as well as numbered, the structure by its name');
});
await t('SETDISTRPROJ: RES, CALEN of the copied sub-projects; MAT, COST, OPTIONS are said not applied', () => {
  const two = (p) => ({ ...p, resources: [...p.resources, { id: 'X', name: 'Idle', cap: 1, rate: 1 }], calendars: { ...p.calendars, wd5: E.makeCalendar('wd5', '5d', [1, 1, 1, 1, 1, 0, 0], 0, 90) } });
  const run = (opt, phase) => { const fs = memFs(); sess(two(chain()), { fs }).s.run((opt ? 'SETDISTRPROJ (' + opt + ');' : '') + 'PROJDISTRIBUTEPHASE (' + phase + ', struct_main);'); return readJson(fs, 'storage/P-' + phase + '.1.sprj.json').project; };
  eq(run('', 1).resources.map(r => r.id), ['R', 'X'], 'no option: the sub-project keeps every resource');
  eq(run('RES : Y', 1).resources.map(r => r.id), ['R'], 'RES : Y deletes the unused resource X (A uses R)');
  eq(run('RES : Y', 2).resources, [], 'RES : Y on the Fit phase (D uses no resource): none left');
  eq(Object.keys(run('CALEN : Y', 1).calendars), ['all7'], 'CALEN : Y deletes the unused calendar wd5');
  eq(Object.keys(run('CALEN : N', 1).calendars).sort(), ['all7', 'wd5'], 'CALEN : N keeps it');
  const x = sess(two(chain()), { fs: memFs() }).s.run('SETDISTRPROJ (MAT : Y, COST : Y, OPTIONS : Y);\nPROJDISTRIBUTEPHASE (1, struct_main);');
  const w = last(x).warnings.join(' ');
  ok(x.exit === 1 && /MAT/.test(w) && /COST/.test(w) && /OPTIONS/.test(w), 'MAT, COST, OPTIONS : Y are not applied and the run says so');
  const bad = sess(chain()).s.run('SETDISTRPROJ (RES : maybe);'); ok(bad.exit === 2, 'RES : maybe is refused');
});
await t('PROJCONSOLIDATEPHASE: the edited sub-project merges back (OBJECT : MERGE | EXIST | NEW)', () => {
  const durB = (j) => { j.activities.find(a => a.id === 'B').dur = 6; };
  const setup = (opt, masterEdit, subEdit) => {
    const fs = memFs(), { s } = sess(chain(), { fs });
    s.run('PROJDISTRIBUTEPHASE (1, struct_main);'); editFile(fs, subPath, subEdit);
    const r = s.run((masterEdit ? masterEdit + ';\n' : '') + (opt ? 'SETPROJMERGEOPTIONS (OBJECT : ' + opt + ');\n' : '') + 'PROJCONSOLIDATEPHASE (1, struct_main);\nPROJCALCSCHED ();');
    return { s, r, acts: s.state.project.activities };
  };
  const dur = (c, id) => c.acts.find(a => a.id === id).dur;
  let c = setup('', '', durB);
  eq([c.r.exit, dur(c, 'B'), rep(c.r, 'PROJCALCSCHED').makespan], [0, 6, 14], 'default MERGE: B 4 -> 6 in the sub-file, A 5 + B 6 + C 3 = 14');
  eq(rep(c.r, 'PROJCONSOLIDATEPHASE').consolidate, { phase: 'Build', changed: 1, added: 0, removed: 0, linksAdded: 0, linksRemoved: 0, conflicts: 0, created: [] }, 'the report counts what was merged');
  c = setup('MERGE', 'SM_SETDUR (B, 5)', durB);
  eq([dur(c, 'B'), rep(c.r, 'PROJCONSOLIDATEPHASE').consolidate.conflicts, rep(c.r, 'PROJCALCSCHED').makespan], [5, 1, 13], 'MERGE, B changed in both: the master value stays (ASSUMED), the conflict is counted, 5 + 5 + 3 = 13');
  ok(c.r.log.some(e => e.command === 'PROJCONSOLIDATEPHASE' && e.status === 'warn' && /conflict/.test(e.warnings.join(' '))), 'a conflict is a warning');
  const addE = (j) => { j.activities.push({ id: 'E', name: 'Act E', dur: 2, preds: [{ id: 'C', type: 'FS', lag: 0 }], req: {}, crash: null, cal: 'all7', wbs: 'Build' }); durB(j); };
  c = setup('EXIST', '', addE);
  eq([c.acts.map(a => a.id).join(''), dur(c, 'B'), rep(c.r, 'PROJCALCSCHED').makespan], ['ABCDE', 4, 14], 'EXIST: B stays 4 (leave existing), the new activity E is added after C: 5 + 4 + 3 + 2 = 14');
  c = setup('NEW', '', durB);
  eq([c.acts.map(a => a.id).join(','), dur(c, 'B'), dur(c, 'B_2'), c.acts.find(a => a.id === 'B_2').preds.map(p => p.id).join(), rep(c.r, 'PROJCONSOLIDATEPHASE').consolidate.created], ['A,B,C,D,B_2', 4, 6, 'A', ['B_2']], 'NEW: the changed B is created as a new activity B_2 (ASSUMED name); B stays');
  c = setup('MERGE', '', (j) => { j.activities = j.activities.filter(a => a.id !== 'C'); });
  eq([c.acts.map(a => a.id).join(''), rep(c.r, 'PROJCALCSCHED').makespan], ['ABD', 9], 'MERGE: C deleted in the sub-file is deleted in the master, A 5 + B 4 = 9');
  const x = sess(chain(), { fs: memFs() }).s.run('PROJCONSOLIDATEPHASE (1, struct_main);'); ok(x.exit === 2 && /sub-project/.test(x.log[0].message), 'no sub-project file: refused, named');
  const y = sess(chain(), { fs: memFs() }).s.run('SETPROJMERGEOPTIONS (OBJECT : SOMETIMES);'); ok(y.exit === 2 && /OBJECT/.test(y.log[0].message), 'OBJECT : SOMETIMES is refused (MERGE, EXIST, NEW)');
  ok(['PROJDISTRIBUTEPHASE', 'PROJCONSOLIDATEPHASE', 'SETDISTRPROJ', 'SETPROJMERGEOPTIONS'].every(n => entryOf(n).status === 'implemented'), 'registry: implemented');
});

// ---------------------------------------------------------------- PROJCREATEPAYMENTPHASE
// resource-priced: A needs 2 x R (5 d x 800 x 2 = 8000), D needs 1 x R (4000). Build ends day 12 (2024-07-27), Fit day 5 (2024-07-20).
const payProject = (pay) => {
  const p = chain(), acts = p.activities.map(({ cost, ...a }) => (a.id === 'A' ? { ...a, req: { R: 2 } } : a.id === 'D' ? { ...a, req: { R: 1 } } : a));
  return { ...p, activities: acts, ext: pay ? { F73: { pay } } : undefined };
};
const NOADV = { contract: 3000, advance: { type: 'pct', value: 0 }, delayHours: 0 };
await t('PROJCREATEPAYMENTPHASE: one payment milestone per phase, in proportion to the phase cost', () => {
  const { s } = sess(payProject(NOADV));
  const r = s.run('PROJCREATEPAYMENTPHASE (1, 2, struct_main);\nPROJCALCSCHED ();');
  const pay = s.state.project.activities.filter(a => a.wbs === 'Payment');
  eq([r.exit, pay.map(a => [a.id, a.name, a.cstr.day])], [0, [['PAY1', 'Fit', 5], ['PAY2', 'Build', 12]]], 'Fit is paid first (ends day 5 = 2024-07-20), then Build (day 12 = 2024-07-27)');
  eq(s.state.project.ext.F73.generated.map(g => [g.id, g.amount, g.due]), [['PAY1', 1000, '2024-07-20'], ['PAY2', 2000, '2024-07-27']], 'contract 3000 split 4000 : 8000 = 1000 + 2000, and it adds up to the contract');
  eq(rep(r, 'PROJCREATEPAYMENTPHASE').payments, { phases: 2, contract: 3000, total: 3000, created: ['PAY1', 'PAY2'] }, 'the report');
  const again = s.run('PROJCREATEPAYMENTPHASE (1, 2, struct_main);');
  eq([again.exit, s.state.project.activities.filter(a => a.wbs === 'Payment').length], [0, 2], 're-run replaces its own milestones, it does not stack them');
  const one = sess(payProject(NOADV)); one.s.run('PROJCREATEPAYMENTPHASE (1, struct_main);');
  eq(one.s.state.project.ext.F73.generated.map(g => [g.label, g.amount]), [['Build', 3000]], 'only the Build phase listed: one payment, the whole contract');
  const nc = sess(payProject()), rr = nc.s.run('PROJCREATEPAYMENTPHASE (1, 2, struct_main);');
  eq(nc.s.state.project.ext.F73.generated.map(g => g.amount), [4000, 8000], 'no contract set: the payments are the phase costs (ASSUMED)');
  ok(rr.exit === 1 && /contract/.test(last(rr).warnings.join(' ')), 'and the run says that no contract value was set');
  for (const bad of ['PROJCREATEPAYMENTPHASE (struct_main);', 'PROJCREATEPAYMENTPHASE (9, struct_main);', 'PROJCREATEPAYMENTPHASE (1, struct_rbs);']) { const x = sess(payProject()).s.run(bad); ok(x.exit === 2 && x.log[0].status === 'error', 'refused: ' + bad); }
  eq(entryOf('PROJCREATEPAYMENTPHASE').status, 'implemented', 'registry: implemented');
});

// ---------------------------------------------------------------- PROJPORTFOLIODISTRIBUTECURR / NEW
// Two members share the pool R (capacity 1): M1 holds X (5 days, 1 x R), M2 holds Y (3 days, 1 x R). Shared scheduling puts M2 after M1: offset 5.
const member = (id, dur) => { const p = chain(); return { ...p, resources: [{ id: 'R', name: 'Crew', cap: 1, rate: 100 }], activities: [{ id, name: 'Act ' + id, dur, preds: [], req: { R: 1 }, crash: null, cal: 'all7' }] }; };
const portfolio = (script) => {
  const fs = memFs();
  sess(member('X', 5), { fs, code: 'M1' }).s.run('PROJSAVEAS (M1, 1, storage);'); sess(member('Y', 3), { fs, code: 'M2' }).s.run('PROJSAVEAS (M2, 1, storage);');
  const { s } = sess(chain(), { fs });
  const r = s.run('CREATEPORTFOLIONEW (PRG, 1, storage);\nPROJADDPROJ (M1, 1, storage);\nPROJADDPROJ (M2, 1, storage);\n' + script);
  return { fs, s, r };
};
const readProj = (fs, path) => E.solveCPM(reviveProject(E, JSON.stringify(readJson(fs, path).project)));
await t('PROJPORTFOLIODISTRIBUTECURR: the shared-pool dates are written into the members', () => {
  const { fs, r } = portfolio('PROJSETSCHED (PORTFOLIO : Y);\nPROJPORTFOLIODISTRIBUTECURR ();');
  const d = rep(r, 'PROJPORTFOLIODISTRIBUTECURR').distribute;
  eq([r.exit, d.mode, d.moved, d.written], [0, 'CURR', [{ member: 'M2', offset: 5 }], ['storage/M2.1.sprj.json']], 'M2 waits 5 days for the pool (M1 uses R on days 0-4); only M2 is rewritten, as the current version');
  eq(readJson(fs, 'storage/M2.1.sprj.json').project.activities[0].cstr, { type: 'SNET', day: 5 }, 'Y starts no earlier than day 5');
  eq(readProj(fs, 'storage/M2.1.sprj.json').makespan, 8, 'M2 now finishes on day 8');
  eq(readJson(fs, 'storage/M1.1.sprj.json').project.activities[0].cstr === undefined, true, 'M1 is untouched');
});
await t('PROJPORTFOLIODISTRIBUTENEW: every member is written as the next version, the old one stays', () => {
  const { fs, s, r } = portfolio('PROJSETSCHED (PORTFOLIO : Y);\nPROJPORTFOLIODISTRIBUTENEW ();');
  const d = rep(r, 'PROJPORTFOLIODISTRIBUTENEW').distribute;
  eq([r.exit, d.mode, d.written], [0, 'NEW', ['storage/M1.2.sprj.json', 'storage/M2.2.sprj.json']], 'M1 and M2 as version 2');
  eq([readProj(fs, 'storage/M2.2.sprj.json').makespan, readProj(fs, 'storage/M2.1.sprj.json').makespan], [8, 3], 'version 2 of M2 is the moved one, version 1 is as it was');
  eq(s.state.portfolio.members.map(m => m.ref.ver), ['2', '2'], 'the portfolio now points at the new versions');
});
await t('PROJPORTFOLIODISTRIBUTE*: without shared scheduling nothing moves, and the run says so; refusals', () => {
  const { fs, r } = portfolio('PROJPORTFOLIODISTRIBUTECURR ();');
  ok(r.exit === 1 && /PORTFOLIO : Y/.test(last(r).warnings.join(' ')) && !rep(r, 'PROJPORTFOLIODISTRIBUTECURR').distribute.moved.length, 'PORTFOLIO not Y: no member moves, a warning names the switch');
  eq(readJson(fs, 'storage/M2.1.sprj.json').project.activities[0].cstr === undefined, true, 'M2 untouched');
  const g = sess(chain(), { fs }).s.run('CREATEPORTFOLIONEW (PRG, 1, storage);\nPROJADDPROJ (M1, 1, storage);\nPROJADDPROJ (GHOST, 1, storage);\nPROJSETSCHED (PORTFOLIO : Y);\nPROJPORTFOLIODISTRIBUTECURR ();');
  ok(g.exit === 1 && /GHOST/.test(last(g).warnings.join(' ')), 'a member that could not be read is skipped and named');
  const none = createSession({ E, fs: memFs(), user: 'u' }).run('PROJPORTFOLIODISTRIBUTENEW ();');
  ok(none.exit === 2 && /portfolio/.test(none.log[0].message), 'no portfolio: an error');
  ok(entryOf('PROJPORTFOLIODISTRIBUTECURR').status === 'implemented' && entryOf('PROJPORTFOLIODISTRIBUTENEW').status === 'implemented', 'registry: implemented');
});

// ---------------------------------------------------------------- PROJCALCPROB / PROJCALCPROBMC
// One activity Z, most likely 12 days, optimistic 8, pessimistic 20 (the F60 versions), a target finish of 15 working days.
// Triangle (o 8, ml 12, p 20): P(<= 12) = 4^2 / (12 x 4) = 1/3; P(<= 15) = 1 - 5^2 / (12 x 8) = 0.7396; the 75 % value: (20 - x)^2 = 24, x = 15.1010.
const riskOne = (extra = {}) => {
  const p = chain(), z = { id: 'Z', name: 'Act Z', dur: 12, preds: [], req: {}, crash: null, cal: 'all7' };
  return { ...p, activities: [z], deadlineWd: 15, ext: { F60: { opt: { durs: { Z: 8 } }, pes: { durs: { Z: 20 } } } }, ...extra };
};
await t('PROJCALCPROB: success probabilities from the three versions, hand computed on the triangle', () => {
  const { s } = sess(riskOne());
  const r = s.run('PROJSETRISK (MODEL : tri);\nPROJCALCPROB ();');
  const f = rep(r, 'PROJCALCPROB').prob;
  eq([r.exit, f.model, f.basis, f.finish.o, f.finish.ml, f.finish.p, f.finish.deadline], [0, 'tri', 'ml', 8, 12, 20, 15], 'the three finishes 8, 12, 20 working days, plan = most likely, target 15');
  near(f.finish.planProb, 33.33, 'P(finish <= 12) = 1/3', 0.01); near(f.finish.deadlineProb, 73.96, 'P(finish <= 15) = 0.7396', 0.01); near(f.finish.target75, 15.1, 'the 75 % finish: 15.10', 0.01);
  const o = rep(sess(riskOne()).s.run('PROJSETRISK (MODEL : tri, PROBOPT : Y);\nPROJCALCPROB ();'), 'PROJCALCPROB').prob;
  eq([o.basis, o.finish.planProb], ['opt', 0], 'PROBOPT : Y: the plan is the optimistic version (8 days), reached with probability 0');
  const n = rep(sess(riskOne()).s.run('PROJSETRISK (MODEL : tri, USEDIRFIN : N);\nPROJCALCPROB ();'), 'PROJCALCPROB').prob;
  eq(n.finish.deadlineProb, null, 'USEDIRFIN : N: the target finish date is not applied');
  const d = rep(sess(riskOne()).s.run('PROJCALCPROB ();'), 'PROJCALCPROB').prob;
  ok(d.model === 'spider' && d.finish.planProb > 0 && d.finish.planProb < 100, 'default model: the Spider-calibrated curve of the F43 window');
  const none = sess(chain()).s.run('PROJCALCPROB ();');
  ok(none.exit === 2 && /F60|three/.test(none.log[0].message), 'no optimistic / pessimistic version: an error, not a certain 100 %');
  for (const bad of ['PROJSETRISK (MODEL : bell);', 'PROJSETRISK (PROBOPT : 2);', 'PROJSETRISK (USEDIRFIN : maybe);']) { const x = sess(riskOne()).s.run(bad); ok(x.exit === 2, 'refused: ' + bad); }
  eq(entryOf('PROJCALCPROB').status, 'implemented', 'registry: implemented');
});
await t('PROJCALCPROBMC: Monte Carlo probability of the target finish', () => {
  const run = (dl) => { const { s } = sess(riskOne({ deadlineWd: dl })); s.run('PROJSETRISKMC (NUMBER : 4000);'); return rep(s.run('PROJCALCPROBMC ();'), 'PROJCALCPROBMC').probMc; };
  eq([run(20).deadlineProb, run(7).deadlineProb], [100, 0], 'a target at the pessimistic 20 days is reached always, one below the optimistic 8 days never');
  const m = run(12);
  near(m.deadlineProb / 100, 0.4141, 'whole-day durations: P(round(v) <= 12) = P(v < 12.5) = 1 - 7.5^2 / 96 = 0.4141', 0.035);
  eq([m.iterations, m.seed], [4000, 12], 'iterations from PROJSETRISKMC, the seed of the session');
  const a = run(12); eq(a.deadlineProb, m.deadlineProb, 'the same seed gives the same answer');
  const none = sess(chain()).s.run('PROJCALCPROBMC ();'); ok(none.exit === 2, 'no three-point estimates: an error');
  const nd = sess(riskOne({ deadlineWd: null })).s.run('PROJCALCPROBMC ();'); ok(nd.exit === 1 && /target finish/.test(last(nd).warnings.join(' ')), 'no target finish: the plan finish is the target, and the run says so');
  eq(entryOf('PROJCALCPROBMC').status, 'implemented', 'registry: implemented');
});

// ---------------------------------------------------------------- PROJSETSCHED and the five selectors (PROJSETSCHEDCOST, COSTCENT, MAT, MATCENT, MATSET)
// Spider synthetic project (scripts/spider-synth.mjs, Mon 2024-01-01 08:00, calendar Mon-Fri 8-12 + 13-17): A 16 h, B 16 h, C 16 h, D 8 h; A>B, A>C, B>D, C>D.
// RES: B and C share the resource R2 (1 unit): B first (earlier code), C after it, 7 working days, finish Tue 2024-01-09 17:00.
// FREE: no resource; 5 working days, finish Fri 2024-01-05 17:00. With a limit of 500 in 2024-01-01 .. 2024-01-05 and B, C drawing 500 each at their start
// (Wed 2024-01-03), C jumps to the end of the period (Fri 2024-01-05): C Fri + Mon, D Tue 2024-01-09 17:00 = 7 working days.
const { build, act, link } = await import('./spider-synth.mjs');
const { spiderJsonToTables } = await import('../src/workspace/logic/spiderTsv.js');
const { mainTree, MAIN } = await import('../src/workspace/logic/structures.js');
const HEAD = 'SETFILEEXPIMP (TEXT : in, DATEORDER : MDY);\nCREATEPROJFILE ();\n';
const onR2 = (...codes) => ({ resources: [{ Code: 'R2', Name: 'Crew', Number: '1', Calen: 'CAL' }], assigns: codes.map(c => ({ OperCode: c, ResCode: 'R2', Number: '1', Load: '100' })) });
const synth = (res, net = { acts: [act('A', 16), act('B', 16), act('C', 16), act('D', 8)], links: [link('A', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'D')] }) => { // res: true = B and C on R2, or { resources, assigns }
  const sp = build({ ...net, over: res ? (res === true ? onR2('B', 'C') : res) : {} });
  const files = {}; for (const [n, x] of Object.entries(spiderJsonToTables(sp, 'MDY'))) files['in/syn_' + n + '.txt'] = [x.fields.join('\t'), ...x.rows.map(r => r.join('\t'))].join('\r\n') + '\r\n';
  return files;
};
const spSess = (res, patch, net) => { // the project is opened by the script; `patch` changes it (the Spider source stays)
  const s = createSession({ E, fs: memFs(synth(res, net)), now: () => Date.UTC(2024, 0, 3, 9, 0), user: 'ana' });
  s.run(HEAD); if (patch) { const st = s.state; st.project = patch(st.project); st.open[st.code].project = st.project; }
  return s;
};
const lim = (extra) => ({ id: 'L1', kind: 'funding', cumulative: false, periods: [{ from: '2024-01-01', to: '2024-01-05', cap: 500 }], ...extra });
const fundPatch = (P) => ({ ...P, ext: { ...(P.ext || {}), F18: { limits: [lim()] }, F32: { components: [
  { id: 'FX', code: 'FX', name: 'Fixed', basis: 'fixed', unitCost: 1, sched: true }, { id: 'OTH', code: 'OTH', name: 'Other', basis: 'fixed', unitCost: 1, sched: true }],
  entries: [{ id: 'E1', comp: 'FX', kind: 'activity', obj: 'B', fix: 500 }, { id: 'E2', comp: 'FX', kind: 'activity', obj: 'C', fix: 500 }],
  ...{} }, F58: { centres: [{ id: 'G1', code: 'CAPEX', name: 'Capex', members: [{ type: 'component', id: 'FX' }] }, { id: 'G2', code: 'OPEX', name: 'Opex', members: [{ type: 'component', id: 'OTH' }] },
    { id: 'G3', code: 'ALL', name: 'All', members: [], derived: [{ centre: 'G1', sign: 1 }, { centre: 'G2', sign: 1 }] }] } } });
const matPatch = (P) => ({ ...P, ext: { ...(P.ext || {}), F18: { limits: [lim({ id: 'L2', kind: 'material', mat: 'M1' })] }, F59: {
  materials: [{ id: 'M1', code: 'CEM', name: 'Cement' }, { id: 'M2', code: 'STL', name: 'Steel' }], sets: [{ id: 'S1', code: 'KIT', name: 'Kit', members: ['M1'] }, { id: 'S2', code: 'KIT2', name: 'Kit 2', members: ['M2'] }],
  centres: [{ id: 'G1', code: 'DEPOT', name: 'Depot', members: ['M1'] }, { id: 'G2', code: 'YARD', name: 'Yard', members: ['M2'] }],
  entries: [{ id: 'N1', mat: 'M1', kind: 'activity', obj: 'B', mode: 'fixed', qty: 500 }, { id: 'N2', mat: 'M1', kind: 'activity', obj: 'C', mode: 'fixed', qty: 500 }] } } });
const levelled = (s, script) => { const r = s.run(script + '\nPROJCALCSCHEDRES ();'); const x = rep(r, 'PROJCALCSCHEDRES'); return { r, x, run: s.state.plan && s.state.plan.run }; };
const msg = (r) => r.log.map(e => (e.message || '') + ' ' + (e.warnings || []).join(' ')).join(' | ');

await t('PROJSETSCHED: every key is checked, nothing is kept from a refused statement', () => {
  for (const [bad, re] of [['TYPE : BOGUS', /TYPE/], ['DIRFORW : MAYBE', /DIRFORW/], ['PRIORPHASE : 2', /PRIORPHASE/], ['WORKMINDUR : -1', /WORKMINDUR/], ['WORKMINDUR : abc', /WORKMINDUR/], ['COST : X', /COST/]]) {
    const s = spSess(true), r = s.run('PROJSETSCHED (TYPE : OPTIM, ' + bad + ');');
    ok(r.exit === 2 && re.test(msg(r)), 'refused: ' + bad);
    eq(s.state.sched, {}, '  and nothing of that statement is kept');
  }
  const s = spSess(true); const r = s.run('PROJSETSCHED (TYPE : PREVVER, PRIORPHASE : y, WORKMINDUR : 3);');
  eq([s.state.sched.TYPE, s.state.sched.PRIORPHASE, s.state.sched.WORKMINDUR], ['PREVVERSION', 'Y', 3], 'PREVVER (the spelling of the Spider text) is PREVVERSION, Y / N are upper case, WORKMINDUR is a number');
  ok(!/WORKMINDUR/.test(msg(r)), 'WORKMINDUR sets the F69 work-interruption option (parity/final: wave 1 engine, wave 2 script): kept, no warning about it');
  eq(entryOf('PROJSETSCHED').status, 'implemented', 'registry: implemented');
});

await t('PROJSETSCHED on the Spider profile: STANDARD, ADVANCED, OPTIM, OPTIMPLUS', () => {
  const a = levelled(spSess(true), '');
  eq([a.x.makespan, a.x.finish, a.run.links.map(l => l.pred + '>' + l.succ), a.run.options.variant], [7, '2024-01-09 17:00', ['B>C'], 'advance'], 'default: B first, 7 wd');
  const adv = levelled(spSess(true), 'PROJSETSCHED (TYPE : ADVANCED);');
  eq([adv.x.makespan, adv.run.options.variant], [7, 'advance'], 'ADVANCED runs the same kernel as STANDARD (the Advanced method is the same pass in this engine)');
  const opt = levelled(spSess(true), 'PROJSETSCHED (TYPE : OPTIM);');
  eq([opt.x.makespan, opt.run.options.variant, !!opt.run.picked], [7, 'best', true], 'OPTIM: the best of the priority variants');
  const plus = levelled(spSess(true), 'PROJSETSCHED (TYPE : OPTIMPLUS);');
  eq([plus.x.makespan, plus.run.options.variant], [7, 'optimise'], 'OPTIMPLUS: the variants plus the local search (ASSUMED reading of "Optimization+")');
});

await t('PROJSETSCHED: PRIORPHASE, PRIOROPER, MINPARALL, PREVVER reach the Spider levelling', () => {
  const phased = (P) => { // B in phase Ph1, C in phase Ph2 with priority 10 (higher goes first)
    const Q = { ...P, activities: P.activities.map(x => (x.id === 'B' ? { ...x, wbs: 'Ph1' } : x.id === 'C' ? { ...x, wbs: 'Ph2' } : x)) }, n = mainTree(Q).nodes.find(z => z.path === 'Ph2');
    return { ...Q, ext: { ...(Q.ext || {}), F21: { attrs: { [MAIN]: { [n.code]: { priority: 10 } } } } } };
  };
  const p = levelled(spSess(true, phased), 'PROJSETSCHED (PRIORPHASE : Y);');
  eq([p.run.links.map(l => l.pred + '>' + l.succ), p.x.makespan], [['C>B'], 7], 'PRIORPHASE : Y: the phase with priority 10 levels first, C before B, still 7 wd');
  const q = levelled(spSess(true, phased), 'PROJSETSCHED (PRIORPHASE : N);');
  eq(q.run.links.map(l => l.pred + '>' + l.succ), ['B>C'], 'PRIORPHASE : N: the phase priority is not used');
  const none = levelled(spSess(true), 'PROJSETSCHED (PRIORPHASE : Y);');
  ok(none.r.exit === 1 && /PRIORPHASE/.test(msg(none.r)) && none.run.links[0].pred === 'B', 'no phase has a priority: the run says so and levels as usual');
  const op = levelled(spSess(true), 'PROJSETSCHED (PRIOROPER : Y, MINPARALL : Y);');
  eq([op.run.options.priorityModel, op.run.options.minimizeParallel], [{ first: true }, undefined], 'PRIOROPER : Y is priorityModel.first (as the F18 box); MINPARALL : Y does not sequence work (probes RSC09 Y and RSC23 N both run variable work in parallel)');
  ok(op.r.exit === 1 && /MINPARALL : Y is not applied/.test(msg(op.r)) && /F18/.test(msg(op.r)), 'MINPARALL : Y on the Spider profile: the run says it is not applied and names the F18 option');
  // PREVVER: the order of the previous levelling is kept, although the options now say B first
  const s = spSess(true, phased);
  s.run('PROJSETSCHED (PRIORPHASE : Y);\nPROJCALCSCHEDRES ();');
  const pv = levelled(s, 'PROJSETSCHED (TYPE : PREVVER, PRIORPHASE : N);');
  eq([pv.run.links.map(l => l.pred + '>' + l.succ), pv.x.makespan, pv.r.exit], [['C>B'], 7, 0], 'PREVVER starts from the previous levelling: C stays before B');
  const first = levelled(spSess(true), 'PROJSETSCHED (TYPE : PREVVER);');
  ok(first.r.exit === 2 && /earlier PROJCALCSCHEDRES/.test(msg(first.r)), 'PREVVER without an earlier PROJCALCSCHEDRES: an error, not a silent standard run');
  const cold = levelled(spSess(true), 'PROJSETSCHED (PRIORPHASE : Y, ORDERASC : N, PRIOR : AsapFin);');
  ok(cold.r.exit === 1 && cold.run.options.field === 'asapFinish' && cold.run.options.direction === 'desc', 'PRIOR and ORDERASC still choose the sort field and direction');
});

// Spider probe catalogue (spider_probes.json): RSC03 default PRIOR = AlapStart ascending; RSC31 PRIOROPER=N ignores the Prior column.
await t('PROJSETSCHED: PRIOR defaults to AlapStart (RSC03), PRIOROPER : N ignores the Prior column (RSC31)', () => {
  // E 8 h > C 8 h > D 40 h and a free B of 24 h; B and C share R2. Early start puts B (0 h) before C (8 h), late start puts C (feeds the 40 h D) before B.
  const net = { acts: [act('E', 8), act('C', 8), act('D', 40), act('B', 24)], links: [link('E', 'C'), link('C', 'D')] };
  const lv = (script) => levelled(spSess(true, null, net), script);
  const d = lv(''), al = lv('PROJSETSCHED (PRIOR : AlapStart);'), st = lv('PROJSETSCHED (PRIOR : Start);');
  eq([d.run.options.field, d.run.links.map(l => l.pred + '>' + l.succ), d.x.finish], ['alapStart', ['C>B'], '2024-01-09 17:00'], 'no PRIOR: AlapStart ascending, C before B, finish 2024-01-09 17:00');
  eq([al.run.links.map(l => l.pred + '>' + l.succ), al.x.finish], [['C>B'], '2024-01-09 17:00'], 'PRIOR : AlapStart is the same run as no PRIOR');
  eq([st.run.links.map(l => l.pred + '>' + l.succ), st.x.finish], [['B>C'], '2024-01-11 17:00'], 'PRIOR : Start (early start first) is a different order: B before C, finish 2024-01-11 17:00');
  // A (Prior 1) and B (Prior 10), independent, both on R2, same dates: the Prior column decides unless PRIOROPER : N
  const pri = { acts: [act('A', 16, { Prior: '1' }), act('B', 16, { Prior: '10' })] }, pl = (script) => levelled(spSess(onR2('A', 'B'), null, pri), script);
  eq([pl('').run.links.map(l => l.pred + '>' + l.succ), pl('PROJSETSCHED (PRIOROPER : Y);').run.links.map(l => l.pred + '>' + l.succ)], [['B>A'], ['B>A']], 'Prior 10 before Prior 1, with PRIOROPER : Y and without the key');
  const off = pl('PROJSETSCHED (PRIOROPER : N);');
  eq([off.run.links.map(l => l.pred + '>' + l.succ), off.run.options.ignorePrior, off.r.exit], [['A>B'], true, 0], 'PRIOROPER : N: the Prior column is ignored, A first (probe RSC31)');
  // P (4 h) > A (8 h, Prior 9); B (8 h) free; A and B share R2; Start field: B first. PRIOROPER Y = `first` (the F18 box, harness-proved on Bridge / RSC02 / RSC30): A's propagated Prior outranks the field
  const fst = { acts: [act('P', 4), act('A', 8, { Prior: '9' }), act('B', 8)], links: [link('P', 'A')] }, fl = (script) => levelled(spSess(onR2('A', 'B'), null, fst), script), ord = (r) => r.run.links.map(l => l.pred + '>' + l.succ);
  const y = fl('PROJSETSCHED (PRIOR : Start, PRIOROPER : Y);'), n = fl('PROJSETSCHED (PRIOR : Start, PRIOROPER : N);');
  eq([ord(fl('PROJSETSCHED (PRIOR : Start);')), ord(y), ord(n)], [['B>A'], ['A>B'], ['B>A']], 'PRIOROPER : Y puts A (inherited Prior 9) ahead of the Start field, absent key and N keep B first');
  eq([y.run.options.priorityModel, rcsLevelExtras({ priorFirst: true }).priorityModel.first, rcsLevelExtras({ priorFirst: true, ignorePrior: true }).priorityModel.first], [{ first: true }, true, undefined], 'script PRIOROPER : Y and the F18 Y box give the same priority model; the F18 N box beats Y');
});

await t('PROJSETSCHED TYPE : PREVVER names the preceding version with PROJSETPRECPROJ', () => {
  const phased = (P) => { // C in phase Ph2 with priority 10: PRIORPHASE : Y levels C before B
    const Q = { ...P, activities: P.activities.map(x => (x.id === 'B' ? { ...x, wbs: 'Ph1' } : x.id === 'C' ? { ...x, wbs: 'Ph2' } : x)) }, n = mainTree(Q).nodes.find(z => z.path === 'Ph2');
    return { ...Q, ext: { ...(Q.ext || {}), F21: { attrs: { [MAIN]: { [n.code]: { priority: 10 } } } } } };
  };
  const s = spSess(true, phased);
  s.run('PROJSETSCHED (PRIORPHASE : Y);\nPROJCALCSCHEDRES ();\nPROJSAVEAS (SYN, 1, storage);\nPROJSETSCHED (PRIORPHASE : N);\nPROJCALCSCHEDRES ();');
  eq(s.state.plan.run.links.map(l => l.pred + '>' + l.succ), ['B>C'], 'set-up: the latest run in the session is B>C, the saved version SYN 1 holds C>B');
  const pv = levelled(s, 'PROJSETSCHED (TYPE : PREVVER);\nPROJSETPRECPROJ (SYN, 1, storage);');
  eq([pv.run.links.map(l => l.pred + '>' + l.succ), pv.r.exit], [['C>B'], 0], 'the order comes from the saved version named by PROJSETPRECPROJ (C>B), not from the latest run of the session (B>C)');
  const bare = levelled(spSess(true), 'PROJSETSCHED (TYPE : PREVVER);');
  ok(bare.r.exit === 2 && /PROJSETPRECPROJ/.test(msg(bare.r)), 'PREVVER with no preceding version: an error that names PROJSETPRECPROJ');
  const gone = spSess(true).run('PROJSETPRECPROJ (NOPE, 1, storage);');
  ok(gone.exit === 2 && /NOPE/.test(msg(gone)), 'PROJSETPRECPROJ names a version that was not saved: an error');
  const fresh = spSess(true); fresh.run('PROJSAVEAS (SYN, 1, storage);');
  const nl = levelled(fresh, 'PROJSETSCHED (TYPE : PREVVER);\nPROJSETPRECPROJ (SYN, 1, storage);');
  ok(nl.r.exit === 1 && /default options/.test(msg(nl.r)) && nl.run, 'a version saved before any levelling is levelled with the default options, and the run says so (ASSUMED)');
  eq(entryOf('PROJSETPRECPROJ').status, 'implemented', 'registry: PROJSETPRECPROJ implemented');
});

await t('PROJSETSCHED : TOTALCOST switches the funding limits on; OPTIMPLUS keeps the limits', () => {
  const lv = (script) => levelled(spSess(false, fundPatch), script);
  const tc = lv('PROJSETSCHED (TOTALCOST : Y, COST : N);');
  eq([tc.x.makespan, tc.r.exit], [7, 0], 'TOTALCOST : Y applies the funding limit although COST is N, and needs no warning');
  eq(lv('PROJSETSCHED (TOTALCOST : N, COST : N);').x.makespan, 5, 'TOTALCOST : N and COST : N: no funding limit');
  for (const ty of ['STANDARD', 'OPTIM', 'OPTIMPLUS']) { const x = lv('PROJSETSCHED (TYPE : ' + ty + ');'); eq([x.x.makespan, x.x.finish], [7, '2024-01-09 17:00'], ty + ': the funding limit holds, 7 wd'); }
});

await t('after PROJCALCSCHEDRES the EVA by cost component, the payment phases and the monitor table still read the CPM', () => {
  const eva = sess(chain({ dataDate: 7 })).s.run('PROJCALCSCHEDRES ();\nPROJSETCOST (TYPEEVA : COST, CODEEVA : RES);\nPROJCALCEVA ();');
  eq([eva.exit < 2, (rep(eva, 'PROJCALCEVA') || { eva: {} }).eva.bac], [true, 4000], 'PROJCALCEVA with a cost component after PROJCALCSCHEDRES: BAC 4000');
  const pay = sess(payProject(NOADV)), pr = pay.s.run('PROJCALCSCHEDRES ();\nPROJCREATEPAYMENTPHASE (1, 2, struct_main);');
  eq([pr.exit, pay.s.state.project.activities.filter(a => a.wbs === 'Payment').map(a => a.id)], [0, ['PAY1', 'PAY2']], 'PROJCREATEPAYMENTPHASE after PROJCALCSCHEDRES creates PAY1 and PAY2');
  eq(sess(chain()).s.run('PROJCALCSCHEDRES ();\nPROJMONITORINCLUDE ();').exit, 0, 'PROJMONITORINCLUDE after PROJCALCSCHEDRES runs');
});

await t('PROJSETPROP DIRFIN as a date is the target finish of PROJCALCPROB', () => {
  // all-day calendar from 2024-07-15: 29/07/2024 is day 14, the 15th working day, the same target as DIRFIN : 15 (triangle 8 / 12 / 20: P = 1 - 5^2 / (12 x 8) = 0.7396)
  const run = (dirfin) => rep(sess(riskOne({ deadlineWd: null })).s.run('PROJSETPROP (DIRFIN : ' + dirfin + ');\nPROJSETRISK (MODEL : tri);\nPROJCALCPROB ();'), 'PROJCALCPROB').prob.finish;
  for (const d of ['15', '29/07/2024', '29/07/2024 17:00:00']) { const f = run(d); eq(f.deadline, 15, 'DIRFIN : ' + d + ' is a target of 15 working days'); near(f.deadlineProb, 73.96, 'the probability of the target', 0.01); }
  const late = sess(riskOne({ deadlineWd: null })).s.run('PROJSETPROP (DIRFIN : 29/07/2024);\nPROJCALCPROBMC ();');
  eq(rep(late, 'PROJCALCPROBMC').probMc.deadline, 15, 'PROJCALCPROBMC reads the same target');
});

await t('PROJSETSCHED on the day grid: what the engine has runs, what it has not is an error or a warning', () => {
  const day = (script) => { const { s } = sess(chain()); const r = s.run(script + '\nPROJCALCSCHEDRES ();'); return { r, x: rep(r, 'PROJCALCSCHEDRES') }; };
  eq([day('PROJSETSCHED (TYPE : STANDARD);').r.exit, day('PROJSETSCHED (TYPE : OPTIM);').r.exit, day('PROJSETSCHED (TYPE : OPTIMPLUS);').r.exit], [0, 0, 0], 'STANDARD, OPTIM (memetic) and OPTIMPLUS (memetic, four times the iterations: ASSUMED) run');
  for (const ty of ['ADVANCED', 'PREVVER']) { const r = day('PROJSETSCHED (TYPE : ' + ty + ');').r; ok(r.exit === 2 && /Spider/.test(msg(r)), ty + ': an error that names the Spider profile, not a silent standard run'); }
  const w = day('PROJSETSCHED (MINPARALL : Y, PRIORPHASE : Y, PRIOROPER : Y);').r;
  ok(w.exit === 1 && /MINPARALL/.test(msg(w)) && /PRIORPHASE/.test(msg(w)) && /PRIOROPER/.test(msg(w)), 'MINPARALL, PRIORPHASE, PRIOROPER are Spider-profile options: kept, and the run says they are not applied');
  const k = day('PROJSETSCHED (SPLITDIS : Y, WORKMINDUR : 4, IGNFACTLINK : Y, PRIORPOOL : P1);').r;
  ok(k.exit === 1 && !/SPLITDIS|WORKMINDUR/.test(msg(k)) && /IGNFACTLINK/.test(msg(k)) && /PRIORPOOL/.test(msg(k)), 'SPLITDIS / WORKMINDUR set the F69 option; the switches without an engine behind them are named, not hidden in a note');
  const off = day('PROJSETSCHED (SPLITDIS : N, WORKMINDUR : 0, DETAIL : N);').r;
  eq(off.exit, 0, 'the same keys switched off change nothing and need no warning');
});

await t('PROJSETSCHEDCOST / COSTCENT / COST : N - funding limits (F18) with the cost components of the levelling', () => {
  const base = levelled(spSess(false), '').x;
  eq([base.makespan, base.finish], [5, '2024-01-05 17:00'], 'no limit: 5 wd');
  const lv = (script) => levelled(spSess(false, fundPatch), script);
  const a = lv('');
  eq([a.x.makespan, a.x.finish, a.run.options.limits.length], [7, '2024-01-09 17:00', 1], 'limit 500, B and C draw 500 each: C waits for the end of the period, 7 wd');
  eq(lv('PROJSETSCHED (COST : N);').x.makespan, 5, 'COST : N: the funding limit is not part of the levelling');
  const sel = lv('PROJSETSCHEDCOST (OTH);');
  eq([sel.x.makespan, sel.r.exit], [5, 0], 'PROJSETSCHEDCOST (OTH): only OTH counts, B and C draw nothing, no delay');
  const sel2 = lv('PROJSETSCHEDCOST (OTH);\nPROJSETSCHEDCOST (FX);');
  eq(sel2.x.makespan, 7, 'PROJSETSCHEDCOST (FX) after it: FX counts again');
  eq(lv('PROJSETSCHEDCOSTCENT (OPEX);').x.makespan, 5, 'PROJSETSCHEDCOSTCENT (OPEX): the centre holds the component OTH only, no delay');
  eq(lv('PROJSETSCHEDCOSTCENT (CAPEX);').x.makespan, 7, 'PROJSETSCHEDCOSTCENT (CAPEX) holds FX: delay');
  eq(lv('PROJSETSCHEDCOSTCENT (ALL);').x.makespan, 7, 'a derived centre (ALL = CAPEX + OPEX) counts its parts');
  const s = spSess(false, fundPatch); s.run('PROJSETSCHEDCOST (OTH);');
  eq(s.state.project.ext.F32.components.map(c => [c.id, c.sched]), [['FX', false], ['OTH', true]], 'the selection is the use-in-scheduling flag of the F32 components (it is saved with the project)');
  for (const bad of ['PROJSETSCHEDCOST (NOPE);', 'PROJSETSCHEDCOSTCENT (NOPE);']) { const r = spSess(false, fundPatch).run(bad); ok(r.exit === 2 && /NOPE/.test(msg(r)), 'refused: ' + bad); }
  for (const c of ['PROJSETSCHEDCOST', 'PROJSETSCHEDCOSTCENT']) eq(entryOf(c).status, 'implemented', 'registry: ' + c + ' implemented');
});

await t('PROJSETSCHEDMAT / MATCENT / MATSET - material limits (F18) with the selected materials of the levelling', () => {
  const lv = (script) => levelled(spSess(false, matPatch), script);
  eq(lv('').x.makespan, 7, 'limit 500 of cement, B and C use 500 each: 7 wd');
  eq(lv('PROJSETSCHED (MAT : N);').x.makespan, 5, 'MAT : N: material limits are not part of the levelling');
  eq([lv('PROJSETSCHEDMAT (STL);').x.makespan, lv('PROJSETSCHEDMAT (CEM);').x.makespan], [5, 7], 'PROJSETSCHEDMAT: only a selected material limits (STL: no, CEM: yes)');
  eq([lv('PROJSETSCHEDMATSET (KIT2);').x.makespan, lv('PROJSETSCHEDMATSET (KIT);').x.makespan], [5, 7], 'PROJSETSCHEDMATSET: the materials of the set');
  eq([lv('PROJSETSCHEDMATCENT (YARD);').x.makespan, lv('PROJSETSCHEDMATCENT (DEPOT);').x.makespan], [5, 7], 'PROJSETSCHEDMATCENT: the materials of the centre');
  for (const bad of ['PROJSETSCHEDMAT (NOPE);', 'PROJSETSCHEDMATSET (NOPE);', 'PROJSETSCHEDMATCENT (NOPE);']) { const r = spSess(false, matPatch).run(bad); ok(r.exit === 2 && /NOPE/.test(msg(r)), 'refused: ' + bad); }
  for (const c of ['PROJSETSCHEDMAT', 'PROJSETSCHEDMATSET', 'PROJSETSCHEDMATCENT']) eq(entryOf(c).status, 'implemented', 'registry: ' + c + ' implemented');
});

await t('F18 limits on the day grid: named as not applied', () => {
  const { s } = sess(chain({ ext: { F18: { limits: [lim()] } } })), r = s.run('PROJCALCSCHEDRES ();');
  ok(r.exit === 1 && /Spider profile/.test(msg(r)), 'the day-grid levelling has no funding / material limit: the run says so');
});

// ---------------------------------------------------------------- optional real-export gate (the owner's Spider RSC exports, keys spider-rsc-*; SKIPs without)
// No claim of "same as Spider" is made here: a Spider RSC export does not say which method and options made it. The gate checks that the script commands run on a real
// export and that PREVVER starts from the previous levelling and reproduces its finish; the finish of the export is printed for the owner to compare.
console.log('real-export gate (AIRL_SPIDER_DIR, keys spider-rsc-*)');
{
  const { existsSync, readFileSync } = await import('node:fs');
  const { spiderRscFixture, SPIDER_RSC_KEYS } = await import('./fixtures.mjs');
  const SP = await import('../src/io/spider.js');
  const found = SPIDER_RSC_KEYS.map(k => [k, spiderRscFixture(k)]).filter(([, f]) => existsSync(f));
  if (!found.length) console.log('  - SKIP: no Spider RSC exports (set AIRL_SPIDER_DIR and map spider-rsc-a ... in scripts/fixtures.local.json or AIRL_SPIDER_MAP)');
  for (const [key, file] of found) {
    await t(key + ': PROJSETSCHED STANDARD, then PREVVER, on the real export', () => {
      const spj = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')), { project } = SP.spiderToProject(spj);
      const s = createSession({ E, fs: memFs(), now: () => Date.UTC(2024, 0, 3, 9, 0), user: 'ana', project, code: 'X', ver: '1' });
      const r = s.run(['PROJSETSCHED (TYPE : STANDARD);', 'PROJCALCSCHEDRES ();', 'PROJSETSCHED (TYPE : PREVVER);', 'PROJCALCSCHEDRES ();'].join(String.fromCharCode(10)));
      const [a, b] = r.reports.filter(x => x.command === 'PROJCALCSCHEDRES');
      ok(r.exit < 2 && a && b, 'both levellings ran [' + r.log.filter(e => e.status === 'error').map(e => e.message).join(' / ') + ']');
      if (a && b) { eq(b.finish, a.finish, 'PREVVER reproduces the finish of the previous levelling'); console.log('      finish ' + a.finish + ' (' + a.makespan + ' wd); the export holds ' + ((spj.obsCont || [])[0] || {}).AsapFin + ' (method and options of the export are not recorded)'); }
    });
  }
}

// ---------------------------------------------------------------- PROJMONITORDISTRIBUTE / CONSOLIDATE (FILES, JSON): one performance input file per phase manager, merged back with a conflict report
await t('PROJMONITORDISTRIBUTEFILES / CONSOLIDATEFILES: a file per phase manager, the returns merged, conflicts and refusals reported', () => {
  const proj = upd(chain(), 'D', { wbs: 'Fit' }), INC = 'PROJMONITORINCLUDE (START : 15/07/2024, FINISH : 22/07/2024);\n'; // table: A (0-5), B (5-9), D (0-5); C starts on day 9, after the period
  const { fs, s } = sess(proj, { code: 'P' });
  const r = s.run(INC + 'SETFILEEXPIMP (MONITOR : out/);\nPROJMONITORDISTRIBUTEFILES ();');
  eq([r.exit, fs.list().filter(f => f.startsWith('out/'))], [0, ['out/P_M1_Build_monit.txt', 'out/P_M2_Fit_monit.txt']], 'one text file per phase manager: Build is M1, Fit is M2');
  eq(fs.text('out/P_M1_Build_monit.txt').split('\r\n').filter(Boolean), ['Level\tCode\tName\tVolPlan\tVolDone\tVolRest\tDurDone\tDurRest\tFin', '1\tA\tAct A\t5\t0\t5\t0\t5\t2024-07-19', '1\tB\tAct B\t4\t0\t4\t0\t4\t2024-07-23'], 'M1 holds only its phase: A and B, with the Spider columns');
  eq(fs.text('out/P_M2_Fit_monit.txt').split('\r\n').filter(Boolean).slice(1), ['1\tD\tAct D\t5\t0\t5\t0\t5\t2024-07-19'], 'M2 holds D');
  const fill = (path, edit) => fs.writeFile(path, fs.text(path).split('\r\n').map(l => { const c = l.split('\t'); return c[1] && edit[c[1]] ? (c[4] = edit[c[1]], c.join('\t')) : l; }).join('\r\n'));
  fill('out/P_M1_Build_monit.txt', { A: 5, B: 2 }); fill('out/P_M2_Fit_monit.txt', { D: 2 });
  const c = s.run('SETFILEEXPIMP (MONITOR : out/);\nPROJMONITORCONSOLIDATEFILES ();\nPROJMONITORAPPLY ();'), cons = rep(c, 'PROJMONITORCONSOLIDATEFILES').consolidate;
  eq([c.exit, cons.files, cons.rows, cons.refused.length, cons.conflicts.length], [0, 2, 3, 0, 0], 'two files, three rows merged, nothing refused, no conflict');
  const a = (id) => s.state.project.activities.find(x => x.id === id);
  eq([a('A').status, a('B').status, a('B').remain, a('D').status, a('D').remain], ['Complete', 'Active', 2, 'Active', 3], 'applied through PROJMONITORAPPLY: A done, B 2 of 4 = 2 wd left, D 2 of 5 = 3 wd left');
  // a second return of the Build phase that disagrees on A, a row of another phase, an unknown activity and a bad volume
  fs.writeFile('out/P_M1_Zcopy_monit.txt', fs.text('out/P_M1_Build_monit.txt').split('\r\n').map(l => { const c = l.split('\t'); if (c[1] === 'A') c[4] = '3'; return c.join('\t'); }).join('\r\n') + '1\tD\tAct D\t5\t1\t4\t0\t5\t2024-07-19\r\n1\tZ9\tNo such\t5\t1\t4\t0\t5\t2024-07-19\r\n1\tB\tAct B\t4\tx\t4\t0\t4\t2024-07-23\r\n');
  const d = s.run('SETFILEEXPIMP (MONITOR : out/);\nPROJMONITORCONSOLIDATEFILES ();'), k = d.reports.filter(y => y.command === 'PROJMONITORCONSOLIDATEFILES').pop().consolidate; // the session keeps the reports of its earlier runs
  eq([d.exit, k.files, k.rows], [1, 3, 3], 'three files now, still three rows; the run warns (exit 1)');
  eq(k.conflicts.map(x => [x.code, x.kept, x.dropped]), [['A', 'P_M1_Build_monit.txt', 'P_M1_Zcopy_monit.txt']], 'A returned twice with different figures: the first file is kept, the conflict is named');
  eq(k.refused.map(x => x.code + ':' + x.reason.split(' ')[0]), ['D:outside', 'Z9:unknown', 'B:VolDone'], 'a row outside the phase of M1, an unknown activity and a non-numeric VolDone are refused and reported');
  ok(/outside the phase/.test(msg(d)) && /conflict/.test(msg(d)), 'the log carries both');
});

await t('PROJMONITORDISTRIBUTEJSON / CONSOLIDATEJSON and the bare commands; a manager with no return is named', () => {
  const proj = upd(chain(), 'D', { wbs: 'Fit' }), INC = 'PROJMONITORINCLUDE (START : 15/07/2024, FINISH : 22/07/2024);\n';
  const { fs, s } = sess(proj, { code: 'P' });
  eq(s.run(INC + 'SETFILEEXPIMP (MONITOR : js/);\nPROJMONITORDISTRIBUTEJSON ();').exit, 0, 'DISTRIBUTEJSON runs');
  const j = JSON.parse(fs.text('js/P_M2_Fit_monit.json'));
  eq([fs.list().filter(f => f.startsWith('js/')).length, j.manager, j.period, j.rows.map(x => [x.code, x.volPlan, x.volDone])], [2, { id: 'M2', phase: 'Fit' }, { from: '2024-07-15', to: '2024-07-22' }, [['D', 5, 0]]], 'a JSON file per manager with its period and rows');
  const m1 = JSON.parse(fs.text('js/P_M1_Build_monit.json')); m1.rows.find(x => x.code === 'B').volDone = 2; fs.writeFile('js/P_M1_Build_monit.json', JSON.stringify(m1));
  // only the Build return comes back: a new session on a file system that holds just that file
  const only = memFs({ 'js/P_M1_Build_monit.json': fs.text('js/P_M1_Build_monit.json') }), s2 = sess(proj, { code: 'P', fs: only }).s;
  const c = s2.run(INC + 'SETFILEEXPIMP (MONITOR : js/);\nPROJMONITORCONSOLIDATEJSON ();\nPROJMONITORAPPLY ();'), k = rep(c, 'PROJMONITORCONSOLIDATEJSON').consolidate;
  eq([c.exit, k.files, k.rows, k.missing], [1, 1, 2, ['M2 (Fit)']], 'one file back: the missing manager is named in a warning');
  eq(s2.state.project.activities.find(x => x.id === 'B').remain, 2, 'B 2 of 4 applied from the JSON return');
  // the bare command writes the text files (ASSUMED: the document form is not produced by the session)
  const b = sess(proj, { code: 'P' }); b.s.run(INC + 'SETFILEEXPIMP (MONITOR : t/);\nPROJMONITORDISTRIBUTE ();');
  eq(b.fs.list(), ['t/P_M1_Build_monit.txt', 't/P_M2_Fit_monit.txt'], 'PROJMONITORDISTRIBUTE writes the text files');
  eq(sess(proj).s.run('SETFILEEXPIMP (MONITOR : nothing/);\nPROJMONITORCONSOLIDATE ();').exit, 2, 'CONSOLIDATE with no returned file is an error');
  eq(['PROJMONITORDISTRIBUTE', 'PROJMONITORDISTRIBUTEFILES', 'PROJMONITORDISTRIBUTEJSON', 'PROJMONITORCONSOLIDATE', 'PROJMONITORCONSOLIDATEFILES', 'PROJMONITORCONSOLIDATEJSON'].map(n => entryOf(n).status), Array(6).fill('implemented'), 'the registry lists all six as implemented');
});

// ---------------------------------------------------------------- end
console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
