// Relative priority in the Spider RCS (PRD 6.9 "Relative priority does not propagate, is always observed, and can interrupt interruptible activities"; gap RCS-002 / ACT-002).
// Source of the value: the Spider export column f_PriorRelative (PRD 5.3 entity catalogue, Spider-Probes-Catalogue field list). Chain under test:
//   export column -> spiderSource (full and reduced) -> priorityModel.relativeValues -> F18 option relativePriority -> levelRun -> priorityModel.relative -> spiderRsc serial list
// Hand calculation (synthetic Spider JSON, scripts/spider-synth.mjs: Monday 2024-01-01, CAL = Mon-Fri 08-12 + 13-17, RX capacity 1 shared by A and D):
//   A 8 h, no predecessor, early start Mon 08:00.  P 4 h -> D 8 h: D logic start Mon 13:00.
//   Default (field = early start): A Mon 08:00 > 17:00, D waits -> Tue 08:00 > 17:00.
//   D relative 1 (outranks the field): D first from Mon 13:00, 8 h = 4 h Mon + 4 h Tue -> Mon 13:00 > Tue 12:00; A needs 8 h and cannot run into D, so it starts
//   at D's finish Tue 12:00 -> rolls to Tue 13:00 -> Tue 13:00 > Wed 12:00.  P stays Mon 08:00 > 12:00 (the value is not propagated to predecessors).
// ASSUMED (no Spider export in hand carries a non-empty f_PriorRelative; every probe has it empty): the value is a number, higher first, negative allowed, and
//   the option is opt-in in the F18 record. "Can interrupt interruptible activities" is not modelled (the leveller places an interruptible activity at its own turn).
//
// Usage: node scripts/test-rcs-relprio.mjs
import { existsSync, readFileSync } from 'node:fs';
import * as SP from '../src/io/spider.js';
import { build, act, link, iso } from './spider-synth.mjs';
import { makeApi } from '../src/workspace/api.js';
import { workspaceActions } from '../src/state/workspace.js';
import { loadKit } from './agent-harness.mjs';
import { relativeValues } from '../src/workspace/logic/priorityModel.js';
import { normalizeRcsOptions, RCS_SUPPORT } from '../src/workspace/logic/calcOptions.js';
import { startLevel } from '../src/workspace/logic/levelRun.js';
import { SPIDER_KEYS, spiderFixture } from './fixtures.mjs';
import c04strings from '../src/i18n/ws/c04.js';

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

await t('F18 option relativePriority: boolean, off by default, support flag yes', () => {
  eq([normalizeRcsOptions(null).relativePriority, normalizeRcsOptions({ relativePriority: 'x' }).relativePriority, normalizeRcsOptions({ relativePriority: true }).relativePriority], [false, false, true], 'boolean, opt-in');
  eq(RCS_SUPPORT.relativePriority, 'yes', 'flag yes: proven by the levelling below');
});

await t('levelling: relative priority changes the order (hand-computed); off, absent or all-zero = the old plan byte for byte', () => {
  const O = { method: 'standard' }, absent = levelWith(proj({}), O), offWith = levelWith(proj({ D: '1' }), O), offFalse = levelWith(proj({ D: '1' }), { ...O, relativePriority: false });
  eq(AD(absent.run), DEFAULT, 'default: A first, D Tue');
  eq(allSF(offWith.run), allSF(absent.run), 'the column present but the option off: unchanged (byte for byte)');
  eq(allSF(offFalse.run), allSF(absent.run), 'false = absent');
  const on = levelWith(proj({ D: '1' }), { ...O, relativePriority: true });
  eq(DA(on.run), D_FIRST, 'ON: D outranks the field (Mon 13:00 > Tue 12:00), A after it (Tue 13:00 > Wed 12:00)');
  eq(sfl(on.run, 'P'), '2024-01-01 08:00 > 2024-01-01 12:00', 'P (predecessor of D) is not pulled: it does not propagate');
  eq(allSF(levelWith(proj({}), { ...O, relativePriority: true }).run), allSF(absent.run), 'option on, no value in the file: unchanged');
  eq(allSF(levelWith(proj({ D: '0' }), { ...O, relativePriority: true }).run), allSF(absent.run), 'option on, value 0: unchanged');
  eq(DA(levelWith(proj({ A: '-1' }), { ...O, relativePriority: true }).run), D_FIRST, 'a negative value ranks after the unvalued activity: A -1 puts D first');
  eq(AD(levelWith(proj({ D: '1', A: '2' }), { ...O, relativePriority: true }).run), DEFAULT, 'the higher value wins: A 2 over D 1');
  const adv = levelWith(proj({ D: '1' }), { method: 'advanced', relativePriority: true });
  eq(DA(adv.run), D_FIRST, 'the Advanced method honours it too');
});

