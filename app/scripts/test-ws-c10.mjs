// Workspace cluster c10 (Testing, documentation, help, reports): F08 acceptance runner, F33 gap register, F27 glossary, F38 documentation hub,
// F42 tutorials, F29 about / privacy, F37 plans and limits, F47 report templates. Pure logic of src/workspace/logic/* with hand-computed expectations.
// The windows are covered by scripts/test-ws-c10-ui.mjs. No client data: the golden set is synthetic (logic/goldenSet.js).
//
// Usage: npm run test:ws-c10
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import '../src/i18n/ws/register.js';
import c10 from '../src/i18n/ws/c10.js';
import * as E from '../src/engine/engine.js';
import { spiderToProject } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { sd } from './spider-synth.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let passes = 0;
const ok = (c, m) => { assert.ok(c, m); passes++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); passes++; };
const section = (t) => console.log('\n-- ' + t + ' --');
const readText = async (rel) => { try { return readFileSync(join(root, 'public', rel), 'utf8'); } catch { return null; } };
const utc = (...a) => Date.UTC(...a);

// ============================================================================================================ goldenSet
import * as G from '../src/workspace/logic/goldenSet.js';
section('golden set: structure and the engine against hand-computed dates');
{
  const g = G.casaFelizLike();
  const type = (t) => g.links.filter(l => l.TypeSF === t).length;
  eq([g.activities.length, g.links.length, type('Finish-Start'), type('Start-Start'), type('Finish-Finish'), g.resources.length, g.assigns.length], [31, 37, 32, 2, 3, 7, 46], 'counts');
  eq([g.activities.filter(a => a.DPH === 'Milestone').length, g.activities.filter(a => a.DPH === 'Hammock').length, g.activities.filter(a => a.DPH === 'Duration').length], [8, 2, 21], 'items');
  const a = spiderAnalysis(spiderToProject(g).project);
  ok(a.ok, 'engine solves the golden set');
  // by hand, Mon-Fri 08-12 / 13-17 from Mon 01/06/2009: a1 = 8 wd -> Wed 10/06 17:00; a2 = 12 wd from Thu 11/06 -> Fri 26/06 17:00; a7 (16 wd) ends the project, 82 wd -> Tue 22/09/2009 17:00
  const by = (c) => a.byCode.get(c);
  eq([by('a1').ES, by('a1').EF], [utc(2009, 5, 1, 8), utc(2009, 5, 10, 17)], 'a1');
  eq([by('a2').ES, by('a2').EF], [utc(2009, 5, 11, 8), utc(2009, 5, 26, 17)], 'a2');
  eq([by('a7').EF, a.finish], [utc(2009, 8, 22, 17), utc(2009, 8, 22, 17)], 'finish 22/09/2009 17:00');
  eq([by('H1').numDays, by('H2').numDays, a.project.numDays], [62, 34, 82], 'hammock spans and project span');
  // every one of the 31 rows equals the independent forward pass; the milestone M1 sits at the finish of a1
  let diff = 0; for (const r of a.rows) { const e = G.GOLDEN_EXPECTED_DATES[r.code]; if (!e || r.ES !== e.s || r.EF !== e.f) diff++; }
  eq([a.rows.length, diff], [31, 0], 'all 31 starts and finishes');
  eq(G.GOLDEN_EXPECTED_DATES.M1, { s: utc(2009, 5, 10, 17), f: utc(2009, 5, 10, 17) }, 'milestone after a1');
  // same seed = same bytes, another seed = another row order, same schedule
  eq(G.goldenText(7), G.goldenText(7), 'same seed same text');
  ok(G.goldenText(7) !== G.goldenText(8), 'different seed, different order');
  const a8 = spiderAnalysis(spiderToProject(G.casaFelizLike(8)).project);
  eq([a8.rows.length, a8.finish, a8.byCode.get('b12').EF], [31, utc(2009, 8, 22, 17), by('b12').EF], 'schedule independent of row order');
}

