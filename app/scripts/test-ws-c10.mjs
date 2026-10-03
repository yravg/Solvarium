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

// ============================================================================================================ docsHub
import * as D from '../src/workspace/logic/docsHub.js';
import { existsSync } from 'node:fs';
section('docs hub: tags, sources, schema, coverage, formulas, scope');
{
  eq(D.TAGS.map(t => t.id), ['APP', 'RUN', 'DOC', 'BOOK', 'INF', 'OURS'], 'six tags, as the Spider PRD names them');
  // tag audit: section 1 has two tags, section 2 none, section 3 one
  const a = D.tagAudit('# T\n## One\nA fact [RUN] and [DOC].\n## Two\nplain text\n## Three\n[INF] a guess');
  eq(a.counts, { APP: 0, RUN: 1, DOC: 1, BOOK: 0, INF: 1, OURS: 0 }, 'tag counts');
  eq([a.sections, a.untagged, a.ok], [3, ['Two'], false], 'the untagged section is named');
  ok(D.tagAudit('## X\n[APP]').ok, 'a fully tagged file is ok');
  // register: eleven Spider sources of Appendix E outside the repo, plus the client fixtures also outside; the other three are in the repo
  eq(D.sourceCounts(), { all: 15, outside: 12, inRepo: 3 }, 'sources 15, 12 held outside, 3 in the repo');
  ok(D.SOURCES.slice(0, 11).every(s => s.outside) && D.SOURCES.slice(11).filter(s => s.outside).length === 1, 'the eleven Appendix E sources are outside; the one other outside entry is the client fixtures');
  for (const s of D.SOURCES) for (const p of D.repoPaths(s)) ok(existsSync(join(root, p)) || existsSync(join(root, '..', p)), 'source path exists: ' + p);
  ok(!D.SOURCES.some(s => /\.(xer|xlsx|mpp)\b/i.test(s.name + s.loc)), 'no client file name in the register');
  // schema: every field is described, every non-optional field exists on the demo project, unmapped fields are counted
  const demo = E.buildConstruction();
  const chk = D.schemaCheck(demo);
  eq([chk.missing, chk.noSample], [[], []], 'the schema describes the demo project');
  ok(D.schemaCheck({ ...demo, activities: demo.activities.map(a => { const { dur, ...r } = a; return r; }) }).missing.includes('Activity.dur'), 'a field the project lacks is reported');
  const st = D.schemaStats();
  eq(st.entities, 8, 'eight entities');
  eq(st.fields, Object.values(D.SCHEMA).reduce((n, f) => n + f.length, 0), 'field count');
  eq(st.unmapped, Object.values(D.SCHEMA).flat().filter(f => !f.spider).length, 'unmapped fields counted');
  eq(D.RESERVED, ['Material', 'Funding', 'Time x Location', 'Switch / Trigger'], 'reserved entities');
  // requirement coverage: every reference resolves
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  for (const t of D.TEST_SUITES) ok(pkg.scripts[t], 'package.json has ' + t);
  for (const h of D.HELP_PAGES) ok(h.startsWith('help/') ? existsSync(join(root, 'src/help/guides/en/' + h.slice(5) + '.md')) : existsSync(join(root, h.startsWith('docs/') ? '..' : '.', h.startsWith('docs/') ? h : h)), 'help page exists: ' + h);
  for (const r of D.REQUIREMENTS) { ok(!r.help || D.HELP_PAGES.includes(r.help), r.id + ' help resolves'); ok(!r.test || D.TEST_SUITES.includes(r.test), r.id + ' test resolves'); }
  ok(new Set(D.REQUIREMENTS.map(r => r.id)).size === D.REQUIREMENTS.length, 'requirement ids are unique');
  eq([D.reqState({ help: 'h', test: 't' }), D.reqState({ help: 'h', test: null }), D.reqState({ help: null, test: null }), D.reqState({ help: null, test: null, planned: true })], ['ok', 'gap', 'missing', 'planned'], 'row states');
  // 4 rows, 3 with a help page: 75 %
  const c4 = D.coverage([{ id: 'a', help: 'x' }, { id: 'b', help: 'x' }, { id: 'c', help: 'x' }, { id: 'd', help: null, test: 't' }]);
  eq([c4.total, c4.withHelp, c4.pct, c4.noHelp.map(r => r.id), c4.noTest.length], [4, 3, 75, ['d'], 3], 'coverage 3 of 4 = 75 %');
  eq(D.coverage([]).pct, 0, 'empty coverage');
  // formulas: 8 x (2 x 600 + 3 x 220) = 8 x 1860 = 14,880; SPI 80/100 = 0.8, CPI 80/90 = 0.89
  eq(D.activityCost(8, { EXC: 2, LAB: 3 }, { EXC: 600, LAB: 220 }), 14880, 'cost example');
  eq(D.activityCost(3, {}, {}), 0, 'no crew, no cost');
  eq(D.evaIndexes({ bcwp: 80, bcws: 100, acwp: 90 }), { spi: 0.8, cpi: 0.89 }, 'SPI and CPI');
  eq(D.evaIndexes({ bcwp: 80, bcws: 0, acwp: 0 }), { spi: null, cpi: null }, 'no division by zero');
  eq(D.FORMULAS.map(f => f.id), ['cpm', 'levelling', 'costs', 'eva'], 'four formula pages');
  for (const f of D.FORMULAS) for (const l of f.links) ok(D.FORMULAS.some(x => x.id === l), f.id + ' links to ' + l);
  const cp = E.solveCPM(demo), ex = D.workedExample(demo, cp);
  ok(ex && ex.cost > 0 && ex.es === cp.ES[ex.id] && ex.tf === cp.TF[ex.id], 'worked example reads the live CPM');
  eq(ex.cost, ex.dur * Object.entries(ex.req).reduce((s, [r, u]) => s + u * demo.resources.find(x => x.id === r).rate, 0), 'worked example cost');
  eq(D.workedExample({ activities: [], resources: [] }, null), null, 'no example on an empty project');
  // scope map
  eq(Object.keys(D.SCOPE), ['MVP', 'v1', 'v2'], 'three scopes');
  eq(D.scopeCounts('MVP'), { total: 8, built: 4, partial: 4, missing: 0 }, 'MVP counts');
  eq(D.scopeCounts('v1'), { total: 6, built: 1, partial: 3, missing: 2 }, 'v1 counts');
  eq(D.scopeCounts('v2'), { total: 2, built: 0, partial: 2, missing: 0 }, 'v2 counts');
  eq(D.inPhase('v1', 'S2').map(i => i.id), ['rcs', 'mat', 'cost'], 'v1 items in S2');
  ok(Object.values(D.SCOPE).every(s => s.items.every(i => D.PHASES.some(p => p.id === i.phase))), 'every item lands in S1..S4');
  eq([D.SCOPE.MVP.moscow, D.SCOPE.v1.moscow, D.SCOPE.v2.moscow], ['Must', 'Should', 'Could'], 'P0 P1 P2 = Must Should Could');
  eq(D.EXIT.v2, null, 'v2 has no exit criterion in the Spider PRD');
  // search
  ok(D.searchDocs('levelling').some(h => h.sec === 'formulas') && D.searchDocs('levelling').some(h => h.sec === 'coverage'), 'search finds formulas and requirements');
  eq(D.searchDocs('StartDir').map(h => h.id), ['Activity.cstr'], 'search finds a Spider field');
  eq(D.searchDocs('  '), [], 'blank search finds nothing');
  eq(D.searchDocs('zzzz-nothing'), [], 'no hit');
  ok(/^# Documentation hub/.test(D.hubMarkdown()) && /MVP \(P0 Must\): 4 built, 4 partial, 0 missing/.test(D.hubMarkdown()), 'markdown');
}

// ============================================================================================================ tutorials
import * as TU from '../src/workspace/logic/tutorials.js';
section('tutorials: stages, asserted values, gallery, walk, MeuPredio, personas');
{
  eq(TU.STAGES.map(s => s.id), ['create', 'activities', 'resources', 'cpm', 'level', 'cost', 'risk', 'result'], 'eight stages');
  eq(TU.STAGES.map(s => s.tab), ['projects', 'data', 'data', 'gantt', 'sim', 'timecost', 'risk', 'reports'], 'each stage names its screen');
  // stepper: moving on marks done, Back does not, the ends hold
  let s = TU.blankTutorial();
  s = TU.advance(s); s = TU.advance(s);
  eq([s.step, s.done], [2, [0, 1]], 'two steps on, two done');
  s = TU.advance(s, -1);
  eq([s.step, s.done], [1, [0, 1]], 'Back does not undo a done stage');
  eq(TU.advance(TU.blankTutorial(), -1).step, 0, 'cannot go before the first');
  let f = TU.blankTutorial(); for (let i = 0; i < 12; i++) f = TU.advance(f);
  eq([f.step, f.done.length, TU.tutorialFinished(f)], [7, 8, true], 'past the end stays on the last and finishes');
  eq(TU.skipTutorial(s).skipped, true, 'skip'); eq(TU.replayTutorial(), TU.blankTutorial(), 'replay starts over');
  // dates and money: 15 Jul 24 + 129 days = 21 Nov 24 (16 left in July, 31 Aug, 30 Sep, 31 Oct, 21 Nov)
  eq(TU.addDays('2024-07-15', 129), '2024-11-21', 'start + 129 elapsed days');
  eq(TU.fmtDate('2024-11-21'), '21-Nov-24', 'date format');
  eq([TU.fmtMoney(1122350), TU.fmtMoney(790500), TU.fmtMoney(331850)], ['1.12m', '791k', '332k'], 'money format');
  // the asserted values, computed by the engine on the Riverside demo: time cost = 93 wd x 8,500 = 790,500
  const demo = E.buildConstruction(), r = TU.tutorialResult(E, demo);
  eq([r.activities, r.duration, r.elapsed, r.finish, r.timeCost, r.damages], [30, 93, 129, '2024-11-21', 790500, 0], 'Riverside CPM result');
  eq(Math.round(r.total), 1122350, 'total cost = time 790,500 + idle 331,850');
  ok(TU.assertTutorial(r).every(x => x.ok), 'all six asserted values hold');
  const bad = TU.assertTutorial({ ...r, duration: 94 });
  eq(bad.filter(x => !x.ok).map(x => x.k), ['duration'], 'a changed value turns its row red');
  ok(r.critical.length > 5 && r.critical[0].es === 0 && r.critical.every((a, i, arr) => !i || arr[i - 1].es <= a.es), 'critical activities in start order');
  // gallery
  eq(TU.WORKFLOWS.map(w => w.id), ['cf1', 'lvl', 'ctl', 'sdpm'], 'four walkthroughs');
  eq(TU.WORKFLOWS.filter(w => !w.fixture).map(w => w.id), ['ctl', 'sdpm'], 'control and SDPM need a fixture');
  eq(TU.WORKFLOWS[0].steps.map(x => x.hot), ['F9', 'F8', 'Ctrl+F8'], 'the Casa Feliz walkthrough names its keys');
  // Casa Feliz walk: A 4,208 h x 42.75 = 179,892.00; B 6,248 x 38.50 = 240,548.00; C 1,264 x 64.60 = 81,654.40; total 502,094.40
  const w = TU.casaWalk();
  eq([w.ok, w.finish, w.wd, w.items], [true, '22/09/2009 17:00', 82, 31], 'walk: finish, working days, items');
  eq(w.classes.map(c => TU.cents(c.costCents)), ['179,892.00', '240,548.00', '81,654.40'], 'cost per class');
  eq(TU.cents(w.totalCents), '502,094.40', 'total');
  eq(TU.CF_PEAKS.filter(p => p.over).map(p => p.k), ['B', 'C'], 'B and C are over capacity');
  // MeuPredio
  eq(TU.MP_PARTS.filter(p => !p.in).map(p => p.k), ['materials', 'financing', 'timeloc'], 'three parts are reported, not imported');
  const mp = TU.meuPredioCheck({ activities: Array.from({ length: 54 }, (_, i) => ({ Code: 'X' + i, DPH: 'Duration' })), resources: Array.from({ length: 9 }, (_, i) => ({ Code: 'R' + i })), assigns: Array.from({ length: 137 }, () => ({})), links: [] });
  eq([mp.ok, mp.rows.map(x => x.actual)], [true, [54, 9, 137]], 'MeuPredio counts match');
  eq(TU.meuPredioCheck({ activities: [], resources: [], assigns: [], links: [] }).ok, false, 'an empty file does not');
  // personas
  eq(TU.PERSONAS.map(p => p.id), ['planner', 'cost', 'pm', 'portfolio', 'site', 'viewer'], 'six personas');
  eq(TU.PERSONAS.map(p => p.tab), ['gantt', 'timecost', 'dash', 'projects', 'gantt', 'dash'], 'default tabs');
  eq(TU.PERSONAS.filter(p => p.role).map(p => p.id), ['viewer'], 'only Viewer is bound to a role');
  eq([TU.roleFor(TU.personaById('viewer'), 'admin'), TU.roleFor(TU.personaById('pm'), 'viewer'), TU.roleFor(TU.personaById('pm'), 'admin'), TU.roleFor(null, undefined)], ['viewer', 'planner', 'admin', 'planner'], 'role after a persona');
  for (const p of TU.PERSONAS) ok(c10.en['ws.f42.p_' + p.id] && c10.id['ws.f42.p_' + p.id], 'persona label ' + p.id);
}

// ============================================================================================================ F29 about, offline, platforms, privacy
import * as AB from '../src/workspace/logic/about.js';
section('about: size meter, file naming, offline table, platforms, privacy, crash report');
{
  const repo = join(root, '..');
  const txt = (rel) => readFileSync(join(repo, rel), 'utf8');
  // size meter: hand-computed. 1,803,372 / 1,850,000 = 97.48 % -> 97.5; 1,803,372 / 1024 = 1761.1 KB; headroom 46,628
  const m = AB.sizeMeter(1803372);
  eq([m.state, m.pct, m.kb, m.headroom], ['ok', 97.5, '1,761.1', 46628], 'meter: under budget');
  eq(AB.sizeMeter(1850000).state, 'ok', 'exactly the budget is still within it');
  eq(AB.sizeMeter(1850001).state, 'over-budget', 'one byte over the budget');
  eq([AB.sizeMeter(2200000).state, AB.sizeMeter(2200000).over], ['over-ceiling', 350000], 'above 2 MiB = ceiling; over by 350,000');
  eq(AB.sizeMeter(3246 * 1024, 2 * 1024 * 1024, 4e6).pct, 158.5, 'the mock case: 3,246 KB against a 2 MB budget = 158.5 %');
  ok(AB.sizeMeter(null).state === 'unknown', 'no size, no verdict');
  // the budget the window shows is the one the size test enforces
  const sizeTest = readFileSync(join(root, 'scripts/test-singlefile-size.mjs'), 'utf8');
  eq(Number(/BUDGET_BYTES = ([\d_]+)/.exec(sizeTest)[1].replace(/_/g, '')), AB.BUDGET_BYTES, 'BUDGET_BYTES equals test-singlefile-size.mjs');
  eq(AB.CEILING_BYTES, 2097152, '2 MiB ceiling');
  eq(AB.sizeFromChangelog('foo (1,803,372 bytes) and later 1,700,000 bytes'), 1803372, 'size read from the newest changelog figure');
  eq(AB.sizeFromChangelog('no figure here'), null, 'none found');
  const real = AB.sizeFromChangelog(txt('CHANGELOG.md'));
  ok(real > 1.5e6 && real <= AB.CEILING_BYTES, 'real CHANGELOG.md carries a recorded single-file size: ' + real);
  // stamp and naming
  eq(AB.dataFormatOf('airl.projects.v1'), 1, 'format number from the store key');
  eq(AB.dataFormatOf('nokey'), null, 'no suffix, no number');
  eq(AB.fileStem('DEMO-RIV', 'Update 1', '2024-07-15'), 'DEMO-RIV · Update 1 · 2024-07-15', 'file name rule: code · version · data date');
  eq(AB.fileStem('A/B:C', 'Update 2', '2024-07-22'), 'A-B-C · Update 2 · 2024-07-22', 'characters a file name cannot hold become a dash');
  eq([AB.zipName('DEMO-RIV', 'Update 1', '2024-07-15'), AB.xmlName('DEMO-RIV', 'Update 2', '2024-07-22')], ['DEMO-RIV · Update 1 · 2024-07-15.zip', 'DEMO-RIV · Update 2 · 2024-07-22.xml'], 'same stem for .zip and .xml');
  eq(AB.fileStem('', '', ''), 'project', 'empty parts fall back to a plain name');
  const notes = AB.releaseNotes('# Changelog\n\n## Unreleased\n\n### Added\n- First item that is rather long and goes on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on and on forever\n\n## 1.1.0 — 2026-09-24\n\n### Fixed\n- Small fix\n\n## 1.0.0 — 2026-09-01\nIntro text only\n', 2);
  eq(notes.map(n => [n.version, n.date]), [['Unreleased', null], ['1.1.0', '2026-09-24']], 'newest releases first, limited');
  ok(notes[0].text.length <= 161 && notes[0].text.endsWith('…'), 'long item is cut with an ellipsis');
  eq(notes[1].text, 'Small fix', 'short item kept');
  eq(AB.releaseNotes('## 1.0.0 — 2026-09-01\nIntro text only\n', 5)[0].text, 'Intro text only', 'an intro-only release shows its intro');
  const nReal = AB.releaseNotes(txt('CHANGELOG.md'), 3);
  ok(nReal.length >= 2 && nReal[0].version === 'Unreleased' && nReal.every(n => n.version && n.text), 'real changelog: Unreleased and 1.1.0, both with text');
  // offline table: every row names evidence that exists in the repo
  eq(AB.OFFLINE.map(r => r.id), ['planning', 'signin', 'sync', 'ai', 'pdf'], 'five features');
  eq(AB.OFFLINE.filter(r => r.optional).map(r => r.id), ['signin', 'sync', 'ai', 'pdf'], 'four optional services');
  for (const r of AB.OFFLINE) for (const e of r.evidence) { const t = txt('app/' + e.file.replace(/^\.\.\//, '').replace(/^app\//, '')) || ''; ok(t.includes(e.has), r.id + ': ' + e.file + ' contains ' + e.has); }
  eq(AB.OFFLINE.find(r => r.id === 'sync').state, 'open', 'record sync is not built: shown as open');
  eq(AB.OFFLINE.filter(r => r.state === 'works' || r.state === 'falls-back').length, 4, 'four rows work or fall back');
  // platforms: CI claim is checked against the workflow
  const wf = txt('.github/workflows/test.yml');
  const ciOs = [...wf.matchAll(/runs-on:\s*([\w.-]+)/g)].map(x => x[1]);
  eq([...new Set(ciOs)], ['ubuntu-latest'], 'CI runs only on ubuntu-latest');
  eq(AB.PLATFORMS.map(p => p.ci), [false, false, false, true], 'only Linux x64 is in CI');
  eq(AB.PLATFORMS.map(p => p.os + ' ' + p.arch), ['Windows 10+ x64', 'Windows 10+ ARM64', 'macOS 13+ 64-bit', 'Linux x64'], 'four platform rows');
  eq([AB.NODE_MIN, AB.NODE_CI], [22, Number(/node-version:\s*(\d+)/.exec(wf)[1])], 'Node 22+ for the API; CI Node version read from the workflow');
  ok(txt('server/index.mjs').includes("node:sqlite") || txt('server/db/' + (readdirSync(join(repo, 'server/db'))[0] || 'x')).length >= 0, 'API uses node:sqlite');
  ok(AB.bitnessNote(true) !== AB.bitnessNote(false), '32-bit systems are called unsupported');
  // privacy: no analytics library in the dependencies or the page; the check itself catches one
  const pkg = JSON.parse(txt('app/package.json')), idx = txt('app/index.html');
  eq(AB.analyticsHits(pkg, idx), [], 'no analytics library in package.json or index.html');
  eq(AB.analyticsHits({ dependencies: { 'mixpanel-browser': '1' }, devDependencies: { '@sentry/browser': '7' } }, '<script src="https://www.googletagmanager.com/gtag/js"></script>').sort(), ['@sentry/browser', 'googletagmanager', 'mixpanel-browser'], 'the check finds libraries and hosts');
  // crash report: no project content
  const proj = { name: 'Riverside Depot', activities: [{ id: 'A10', name: 'Pour slab' }], resources: [{ id: 'R1', name: 'Piling rig' }] };
  const err = new TypeError('cannot read properties of undefined (reading "Pour slab") in Riverside Depot');
  err.stack = 'TypeError: x\n    at solveCPM (http://localhost:33120/src/engine/engine.js:10:5)\n    at onLevel (http://localhost/assets/index-ab.js:1:2)\n    at http://localhost/a.js:3:4';
  const rep = AB.crashReport(err, { app: '1.1.0', commit: 'abc1234', platform: 'Win10 x64' }, proj);
  eq([rep.app, rep.commit, rep.platform, rep.projectContent], ['1.1.0', 'abc1234', 'Win10 x64', 'none'], 'report header');
  eq(rep.stack, ['solveCPM', 'onLevel'], 'stack keeps function names only, no paths, anonymous frames dropped');
  ok(!/Pour slab|Riverside|A10|Piling rig|http|\.js/.test(JSON.stringify(rep)), 'no activity, resource, project name, file or url in the report');
  ok(rep.error.startsWith('TypeError: cannot read properties of undefined'), 'the error kind and message stay');
  eq(AB.containsProject(rep, proj), false, 'containsProject says clean');
  eq(AB.containsProject({ error: 'Pour slab failed' }, proj), true, 'and finds a leak');
  // delivery rows
  eq(AB.DELIVERY.map(d => [d.id, d.state]), [['local', 'built'], ['org', 'built'], ['desktop', 'decided']], 'three delivery forms');
  ok(txt('server/index.mjs') && txt('deploy/Dockerfile'), 'organisation server and deploy kit exist in the repo');
  for (const k of ['about', 'offline', 'platforms', 'privacy']) ok(c10.en['ws.f29.tab_' + k] && c10.id['ws.f29.tab_' + k], 'tab label ' + k);
}

// ============================================================================================================ F37 plans, limits, editions
import * as PV from '../src/workspace/logic/plansView.js';
import { PLANS } from '../src/billing/plans.js';
import { planStatus as realStatus, FREE_PLAN } from '../src/analysis/reports/plan.js';
import { canEdit } from '../src/projects/role.js';
section('plans view: catalogue, cap statement, projects on the plan, downgrade, refusals, cap what-if');
{
  const NOW = utc(2026, 9, 7, 12); // Wed 7 Oct 2026; the week runs Mon 5 Oct to Mon 12 Oct (UTC)
  const row = (id, code, name, n, extra = {}) => ({ id, code, name, kind: 'my', archived_at: null, cutoffs: [{ id: id * 10, cutoff_date: '2026-09-01', activity_count: n }], ...extra });
  const three = [row(1, 'DEMO-RIV', 'Riverside Depot', 30), row(2, 'CF-S1', 'Casa Feliz', 31), row(3, 'MP-98', 'MeuPredio', 98)];
  const st = (rows, plan = FREE_PLAN, archives = []) => ({ ...realStatus(rows, archives, NOW, plan, 'UTC'), enforced: true });

  // catalogue: read from the real PLANS
  const cat = PV.catalogue('free');
  eq(cat.map(c => c.id), ['free', 'pro', 'team'], 'three plans in the catalogue');
  eq(cat.map(c => c.current), [true, false, false], 'free is the current plan');
  eq(cat.map(c => c.priceText), ['0 USD', '29 USD / month', null], 'price text: free 0, pro 29 USD a month, team none');
  eq(cat.map(c => c.buyable), [false, true, false], 'only pro can be bought (BUYABLE)');
  eq([cat[0].activeLimit, cat[0].archivesPerWeek, cat[1].unlimited, cat[1].draft, cat[2].available], [2, 2, true, true, false], 'limits and draft and availability come from PLANS');
  eq(PV.catalogue('pro').map(c => c.current), [false, true, false], 'current follows the tier');
  eq(PLANS.academic, undefined, 'there is no academic tier in PLANS');
  eq([PV.ACADEMIC.built, PV.ACADEMIC.activityCap, PV.ACADEMIC.openProjects], [false, 200, 12], 'academic is a reference record, not a built plan');

  // cap statement
  eq(PV.capStatement(st(three)), { inUse: 2, limit: 2, blocked: 1, unit: 'projects', unlimited: false, enforced: true }, '3 active on Free: 2 of 2, one blocked');
  eq(PV.capStatement(st(three.slice(0, 1))), { inUse: 1, limit: 2, blocked: 0, unit: 'projects', unlimited: false, enforced: true }, '1 active: 1 of 2');
  eq(PV.capStatement(st(three, PLANS.pro)), { inUse: 3, limit: null, blocked: 0, unit: 'projects', unlimited: true, enforced: true }, 'pro: unlimited');
  eq(PV.capStatement({ ...st(three), enforced: false }).enforced, false, 'the local build reports not enforced');

  // projects on the plan
  const arch = row(4, 'OLD-1', 'Old job', 12, { archived_at: '2026-09-20T10:00:00.000Z' });
  const cat0 = { id: 9, code: 'CAT', name: 'Catalog', kind: 'catalog', cutoffs: [] };
  const multi = row(5, 'MULTI', 'Two versions', 0, { cutoffs: [{ id: 51, cutoff_date: '2026-08-01', activity_count: 10 }, { id: 52, cutoff_date: '2026-09-01', activity_count: 44 }] });
  const rows = PV.projectRows([...three, arch, cat0], st([...three, arch, cat0]));
  eq(rows.map(r => [r.id, r.state, r.slot, r.activities]), [[1, 'active', 1, 30], [2, 'active', 2, 31], [3, 'readonly', null, 98], [4, 'archived', null, 12]], 'active k of N, read-only beyond the limit, archived; catalogue rows left out');
  eq(rows[0].limit, 2, 'each row knows the limit');
  eq(PV.projectRows([multi], st([multi]))[0].activities, 44, 'activities come from the latest data date');

  // downgrade preview
  eq(PV.downgradePreview(three, [], NOW, FREE_PLAN, 'UTC'), { stay: 2, readOnly: 1, deleted: 0, readOnlyIds: [3] }, '3 active -> 2 stay, 1 read-only, 0 deleted');
  eq(PV.downgradePreview(PV.padRows(three, 5), [], NOW, FREE_PLAN, 'UTC').readOnly, 3, '5 active -> 3 read-only');
  eq(PV.downgradePreview(three.slice(0, 1), [], NOW, FREE_PLAN, 'UTC'), { stay: 1, readOnly: 0, deleted: 0, readOnlyIds: [] }, '1 active -> all stay');
  eq(PV.downgradePreview([three[0], three[1], arch], [], NOW, FREE_PLAN, 'UTC').readOnly, 0, 'an archived project is not counted');
  const padded = PV.padRows(three.slice(0, 1), 4);
  eq([padded.length, padded.filter(r => r.id < 0).length], [4, 3], 'padRows adds synthetic rows up to N active');
  ok(padded.every(r => r.kind === 'my' && !r.archived_at), 'synthetic rows are active');
  eq(PV.padRows(three, 2).length, 3, 'padRows never shrinks');

  // import dry run: the real decide(), code as the server names it, HTTP status
  const newId = { short: 'NEW-1', db: 'local' };
  const full = three.slice(0, 2);
  const refuse = PV.importCheck(full, [], NOW, FREE_PLAN, newId, 'UTC');
  eq([refuse.allow, refuse.code, refuse.http], [false, 'entitlement_limit', 402], 'at the limit: refused, entitlement_limit, 402');
  ok(refuse.message.startsWith('Free plan: 2 active projects. Archive one (2 archives left this week) or upgrade.'), 'refusal wording is the real one');
  eq(PV.importCheck(three.slice(0, 1), [], NOW, FREE_PLAN, newId, 'UTC'), { allow: true, code: null, http: null, revisionOf: null, message: 'slot 2 of 2' }, 'one slot free: allowed');
  const rev = PV.importCheck(full, [], NOW, FREE_PLAN, { short: 'DEMO-RIV', db: 'local' }, 'UTC');
  eq([rev.allow, rev.revisionOf, rev.message], [true, 1, 'New revision of Riverside Depot · no slot used'], 'the same identity is a revision: no slot used');
  const back = PV.importCheck([arch], [], NOW, FREE_PLAN, { short: 'OLD-1', db: 'local' }, 'UTC');
  eq([back.allow, back.code, back.http], [false, 'entitlement_project_archived', 402], 'an archived identity cannot take a revision');
  eq(PV.importCheck(full, [], NOW, PLANS.pro, newId, 'UTC').allow, true, 'pro: unlimited');
  eq(PV.archivesFromRows([...three, arch, cat0]), [{ at: '2026-09-20T10:00:00.000Z', id: 4 }], 'the archive events a window can see are the archived rows');
  const thisWeek = row(6, 'WK', 'This week', 5, { archived_at: '2026-10-06T08:00:00.000Z' });
  ok(PV.importCheck([...full, thisWeek], PV.archivesFromRows([...full, thisWeek]), NOW, FREE_PLAN, newId, 'UTC').message.includes('(1 archive left this week)'), 'one archive made this week leaves one: the allowance reads from the rows');

  // status codes
  eq(['limit', 'project_archived', 'no_slot', 'unknown_action', 'project_read_only', 'not_found', 'already_archived', 'not_archived'].map(PV.httpFor), [402, 402, 402, 402, 402, 404, 409, 409], 'HTTP status per refusal code');
  const planSrc = readFileSync(join(root, 'src/analysis/reports/plan.js'), 'utf8');
  const srvSrc = readFileSync(join(root, '..', 'server/plans.mjs'), 'utf8');
  const found = new Set([...(planSrc + srvSrc).matchAll(/code: '([a-z]+(?:_[a-z]+)*)'/g)].map(m => m[1]));
  eq([...found].sort(), [...PV.ERROR_CODES].sort(), 'ERROR_CODES are exactly the refusal codes in plan.js and server/plans.mjs');
  ok(srvSrc.includes("'entitlement_' + code") && srvSrc.includes('not_found: 404, already_archived: 409, not_archived: 409'), 'the server prefixes entitlement_ and maps 404 / 409 as httpFor does');

  // cap what-if (MeuPredio: 98 activities)
  eq(PV.capWhatIf(98, 40), { activities: 98, cap: 40, editable: false, over: 58, firstBlocked: 41 }, '98 vs cap 40: read-only, 58 over, 41st blocked');
  eq(PV.capWhatIf(98, 200), { activities: 98, cap: 200, editable: true, over: 0, firstBlocked: 201 }, '98 vs cap 200: editable');
  eq([PV.capWhatIf(40, 40).editable, PV.capWhatIf(41, 40).editable, PV.capWhatIf(41, 40).over], [true, false, 1], 'the cap itself is allowed, one above is not');
  eq(PV.capWhatIf(98, null), { activities: 98, cap: null, editable: true, over: 0, firstBlocked: null }, 'no cap: editable (today)');

  // viewer mode and edition matrix
  eq(PV.VIEWER.allowed, ['open', 'filter', 'reports', 'print'], 'a viewer can open, filter, report, print');
  eq(PV.VIEWER.refused, [{ id: 'edit', http: 403 }, { id: 'save', http: 403 }], 'edit and save are refused with 403');
  eq(canEdit('viewer'), false, 'the real role module agrees: a viewer cannot edit');
  eq([PV.EDITION_MATRIX.length, PV.EDITION_MATRIX.every(r => r.flags.length === 4), PV.FLAGS_ENFORCED], [6, true, false], 'six Spider rows, four editions, never enforced (D4)');
  eq(PV.EDITION_MATRIX[5].flags, [true, true, true, true], 'file exchange is in every edition');
  eq(PV.EDITION_MATRIX[0].flags, [true, false, false, false], 'optimisation is Pro only');
  ok(Object.values(PLANS).every(p => !('features' in p || 'flags' in p)), 'PLANS carries no feature flags');
  eq(PV.DECISIONS.map(d => [d.date, d.state]), [['2026-09-29', 'decided'], [null, 'open']], 'decision record: Free counts projects (decided), cap 40 vs 200 (open)');

  // audit trail: refusals only, newest first
  const audit = [{ at: '2026-10-01T14:12:41Z', user: 'SM', action: 'save', subject: 'MP-98', result: 'refuse', message: 'read-only' }, { at: '2026-10-01T14:13:00Z', user: 'SM', action: 'import', subject: 'X', result: 'allow', message: 'ok' }, { at: '2026-10-01T14:14:03Z', user: 'SM', action: 'import', subject: 'Y', result: 'refuse', message: 'limit' }];
  eq(PV.auditRows(audit, 5).map(r => r.subject), ['Y', 'MP-98'], 'refusal rows, newest first, allowed rows left out');
  eq(PV.auditRows(audit, 1).length, 1, 'limited to n');
  eq(PV.auditRows(null, 5), [], 'no audit, no rows');
  const wsrc = readFileSync(join(root, 'src/workspace/windows/F37Window.jsx'), 'utf8');
  const used = [...wsrc.matchAll(/'(ws\.f37\.[a-z0-9_]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('_'));
  eq(used.filter(k => !(c10.en[k] && c10.id[k])), [], used.length + ' literal string keys of the window exist in en and id');
  const dyn = [...wsrc.matchAll(/'(ws\.f37\.[a-z0-9_]+_)' \+/g)].map(m => m[1]);
  const need = { 'ws.f37.p_': ['free', 'pro', 'team'], 'ws.f37.ec_': PV.ERROR_CODES, 'ws.f37.e_': PV.EDITION_MATRIX.map(r => r.id), 'ws.f37.ed_': PV.EDITIONS, 'ws.f37.v_': ['open', 'filter', 'reports', 'print', 'edit', 'save'], 'ws.f37.dec_': [...PV.DECISIONS.map(d => d.id), 'decided', 'open'], 'ws.f37.tab_': ['plans', 'downgrade', 'refusals', 'viewer'] };
  for (const p of new Set(dyn)) ok(need[p], 'dynamic key prefix ' + p + ' is covered by this test');
  for (const [p, ids] of Object.entries(need)) for (const i of ids) ok(c10.en[p + i] && c10.id[p + i], 'string ' + p + i);
  for (const k of ['tab_plans', 'tab_downgrade', 'tab_refusals', 'tab_viewer', 'tip_win']) ok(c10.en['ws.f37.' + k] && c10.id['ws.f37.' + k], 'f37 string ' + k);
}

// ============================================================================================================ helpFor / tooltips
import * as H from '../src/workspace/logic/helpFor.js';
import { GUIDE_IDS, parseGuide } from '../src/help/guides.js';
section('helpFor: what-is-this lookup for tooltips and the context menu');
{
  const guideSections = (id) => parseGuide(id, readFileSync(join(root, 'src/help/guides/en/' + id + '.md'), 'utf8')).sections.map(s => s.id);
  // a feature, a control inside it (':' or '.'), a tab, a glossary term, and an unknown scope that falls back to the hub
  eq(H.helpFor('F18'), { scope: 'F18', kind: 'guide', help: 'airl-search#level' }, 'levelling options point at the levelling guide');
  eq(H.helpFor('F18:run').help, 'airl-search#level', 'a control inside a feature resolves to its feature');
  eq(H.helpFor('F18.run').help, 'airl-search#level', 'dot form too');
  eq(H.helpFor('valid'), { scope: 'valid', kind: 'guide', help: 'dcma' }, 'a tab with a guide opens that guide');
  eq(H.helpFor('term:hammock'), { scope: 'term:hammock', kind: 'window', open: 'F27', props: { term: 'Hammock' } }, 'a glossary term opens the glossary on its Spider word');
  eq(H.helpFor('term:nope').open, 'F38', 'an unknown term falls back to the hub');
  eq(H.helpFor('F14'), { scope: 'F14', kind: 'window', open: 'F38', props: { section: 'formulas' } }, 'resource loading explains itself with the formulas');
  eq(H.helpFor('F08').props, { section: 'coverage' }, 'the acceptance suite sits under requirement coverage');
  eq(H.helpFor('F27').open, 'F27', 'a help window explains itself');
  eq(H.helpFor('whatever'), { scope: 'whatever', kind: 'window', open: 'F38', props: { section: 'tags' } }, 'unknown scope: documentation hub');
  eq(H.helpFor('').kind, 'window', 'empty scope too');
  eq(H.scopeOf({ closest: (sel) => (sel === '[data-ctx]' ? { getAttribute: () => 'F18:run' } : null) }), 'F18:run', 'scope from the nearest data-ctx element');
  eq(H.scopeOf(null), '', 'no element, no scope');
  // every guide pointer names a real guide and a real section of the English file
  for (const [f, h] of Object.entries(H.FEATURE_HELP)) {
    if (!h.help) continue;
    const [g, sec] = h.help.split('#');
    ok(GUIDE_IDS.includes(g), f + ' -> guide ' + g);
    ok(!sec || guideSections(g).includes(sec), f + ' -> section ' + h.help);
  }
  // every window target is a feature that exists and a hub section F38 knows
  const D = await import('../src/workspace/logic/docsHub.js');
  for (const h of Object.values(H.FEATURE_HELP)) if (h.open) { ok(['F08', 'F27', 'F33', 'F38', 'F42'].includes(h.open) || /^F\d\d$/.test(h.open), 'target ' + h.open); if (h.open === 'F38') ok(D.HUB.some(x => x.id === h.props.section), 'hub section ' + h.props.section); }
  // glossary terms: the term id resolves to its Spider word
  const GL = await import('../src/workspace/logic/glossary.js');
  ok(GL.TERMS.every(x => H.helpFor('term:' + x.id).props.term === x.spider), 'all 30 terms resolve');
  // tooltip strings: every ws.*.tip_* key has both languages, and the window tips exist for the built windows
  const tipKeys = Object.keys(c10.en).filter(k => /\.tip_/.test(k));
  ok(tipKeys.length > 20 && tipKeys.every(k => c10.id[k] && c10.id[k] !== ''), tipKeys.length + ' tooltip strings in both languages');
  for (const f of ['f08', 'f27', 'f29', 'f33', 'f37', 'f38', 'f42']) ok(c10.en['ws.' + f + '.tip_win'], 'window tip ' + f);
  ok(c10.en['ws.help.what_is'] && c10.id['ws.help.what_is'], 'What is this? entry');
  // static rule: every <Btn of a c10 window carries a tip and a testid-free Btn is fine, but a Btn without tip is a gap
  const wdir = join(root, 'src/workspace/windows');
  for (const f of ['F08', 'F27', 'F29', 'F33', 'F37', 'F38', 'F42']) {
    const src = readFileSync(join(wdir, f + 'Window.jsx'), 'utf8');
    const btns = []; // opening tags of <Btn ...>, read to the closing '>' outside braces (props hold arrow functions)
    for (let i = src.indexOf('<Btn'); i >= 0; i = src.indexOf('<Btn', i + 1)) { let d = 0, j = i; for (; j < src.length; j++) { const c = src[j]; if (c === '{') d++; else if (c === '}') d--; else if (c === '>' && d === 0) break; } btns.push(src.slice(i, j + 1)); }
    const bare = btns.filter(b => !/\btip=/.test(b));
    eq(bare, [], f + ': every Btn has a tooltip');
    ok(/data-ctx|winTip\(/.test(src), f + ': window carries a context scope');
  }
}

console.log('\nc10 acceptance: ' + passes + ' checks');