await t('record: kept with the version, travels with effective priority, re-run repeats it, a run without it clears it', () => {
  const O = { method: 'standard' }, on = levelWith(proj({ D: '1' }), { ...O, relativePriority: true });
  eq(on.h.app.calcState().level.priorityModel, { relative: { D: 1 } }, 'kept with the version record (engine form)');
  on.h.app.spiderLevelRun({}); eq(DA(on.h.app.spiderRunOf(on.h.app.leveled)), D_FIRST, 're-run from the saved record repeats it');
  eq(levelWith(proj({}), { ...O, relativePriority: true }).h.app.calcState().level.priorityModel, undefined, 'a project with no value saves no model');
  eq(levelWith(proj({ D: '1' }), { ...O, relativePriority: true, effectivePriority: true }).h.app.calcState().level.priorityModel, { effective: true, relative: { D: 1 } }, 'effective + relative travel together');
  const h = headless(proj({ D: '1' }), { custom: true }); startLevel(h.api, { ...O, relativePriority: true }, {}); startLevel(h.api, O, {});
  eq(AD(h.app.spiderRunOf(h.app.leveled)), DEFAULT, 'a run without it clears it');
});

await t('F18 window: the option is a checkbox on the Priorities page, in English and Indonesian', () => {
  const src = readFileSync(new URL('../src/workspace/windows/F18Window.jsx', import.meta.url), 'utf8');
  ok(src.includes('f18-rel-opt') && src.includes('relativePriority: v'), 'F18Window carries the f18-rel-opt checkbox bound to relativePriority');
  ok(['en', 'id'].every(l => typeof c04strings[l]['ws.rcs.rel_opt'] === 'string' && c04strings[l]['ws.rcs.rel_opt'].length > 0), 'ws.rcs.rel_opt has English and Indonesian text');
});

// Gate on the owner's real Spider exports (AIRL_SPIDER_DIR + keys in fixtures.local.json): a file with no relative priority levels the same with the option on;
// a file that has some is reported (no Spider reference run of such a file is in hand, so only the count is shown).
await t('real exports gate (SKIPs without AIRL_SPIDER_DIR)', () => {
  const found = SPIDER_KEYS.map(k => [k, spiderFixture(k)]).filter(([, p]) => existsSync(p));
  if (!found.length) { console.log('  - SKIP: no Spider exports (set AIRL_SPIDER_DIR and map spider-client-a ... in scripts/fixtures.local.json)'); return; }
  for (const [k, p] of found) {
    const project = SP.spiderToProject(readFileSync(p, 'utf8')).project, n = Object.keys(relativeValues(project) || {}).length;
    if (!n) { const a = levelWith(project, { method: 'standard' }), b = levelWith(project, { method: 'standard', relativePriority: true }); eq(allSF(b.run), allSF(a.run), k + ': no f_PriorRelative values, the option changes nothing'); }
    else console.log('  - ' + k + ': ' + n + ' activities carry f_PriorRelative (no Spider reference run to score against)');
  }
});

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