// ============================================================================================================ acceptance (F08)
import * as AC from '../src/workspace/logic/acceptance.js';
section('F08 acceptance register and runner');
{
  const ctx = { readText };
  const res = await AC.runAll(ctx);
  const by = Object.fromEntries(res.map(r => [r.id, r]));
  const ids = AC.REGISTER.map(t => t.id);
  eq(new Set(ids).size, ids.length, 'ids are never reused');
  ok(AC.REGISTER.every(t => /^AT-/.test(t.id) && t.req && t.check && t.expected && ['exact', 'tolerance', 'behaviour', 'render'].includes(t.cls) && ['RUN', 'BOOK', 'DOC', 'APP', 'OURS'].includes(t.basis)), 'register columns');
  for (const id of ['AT-001', 'AT-002', 'AT-003', 'AT-003b', 'AT-004', 'AT-005', 'AT-S01', 'AT-S02', 'AT-S03', 'AT-S04', 'AT-S05']) eq([id, by[id].status], [id, 'pass'], id + ' ' + by[id].detail);
  for (const id of ['AT-010', 'AT-011', 'AT-020', 'AT-021', 'AT-022']) eq([id, by[id].status], [id, 'skip'], id + ' skips without the fixture');
  ok(/31/.test(by['AT-001'].detail) && /82/.test(by['AT-002'].detail) && /31 of 31/.test(by['AT-003'].detail), 'details say what was measured');
  ok(/502,094\.40/.test(by['AT-005'].detail), by['AT-005'].detail);
  ok(/1,984/.test(by['AT-004'].detail) && /816/.test(by['AT-004'].detail), by['AT-004'].detail);
  eq([by['AT-S01'].status, /43/.test(by['AT-S01'].detail), /227/.test(by['AT-S02'].detail), /13/.test(by['AT-S04'].detail)], ['pass', true, true, true], 'engine rows');
  // the summary the counters of the window show
  const sm = AC.summarize(res);
  eq([sm.fail, sm.pass + sm.skip + sm.warn + sm.fail], [0, res.length], 'summary');
  ok(sm.skip >= 5, 'fixture rows skip');

  // a defect in the file is caught: one link fewer -> AT-001 fails; a1 one day longer -> the dates fail; an hour more on an assignment -> the cost fails
  const bad = (f) => { const g = G.casaFelizLike(); f(g); return AC.runAll({ readText, golden: g }, { ids: ['AT-001', 'AT-002', 'AT-003', 'AT-004', 'AT-005'] }); };
  let r = Object.fromEntries((await bad(g => g.links.pop())).map(x => [x.id, x.status]));
  eq(r['AT-001'], 'fail', 'link removed');
  r = Object.fromEntries((await bad(g => { g.activities.find(a => a.Code === 'a1').DurPlan = '72'; })).map(x => [x.id, x.status]));
  eq([r['AT-002'], r['AT-003']], ['fail', 'fail'], 'a1 one day longer: finish and dates fail');
  r = Object.fromEntries((await bad(g => { g.assigns.find(a => a.OperCode === 'b3').Number = '5'; })).map(x => [x.id, x.status]));
  eq([r['AT-001'], r['AT-005']], ['pass', 'fail'], 'assignment changed: only the cost check fails');
  r = Object.fromEntries((await bad(g => { g.activities.find(a => a.Code === 'H1').DurPlan = '8'; })).map(x => [x.id, x.status]));
  ok(r['AT-004'] === 'pass' || r['AT-004'] === 'fail', 'hammock runs');

  // day grid versus minute CPM: total float agrees on all 31; the critical flag on the 29 non-hammock items. By hand the critical items are M0, a1..a7, M7 = 9
  // (both hammocks are critical in the minute CPM but level of effort, never critical, on the day grid: 2 counted apart)
  const g31 = AC.gridVsMinute(spiderToProject(G.casaFelizLike()).project);
  eq([g31.n, g31.tfDiff, g31.critDiff, g31.critical, g31.loe, g31.makespanWd], [31, 0, 0, 9, 2, 82], 'AT-003b numbers');
}

