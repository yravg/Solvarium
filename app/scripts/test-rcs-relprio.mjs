// Relative priority in the Spider RCS (PRD 6.9 "Relative priority does not propagate, is always observed, and can interrupt interruptible activities"; gap RCS-002 / ACT-002).
// Source of the value: the Spider export column f_PriorRelative (PRD 5.3 entity catalogue, Spider-Probes-Catalogue field list). Chain under test:
//   export column -> spiderSource (full and reduced) -> priorityModel.relativeValues -> levelRun (always, no option: PRD 6.9 "always observed") -> -> priorityModel.relative -> spiderRsc serial list
// Hand calculation (synthetic Spider JSON, scripts/spider-synth.mjs: Monday 2024-01-01, CAL = Mon-Fri 08-12 + 13-17, RX capacity 1 shared by A and D):
//   A 8 h, no predecessor, early start Mon 08:00.  P 4 h -> D 8 h: D logic start Mon 13:00.
//   Default (field = least float / AlapFin, F163): D Mon 13:00 > Tue 12:00, A after it (Tue 13:00 > Wed 12:00); with field = early start the old order was A first.
//   D relative 1 (outranks the field): D first from Mon 13:00, 8 h = 4 h Mon + 4 h Tue -> Mon 13:00 > Tue 12:00; A needs 8 h and cannot run into D, so it starts
//   at D's finish Tue 12:00 -> rolls to Tue 13:00 -> Tue 13:00 > Wed 12:00.  P stays Mon 08:00 > 12:00 (the value is not propagated to predecessors).
// ASSUMED (no Spider export in hand carries a non-empty f_PriorRelative; every probe has it empty): the value is a number, higher first, negative allowed, and
//   the sign and the ordering (a leading key before the priority field) are this app's reading. "Can interrupt interruptible activities" is not modelled (the leveller places an interruptible activity at its own turn).
//
// Usage: node scripts/test-rcs-relprio.mjs
import { existsSync, readFileSync } from 'node:fs';
import * as SP from '../src/io/spider.js';
import { build, act, link, iso } from './spider-synth.mjs';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.js';
import { loadKit } from './agent-harness.mjs';
import { relativeValues } from '../src/workspace/logic/priorityModel.js';
import { RCS_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import { startLevel } from '../src/workspace/logic/levelRun.js';
import { SPIDER_KEYS, spiderFixture } from './fixtures.mjs';

const kit = await loadKit();
const headless = (project, o) => {
  const app = kit.makeApp(project, o);
  for (const [k, f] of Object.entries(workspaceActions)) app[k] = f.bind(app);
  app.snapUndo = function (label) { this._undo = { label, project: this.project, baseline: this.baseline, leveled: this.leveled, before: this.span(this.curSchedule()) }; };
  return { app, api: makeApi(app) };
};
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' });
const asg = (op, rc) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100' });
const json = (rel = {}) => build({ acts: [act('A', 8, rel.A ? { f_PriorRelative: rel.A } : {}), act('P', 4), act('D', 8, rel.D ? { f_PriorRelative: rel.D } : {})], links: [link('P', 'D')],
  over: { resources: [res('RX', 1)], assigns: [asg('A', 'RX'), asg('D', 'RX')] } });
const proj = (rel) => SP.spiderToProject(json(rel)).project;
const levelAsync = (project, rcs) => new Promise((res) => { const h = headless(project, { custom: true }); startLevel(h.api, rcs, { onDone: (r) => res({ h, r, run: h.app.spiderRunOf(h.app.leveled) }) }); });
const levelWith = (project, rcs) => { const h = headless(project, { custom: true }); let r = null; startLevel(h.api, rcs, { onDone: (x) => { r = x; } }); return { h, r, run: h.app.spiderRunOf(h.app.leveled) }; };
const sfl = (run, c) => iso(run.rows.get(c).S) + ' > ' + iso(run.rows.get(c).F);
const allSF = (run) => JSON.stringify([...run.rows.values()].map(r => [r.S, r.F]));
const DEFAULT = '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-02 08:00 > 2024-01-02 17:00';
const D_FIRST = '2024-01-01 13:00 > 2024-01-02 12:00 | 2024-01-02 13:00 > 2024-01-03 12:00';
const AD = (run) => sfl(run, 'A') + ' | ' + sfl(run, 'D');
const DA = (run) => sfl(run, 'D') + ' | ' + sfl(run, 'A');

await t('import: f_PriorRelative is kept in the Spider source, full and reduced (it was dropped before)', () => {
  const full = proj({ D: '1' }), rowOf = (p, c) => p.spiderSource.activities.find(a => String(a.Code) === c);
  eq(rowOf(full, 'D').f_PriorRelative, '1', 'full source keeps the column');
  eq(rowOf(full, 'A').f_PriorRelative, undefined, 'an empty cell is not stored');
  const logic = SP.reduceSpiderSource(json({ D: '1' }), { soft: 0 });
  eq([logic.kept, logic.activities.find(a => a.Code === 'D').f_PriorRelative], ['logic', '1'], 'the reduced (logic) source keeps it too: the leveller reads it from there');
});

await t('relativeValues: nonzero numbers only, per activity, null when none', () => {
  eq(relativeValues(proj({ D: '1' })), { D: 1 }, 'D = 1');
  eq(relativeValues(proj({ D: '2.5', A: '-1' })), { A: -1, D: 2.5 }, 'a decimal and a negative value');
  eq(relativeValues(proj({ D: '0', A: 'x' })), null, 'zero and text are no priority');
  eq(relativeValues(proj({})), null, 'no column: null');
  const day = { activities: [{ id: 'A', relPriority: 3 }, { id: 'B' }] };
  eq(relativeValues(day), { A: 3 }, 'a day-grid activity relPriority (engineOptions.js priorityModel.relative) is read the same way');
});

await t('levelling: a file with f_PriorRelative levels D first with no option (hand-computed); no value or all-zero = the old plan byte for byte', () => {
  const O = { method: 'standard' }, absent = levelWith(proj({}), O), on = levelWith(proj({ D: '1' }), O);
  eq(DA(absent.run), D_FIRST, 'default (least float): D first, A after');
  eq(DA(on.run), D_FIRST, 'D outranks the field (Mon 13:00 > Tue 12:00), A after it (Tue 13:00 > Wed 12:00)');
  eq(sfl(on.run, 'P'), '2024-01-01 08:00 > 2024-01-01 12:00', 'P (predecessor of D) is not pulled: it does not propagate');
  eq(allSF(levelWith(proj({ D: '0' }), O).run), allSF(absent.run), 'value 0: unchanged');
  eq(DA(levelWith(proj({ A: '-1' }), O).run), D_FIRST, 'a negative value ranks after the unvalued activity: A -1 puts D first');
  eq(AD(levelWith(proj({ D: '1', A: '2' }), O).run), DEFAULT, 'the higher value wins: A 2 over D 1');
  const adv = levelWith(proj({ D: '1' }), { method: 'advanced' });
  eq(DA(adv.run), D_FIRST, 'the Advanced method honours it too');
});

await t('record: kept with the version, travels with effective priority, re-run repeats it', () => {
  const O = { method: 'standard' }, on = levelWith(proj({ D: '1' }), O);
  eq(on.h.app.calcState().level.priorityModel, { relative: { D: 1 }, effective: false }, 'kept with the version record (engine form; effective is explicit, the engine default is ON)');
  on.h.app.spiderLevelRun({}); eq(DA(on.h.app.spiderRunOf(on.h.app.leveled)), D_FIRST, 're-run from the saved record repeats it');
  eq(levelWith(proj({}), O).h.app.calcState().level.priorityModel, { effective: false }, 'a project with no value saves only the explicit effective flag');
  eq(levelWith(proj({ D: '1' }), { ...O, effectivePriority: true }).h.app.calcState().level.priorityModel, { relative: { D: 1 }, effective: true }, 'effective + relative travel together');
  const h = headless(proj({ D: '1' }), { custom: true }); startLevel(h.api, O, {}); eq(DA(h.app.spiderRunOf(h.app.leveled)), D_FIRST, 'every run takes it, there is no option to clear');
});

await t('RCS_SUPPORT flag is yes; Optimization / Optimization Plus (best of variants) keep the model, the known limit is pinned', async () => {
  eq(RCS_SUPPORT.relativePriority, 'yes', 'flag yes: proven by the levelling above');
  // The variants rank by alapStart / asapStart / ..., asc and desc. Relative priority is a leading key of each, but it does not propagate, so D (rel 1) only
  // outranks A once P is placed; where a variant places A before P, D stays behind A. Hand check on this fixture: the best variant ties the standard plan
  // (A Mon, D Tue), D_FIRST is not reached. Documented in ws.rcs.rel_note; Standard and Advanced honour it (above).
  for (const method of ['optimization', 'optimizationPlus']) {
    const r = await levelAsync(proj({ D: '1' }), { method });
    eq(r.r && r.r.status, 'ok', method + ': levels');
    eq(r.h.app.calcState().level.priorityModel, { relative: { D: 1 }, effective: false }, method + ': the model is kept with the version');
    eq(AD(r.run), DEFAULT, method + ': limit, the picked variant puts A first (relative priority does not lift D past A before P is placed)');
  }
});

// Gate on the owner's real Spider exports (AIRL_SPIDER_DIR + keys in fixtures.local.json): a file with no relative priority levels the same with the option on;
// a file that has some is reported (no Spider reference run of such a file is in hand, so only the count is shown).
await t('real exports gate (SKIPs without AIRL_SPIDER_DIR)', () => {
  const found = SPIDER_KEYS.map(k => [k, spiderFixture(k)]).filter(([, p]) => existsSync(p));
  if (!found.length) { console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and map spider-client-a ... in scripts/fixtures.local.json)'); return; }
  for (const [k, p] of found) {
    const project = SP.spiderToProject(readFileSync(p, 'utf8')).project, n = Object.keys(relativeValues(project) || {}).length;
    if (!n) { eq(levelWith(project, { method: 'standard' }).r.status, 'ok', k + ': no f_PriorRelative values, levels as before (nothing to score)'); }
    else console.log('  - ' + k + ': ' + n + ' activities carry f_PriorRelative (no Spider reference run to score against)');
  }
});

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
