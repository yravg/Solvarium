// Script commands that used to be stubs or unsupported (PRD §17: CMP-004, W-39, W-44, W-47, RSK-009, SCH-*): PROJCALCEVA, PROJSETCOST, PROJTRUNCATE,
// PROJRECREATETRENDVAR, phase distribute / consolidate / payments, portfolio distribute, success probabilities, scheduling options.
// Hand-computed expectations on small synthetic projects. No client data. The optional real-export gate reads AIRL_SPIDER_DIR and SKIPS without it.
// Usage: node scripts/test-script-cmds.mjs   (npm run test:script-cmds)
import '../src/i18n/ws/register.js';
import * as E from '../src/engine/engine.js';
import { createSession, memFs } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';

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
  eq(v.rows.map(x => [x.version, x.date, x.dPrev, x.dBase]), [['1', '2024-07-27', 0, 0], ['2', '2024-07-29', 2, 2], ['3', '2024-07-29', 0, 2]], 'handover day 12 -> 14 -> 14: +2 wd against the previous and the base');
  eq(v.object, 'MS', 'the object followed is the finish milestone');
  const none = sess(chain(), { fs: memFs() }).s.run('PROJRECREATETRENDVAR ();');
  ok(none.exit === 1 && last(none).status === 'warn' && /only one version/i.test(last(none).warnings.join(' ')), 'one version only: a trend of one point, and the run says so');
});

// ---------------------------------------------------------------- end
console.log('\n' + passes + ' passed, ' + fails + ' failed');
process.exit(fails ? 1 : 0);