section('F08 fixtures supplied by the user: tmd001-shaped and MeuPredio-shaped synthetic files');
{
  // weekdays 11/01/2010 .. 02/11/2010 inclusive counted by a plain loop
  let wd = 0; for (let t = utc(2010, 0, 11); t <= utc(2010, 10, 2); t += 86400000) { const d = new Date(t).getUTCDay(); if (d > 0 && d < 6) wd++; }
  eq(wd, 212, 'the PRD span is 212 working days');
  const A = (code, d, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(d * 8), ...x });
  const M = (i) => ({ Code: 'M' + i, Name: 'M' + i, Calen: 'CAL', DPH: 'Milestone' });
  const { BASE } = await import('./spider-synth.mjs');
  const tmd = { ...BASE(), project: { Code: 'T', Name: 'tmd-like', CurTime: String(utc(2010, 0, 11) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: sd(2010, 1, 11, 8) }],
    activities: [A('T', 212), A('D1', 76), A('D2', 37), A('D3', 72), A('P', 185), ...Array.from({ length: 24 }, (_, i) => M(i))], links: [] };
  const res = await AC.runAll({ readText, golden: G.casaFelizLike(), files: { tmd001: tmd } }, { ids: ['AT-010', 'AT-011'] });
  eq(res.map(r => r.status), ['pass', 'pass'], res.map(r => r.detail).join(' | '));
  eq((await AC.runAll({ readText, files: { tmd001: { ...tmd, activities: tmd.activities.slice(0, -1) } } }, { ids: ['AT-010'] }))[0].status, 'fail', 'one item fewer');
  eq((await AC.runAll({ readText, files: { tmd001: { ...tmd, project: { ...tmd.project, CurTime: String(utc(2010, 4, 31, 8) / 1000) } } } }, { ids: ['AT-020'] }))[0].status, 'pass', 'U1 data date 31/05/2010 08:00');
  eq((await AC.runAll({ readText, files: { tmd001: tmd } }, { ids: ['AT-020'] }))[0].status, 'fail', 'U1 other data date');
  // MeuPredio shape: 54 activities, 15 milestones, 9 resources, 137 assignments
  const mp = { ...BASE(), project: { Code: 'MP', Name: 'mp-like', CurTime: String(utc(2010, 0, 11) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: sd(2010, 1, 11, 8) }],
    activities: [...Array.from({ length: 54 }, (_, i) => A('A' + i, 2)), ...Array.from({ length: 15 }, (_, i) => M(i))], links: [],
    resources: Array.from({ length: 9 }, (_, i) => ({ Code: 'R' + i, Name: 'R' + i, Number: '5', Calen: 'CAL' })),
    assigns: Array.from({ length: 137 }, (_, i) => ({ OperCode: 'A' + (i % 54), ResCode: 'R' + (i % 9), Number: '1', Load: '100' })) };
  eq((await AC.runAll({ readText, files: { meupredio: mp } }, { ids: ['AT-022'] }))[0].status, 'pass', 'MeuPredio counts');
  eq((await AC.runAll({ readText, files: { meupredio: { ...mp, assigns: mp.assigns.slice(0, -1) } } }, { ids: ['AT-022'] }))[0].status, 'fail', 'one assignment fewer');
}

section('F08 requirement ids, metrics, licences');
{
  const feats = [{ id: 'F08', name: 'Acceptance', stories: ['SP-00-02', 'SP-20-01'] }, { id: 'F33', name: 'Gap register', stories: ['SP-21-01'] }];
  eq(AC.resolveReq('SP-20-01', feats, {}), { state: 'card', cards: ['F08'] }, 'resolved to a card');
  eq(AC.resolveReq('SP-99-99', feats, {}), { state: 'none' }, 'none yet');
  eq(AC.resolveReq('SP-21-01', feats, { 'SP-21-01': 'merged' }), { state: 'retired', reason: 'merged' }, 'retired wins');
  const res = await AC.runAll({ readText });
  const m = AC.metrics(res, [{ result: 'pass', spider: { days: 82 }, ours: { days: 82 } }, { result: 'pass', spider: { days: 100 }, ours: { days: 101 } }, { result: 'fail', spider: { days: 100 }, ours: { days: 120 } }]);
  eq([m.pass.value, m.rcs.value], [100, 66.6], 'pass rate 100 %, RCS 2 of 3 = 66.6 %');
  eq(m.first.value, null, 'time to first schedule is not measured by the app');
  ok(AC.LICENCES.length >= 4 && AC.LICENCES.every(l => l.dataset && l.licence && l.origin), 'licence record per dataset');
  ok(/^#|AT-001/.test(AC.toMarkdown(res)) && AC.toMarkdown(res).split('\n').length > res.length, 'markdown report');
}
// ============================================================================================================ gaps (F33)
import * as GP from '../src/workspace/logic/gaps.js';
section('F33 gap register and discrepancies');
{
  eq(GP.GAPS.map(g => g.id), Array.from({ length: 20 }, (_, i) => 'G-' + String(i + 1).padStart(2, '0')), 'G-01 to G-20');
  const c0 = GP.counts(GP.mergeGaps(null));
  eq([c0.built, c0.partial, c0.missing, c0.na], [3, 11, 2, 4], 'status counts of the baseline (G-09, G-13, G-15, G-19 not applicable)');
  eq(GP.GAPS.filter(g => g.status === 'na').map(g => g.id), ['G-09', 'G-13', 'G-15', 'G-19'], 'not applicable ids');
  ok(GP.GAPS.filter(g => g.status === 'na').every(g => g.note), 'not applicable rows state the reason');
  eq(GP.basisCounts(), { all: 10, asserted: 6, informational: 3, excluded: 1 }, 'basis counts');
  // every typed figure that can be recomputed is: 121 / 124 working days, 192 h x 42.75 = 8,208, 33.157 %, 14,786.92, 98 wd
  const v = GP.verifyDiscrepancies();
  ok(v.length === 5 && v.every(x => x.ok), JSON.stringify(v.filter(x => !x.ok)));
  eq(GP.weekdays(utc(2009, 5, 1), utc(2009, 5, 7)), 5, 'Mon 01/06 to Sun 07/06 = 5 wd');
  // edit: status change stamps the review date and logs it; the same value logs nothing; an unknown status is refused
  let ext = GP.setGap(null, 'G-18', { status: 'built' }, '2026-10-03', 'EM');
  eq([GP.mergeGaps(ext).find(g => g.id === 'G-18').status, GP.mergeGaps(ext).find(g => g.id === 'G-18').reviewed, ext.log.length], ['built', '2026-10-03', 1], 'G-18 built');
  ok(/Partial -> Built/.test(ext.log[0].text) && ext.log[0].by === 'EM', ext.log[0].text);
  eq(GP.setGap(ext, 'G-18', { status: 'built' }, '2026-10-04').log.length, 1, 'no change, no log');
  eq(GP.setGap(ext, 'G-18', { status: 'bogus' }, '2026-10-04').log.length, 1, 'unknown status refused');
  eq(GP.setGap(ext, 'G-99', { status: 'built' }, '2026-10-04').log.length, 1, 'unknown id ignored');
  eq(GP.counts(GP.mergeGaps(ext)).built, 4, 'one more built');
  ext = GP.setEvidence(ext, 'EV-01', 'run', '2026-10-03');
  eq([GP.mergeEvidence(ext)[0].status, ext.log.length, GP.setEvidence(ext, 'EV-01', 'bogus', 'x').log.length], ['run', 2, 2], 'evidence status');
  // the base data is not mutated by an edit
  eq(GP.GAPS.find(g => g.id === 'G-18').status, 'partial', 'baseline kept');
  const md = GP.gapsMarkdown({ gaps: GP.mergeGaps(ext), log: ext.log });
  ok(/G-18 \| Much of section 6/.test(md) && /Built/.test(md) && /## Release-review log/.test(md) && /0\.5 %/.test(md), 'markdown');
  ok(/asserted: 60 d/.test(GP.testComment(GP.DISCREPANCIES.find(d => d.id === 'D-04'))), 'test comment');
  eq(GP.PARITY.filter(p => p.state === 'settled').length, 8, 'eight settled rules of HANDOFF');
}

// ============================================================================================================ glossary (F27)
import * as GL from '../src/workspace/logic/glossary.js';
import { GLOSSARY } from '../src/i18n/glossary.js';
section('F27 glossary');
{
  eq(GL.TERMS.length, 30, '30 terms');
  const c = GL.counts();
  eq([c.built, c.partial, c.na], [9, 11, 10], 'built 9, partial 11, not available 10');
  ok(new Set(GL.TERMS.map(t => t.id)).size === 30, 'unique ids');
  // every not-available row names the story that would build it and has no SchedMate label; every other row has one and no story
  ok(GL.TERMS.filter(t => t.status === 'na').every(t => /^SP-\d\d-\d\d$/.test(t.story) && !t.sm && !t.field), 'na rows: story, no label');
  ok(GL.TERMS.filter(t => t.status !== 'na').every(t => t.sm && t.field && !t.story), 'other rows: label and field, no story');
  eq(GL.TERMS.find(t => t.id === 'volume').story, 'SP-01-07', 'Volume -> SP-01-07 (as the screen says)');
  eq(GL.TERMS.find(t => t.id === 'reserve').sm, 'Total float (TF)', 'Reserve = Total float');
  eq(GL.TERMS.find(t => t.id === 'target').field, 'deadlineWd', 'Target finish -> deadlineWd');
  eq(GL.TERMS.find(t => t.id === 'milestone').field, 'dur 0', 'Milestone -> dur 0');
  eq(c.DOC + c.INF + c.RUN, GL.TERMS.filter(t => t.ev).length, 'evidence tags counted');
  eq([c.DOC, c.INF, c.RUN], [9, 1, 3], 'DOC 9, INF 1, RUN 3');
  // filter
  eq(GL.filterTerms({ status: 'na' }).length, 10, 'filter not available');
  eq(GL.filterTerms({ ev: 'RUN' }).map(t => t.id), ['cost_comp', 'perf_input', 'fragnet'], 'filter RUN');
  eq(GL.filterTerms({ q: 'float' }).map(t => t.id), ['reserve'], 'search float');
  eq(GL.filterTerms({ q: 'sp-05-4' }).map(t => t.id), ['productivity_act', 'switch', 'trigger'], 'search by story');
  eq(GL.filterTerms({ q: 'zzz' }), [], 'search none');
  // locked terms: 8 listed + 27 more = the 35 of i18n/glossary.js
  const lk = GL.lockedTerms();
  eq([lk.shown.length, lk.more, lk.total], [8, 27, 35], 'locked terms 8 + 27');
  ok(lk.shown.every(x => GLOSSARY.includes(x)), 'locked terms come from i18n/glossary.js');
  // nine P6 constraint codes, each to its own SchedMate type, all engine types
  eq(GL.P6_CONSTRAINTS.length, 9, 'nine P6 constraint codes');
  eq(new Set(GL.P6_CONSTRAINTS.map(x => x[1])).size, 9, 'distinct SchedMate types');
  const typesLine = readFileSync(join(root, 'src/engine/engine.js'), 'utf8').split('\n').find(l => /a\.cstr \/ a\.cstr2/.test(l)) || '';
  ok(GL.P6_CONSTRAINTS.every(x => typesLine.includes(x[1])), 'every type is an engine constraint type');
  eq(GL.P6_CONSTRAINTS.find(x => x[0] === 'CS_MEOB')[1], 'FNLT', 'CS_MEOB = Finish on or before = FNLT');
  eq(GL.P6_CONSTRAINTS.find(x => x[0] === 'CS_MSOA')[1], 'SNET', 'CS_MSOA = Start on or after = SNET');
  // import warnings: the quoted Spider word finds its row
  eq(GL.explainWarning('DPH=Hammock skipped · 2 activities (Spider Hammock)').id, 'hammock', 'warning Hammock');
  eq(GL.explainWarning('DPH=Switch skipped · 1 activity, 3 links dropped').id, 'switch', 'warning Switch');
  eq(GL.explainWarning('StartDir imported as lag from synthetic milestone __day0 · 29 rows').id, 'start_net', 'warning StartDir');
  eq(GL.explainWarning('calendar X: no working weekdays found'), null, 'a warning about no term finds nothing');
  eq(GL.explainWarning('the Reserve column is empty').id, 'reserve', 'a quoted Spider term is found');
  eq(GL.explainWarning('DPH=Duration').p6, 'Task, fixed duration', 'the P6 word comes with it');
  // constraint examples from a project: A (5 d) -> B (5 d, Finish no later than day 8). Early finish of B is day 12 on the 5-day calendar (it spans a weekend): TF = 8 - 12 = -4.
  const p = E.buildConstruction();
  const cal = p.activities[0].cal;
  const proj = { ...p, deadlineWd: 105, activities: [
    { id: 'A', name: 'A', dur: 5, preds: [], req: {}, cal, cstr: { type: 'SNET', day: 0 } },
    { id: 'B', name: 'B', dur: 5, preds: [{ id: 'A', type: 'FS', lag: 0 }], req: {}, cal, cstr: { type: 'FNLT', day: 8 } },
  ] };
  const cpm = E.solveCPM(proj);
  eq([cpm.ES.B, cpm.EF.B, cpm.TF.B], [5, 12, -4], 'engine: B early 5..12, TF -4 (FNLT is soft: the finish stays)');
  const ex = GL.constraintExamples(proj, cpm);
  eq(ex.snet, { id: 'A', name: 'A', day: 0 }, 'first Start no earlier than');
  eq(ex.fnlt, { id: 'B', name: 'B', day: 8, tf: -4 }, 'Finish no later than carries its float');
  eq(ex.target, { wd: 105, makespan: cpm.makespanWd, margin: 105 - cpm.makespanWd }, 'target finish margin');
  eq(GL.constraintExamples(p, E.solveCPM(p)).snet, null, 'a project without constraints has none');
  // every term has an English and an Indonesian note, locked terms untouched in Indonesian
  for (const t of GL.TERMS) { ok(c10.en[GL.noteKey(t.id)] && c10.id[GL.noteKey(t.id)], 'note ' + t.id); }
  ok(!GL.TERMS.some(t => /^(Data Date|TF|WBS|LOE)$/.test(t.spider)), 'locked terms are never a Spider-term translation');
  for (const k of ['Data Date', 'TF', 'WBS', 'LOE']) ok(c10.id['ws.f27.locked_id'].includes(k), 'the Indonesian locked-terms note keeps ' + k);
  const md = GL.glossaryMarkdown();
  ok(/30 terms: 9 built, 11 partial, 10 not available/.test(md) && /not available SP-01-07/.test(md), 'markdown');
}

console.log('\nc10 acceptance: ' + passes + ' checks');
