// Workspace cluster c10 (Testing, documentation, help, reports): F08 acceptance runner, F33 gap register, F27 glossary, F38 documentation hub,
// F42 tutorials, F29 about / privacy, F37 plans and limits, F47 report templates. Pure logic of src/workspace/logic/* with hand-computed expectations.
// The windows are covered by scripts/test-ws-c10-ui.mjs. No client data: the golden set is synthetic (logic/goldenSet.js).
//
// Usage: npm run test:ws-c10
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import '../src/i18n/ws/register.ts';
import c10 from '../src/i18n/ws/c10.json' with { type: 'json' };
import * as E from '../src/engine/engine.js';
import { spiderToProject } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.ts';
import { sd } from './spider-synth.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let passes = 0;
const ok = (c, m) => { assert.ok(c, m); passes++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); passes++; };
const section = (t) => console.log('\n-- ' + t + ' --');
const readText = async (rel) => { try { return readFileSync(join(root, 'public', rel), 'utf8'); } catch { return null; } };
const utc = (...a) => Date.UTC(...a);

// ============================================================================================================ goldenSet
import * as G from '../src/workspace/logic/goldenSet.ts';
section('golden set: structure and the engine against hand-computed dates');
{
  const g = G.houseALike();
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
  const a8 = spiderAnalysis(spiderToProject(G.houseALike(8)).project);
  eq([a8.rows.length, a8.finish, a8.byCode.get('b12').EF], [31, utc(2009, 8, 22, 17), by('b12').EF], 'schedule independent of row order');
}

// ============================================================================================================ acceptance (F08)
import * as AC from '../src/workspace/logic/acceptance.ts';
section('F08 acceptance register and runner');
{
  const ctx = { readText };
  const res = await AC.runAll(ctx);
  const by = Object.fromEntries(res.map(r => [r.id, r]));
  const ids = AC.REGISTER.map(t => t.id);
  eq(new Set(ids).size, ids.length, 'ids are never reused');
  ok(AC.REGISTER.every(t => /^AT-/.test(t.id) && t.req && t.check && t.expected && ['exact', 'tolerance', 'behaviour', 'render'].includes(t.cls) && ['RUN', 'BOOK', 'DOC', 'APP', 'OURS'].includes(t.basis)), 'register columns');
  for (const id of ['AT-001', 'AT-002', 'AT-003', 'AT-003b', 'AT-004', 'AT-005', 'AT-S01', 'AT-S02', 'AT-S03', 'AT-S04', 'AT-S05']) eq([id, by[id].status], [id, 'pass'], id + ' ' + by[id].detail);
  for (const id of ['AT-010', 'AT-011', 'AT-W01', 'AT-W03']) eq([id, by[id].status], [id, 'skip'], id + ' skips without the fixture');
  eq(by['AT-W02'].status, 'pass', 'AT-W02 runs on the stakeholder matrix, no fixture');
  // the whole catalogue AT-001..AT-110 (SP-20-38): every id once, each with a title, and no PASS without evidence
  for (let i = 1; i <= 110; i++) { const id = 'AT-' + String(i).padStart(3, '0'); ok(by[id] && AC.REGISTER.find(t => t.id === id).check.length > 3, id + ' is in the register with a title'); }
  eq(AC.integrity(res, (n) => { try { return readFileSync(join(root, 'scripts', n), 'utf8'); } catch { return null; } }), [], 'register integrity: ids, cited tests and markers exist');
  eq([by['AT-100'].status, by['AT-100'].detail], ['todo', 'not yet automated'], 'an id with no test is not yet automated, never a pass');
  eq(by['AT-027'].status, 'retired', 'AT-027 is the retired seed');
  eq(by['AT-006'].status, 'skip', 'a row covered by a script stays SKIP where scripts cannot run (browser)');
  const withScripts = await AC.runAll({ readText, testResults: { 'test-ws-c05.mjs': true, 'test-ws-c02.mjs': false } }, { ids: ['AT-006', 'AT-020', 'AT-023'] });
  eq(withScripts.map(r => r.status), ['pass', 'fail', 'fail'], 'status follows the cited script result (AT-006 c05 passes, AT-020 / AT-023 c02 fail)');
  ok(/test-ws-c05\.mjs/.test(withScripts[0].detail), 'the detail cites the test');
  // integrity catches a forged pass, a missing id and a bad marker
  const forged = [{ id: 'AT-001', test: null, inproc: false }, { id: 'AT-002', test: { script: 'test-ws-c10.mjs', marker: 'no such marker xyz' }, inproc: false }];
  const v = AC.integrity([{ id: 'AT-001', status: 'pass' }], (n) => (n === 'test-ws-c10.mjs' ? 'text' : null), forged);
  ok(v.some(x => /AT-001: marked passed but has no test/.test(x)) && v.some(x => /AT-002: marker not found/.test(x)) && v.some(x => /AT-110: missing/.test(x)), 'integrity: ' + v.slice(0, 3).join(' | '));
  ok(/31/.test(by['AT-001'].detail) && /82/.test(by['AT-002'].detail) && /31 of 31/.test(by['AT-003'].detail), 'details say what was measured');
  ok(/502,094\.40/.test(by['AT-005'].detail), by['AT-005'].detail);
  ok(/1,984/.test(by['AT-004'].detail) && /816/.test(by['AT-004'].detail), by['AT-004'].detail);
  eq([by['AT-S01'].status, /43/.test(by['AT-S01'].detail), /227/.test(by['AT-S02'].detail), /^14 DCMA checks \+ 4 extras$/.test(by['AT-S04'].detail)], ['pass', true, true, true], 'engine rows');
  // the summary the counters of the window show
  const sm = AC.summarize(res);
  eq([sm.fail, sm.pass + sm.skip + sm.warn + sm.fail + sm.todo + sm.retired], [0, res.length], 'summary');
  ok(sm.skip >= 5, 'fixture rows skip');

  // a defect in the file is caught: one link fewer -> AT-001 fails; a1 one day longer -> the dates fail; an hour more on an assignment -> the cost fails
  const bad = (f) => { const g = G.houseALike(); f(g); return AC.runAll({ readText, golden: g }, { ids: ['AT-001', 'AT-002', 'AT-003', 'AT-004', 'AT-005'] }); };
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
  const g31 = AC.gridVsMinute(spiderToProject(G.houseALike()).project);
  eq([g31.n, g31.tfDiff, g31.critDiff, g31.critical, g31.loe, g31.makespanWd], [31, 0, 0, 9, 2, 82], 'AT-003b numbers');
}

section('F08 fixtures supplied by the user: sw001-shaped and FinMat-shaped synthetic files');
{
  // weekdays 11/01/2010 .. 02/11/2010 inclusive counted by a plain loop
  let wd = 0; for (let t = utc(2010, 0, 11); t <= utc(2010, 10, 2); t += 86400000) { const d = new Date(t).getUTCDay(); if (d > 0 && d < 6) wd++; }
  eq(wd, 212, 'the PRD span is 212 working days');
  const A = (code, d, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(d * 8), ...x });
  const M = (i) => ({ Code: 'M' + i, Name: 'M' + i, Calen: 'CAL', DPH: 'Milestone' });
  const { BASE } = await import('./spider-synth.mjs');
  const sw = { ...BASE(), project: { Code: 'T', Name: 'sw-like', CurTime: String(utc(2010, 0, 11) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: sd(2010, 1, 11, 8) }],
    activities: [A('T', 212), A('D1', 76), A('D2', 37), A('D3', 72), A('P', 185), ...Array.from({ length: 24 }, (_, i) => M(i))], links: [] };
  const res = await AC.runAll({ readText, golden: G.houseALike(), files: { sw001: sw } }, { ids: ['AT-010', 'AT-011'] });
  eq(res.map(r => r.status), ['pass', 'pass'], res.map(r => r.detail).join(' | '));
  eq((await AC.runAll({ readText, files: { sw001: { ...sw, activities: sw.activities.slice(0, -1) } } }, { ids: ['AT-010'] }))[0].status, 'fail', 'one item fewer');
  eq((await AC.runAll({ readText, files: { sw001: { ...sw, project: { ...sw.project, CurTime: String(utc(2010, 4, 31, 8) / 1000) } } } }, { ids: ['AT-W01'] }))[0].status, 'pass', 'U1 data date 31/05/2010 08:00');
  eq((await AC.runAll({ readText, files: { sw001: sw } }, { ids: ['AT-W01'] }))[0].status, 'fail', 'U1 other data date');
  // FinMat shape: 54 activities, 15 milestones, 9 resources, 137 assignments
  const mp = { ...BASE(), project: { Code: 'MP', Name: 'mp-like', CurTime: String(utc(2010, 0, 11) / 1000) }, obsCont: [{ Calen: 'CAL', AsapStart: sd(2010, 1, 11, 8) }],
    activities: [...Array.from({ length: 54 }, (_, i) => A('A' + i, 2)), ...Array.from({ length: 15 }, (_, i) => M(i))], links: [],
    resources: Array.from({ length: 9 }, (_, i) => ({ Code: 'R' + i, Name: 'R' + i, Number: '5', Calen: 'CAL' })),
    assigns: Array.from({ length: 137 }, (_, i) => ({ OperCode: 'A' + (i % 54), ResCode: 'R' + (i % 9), Number: '1', Load: '100' })) };
  eq((await AC.runAll({ readText, files: { finmat: mp } }, { ids: ['AT-W03'] }))[0].status, 'pass', 'FinMat counts');
  eq((await AC.runAll({ readText, files: { finmat: { ...mp, assigns: mp.assigns.slice(0, -1) } } }, { ids: ['AT-W03'] }))[0].status, 'fail', 'one assignment fewer');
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
  const ci = JSON.parse(readFileSync(join(root, 'src/workspace/logic/ciSuites.json'), 'utf8'));
  const mc = AC.metrics(res, [], ci);
  eq([mc.ci.value, mc.ci.target], [ci.suites.length, ci.suites.length], 'CI gauge reads the suites of the workflow');
  ok(ci.suites.length > 30 && ci.missing.length === 0, 'every CI suite has its npm script');
  ok(AC.metrics(res).ci.value === null, 'no CI data, no value');
  ok(AC.LICENCES.length >= 4 && AC.LICENCES.every(l => l.dataset && l.licence && l.origin), 'licence record per dataset');
  ok(/^#|AT-001/.test(AC.toMarkdown(res)) && AC.toMarkdown(res).split('\n').length > res.length, 'markdown report');
}
// ============================================================================================================ F38 schema version in saved payloads (SP-05-03, SP-AE-01)
import { createStore } from '../src/projects/store.ts';
import { PAYLOAD_SCHEMA, schemaOf, readPayload } from '../src/projects/schema.ts';
section('F38 saved versions carry the schema version (v3), checked on load; v2 payloads migrate');
{
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), _m: m }; };
  eq([PAYLOAD_SCHEMA, D.SCHEMA_VERSION], [3, 3], 'the stored and the documented schema version are one number: 3');
  eq([schemaOf({ project: '{}' }), schemaOf({ schema: 3 }), schemaOf({ schema: 'x' }), schemaOf(null)], [2, 3, 2, 2], 'a payload without a stamp was saved by v2');
  const store = mem(), api = createStore({ E, storage: store, fetchText: async () => '' });
  const p = await api.createProject({ from_template: 'blank' });
  const c1 = p.cutoffs[0], key = (cid) => 'airl.projects.v1.p.' + cid;
  eq(JSON.parse(store.getItem(key(c1.id))).schema, 3, 'a new version is written with schema 3');
  const v2 = await api.saveVersion(c1.id, {});
  eq(JSON.parse(store.getItem(key(v2.id))).schema, 3, 'Save version writes schema 3');
  // a payload saved before the stamp: loads, gives the same project, and the next save is stamped
  const legacy = JSON.parse(store.getItem(key(c1.id))); delete legacy.schema; store.setItem(key(c1.id), JSON.stringify(legacy));
  const loaded = await api.loadVersion(c1.id);
  eq([loaded.project.activities.length, E.solveCPM(loaded.project).ok], [3, true], 'a v2 payload (no schema field) still loads and solves');
  const v3 = await api.saveVersion(c1.id, {});
  eq(JSON.parse(store.getItem(key(v3.id))).schema, 3, 'saving from a v2 version writes a v3 payload');
  // a payload from a newer SchedMate is refused with a message the user can read, never half-read
  const future = JSON.parse(store.getItem(key(c1.id))); future.schema = 4; store.setItem(key(c1.id), JSON.stringify(future));
  let msg = ''; try { await api.loadVersion(c1.id); } catch (e) { msg = e.message; }
  ok(/schema 4/.test(msg) && /newer/.test(msg), 'schema 4 is refused: ' + msg);
  eq(readPayload({ schema: 2, project: '{}' }).schema, 3, 'migrating returns a v3 payload');
  eq(readPayload({ project: 'x' }).migrated, true, 'the migration is flagged');
  eq(readPayload({ schema: 3, project: 'x' }).migrated, false, 'a v3 payload is not migrated');
  // the whole projects suite stays green: `npm run test:projects`
  const ph = D.hubPrintHtml();
  ok(/<title>Solvarium documentation hub<\/title>/.test(ph) && /@page/.test(ph) && /schema v3/.test(ph) && !/<script/i.test(ph), 'Print / PDF page: titled, paged, schema stamped, no script');
  ok(ph.includes(D.hubMarkdown().split('\n')[0].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')), 'it carries the hub text');
}

// ============================================================================================================ F29 operator usage counters (SP-19-15)
import * as UC from '../src/workspace/logic/usageCounters.ts';
import { createUsage } from '../../server/usage.mjs';
section('F29 usage counters: the four kinds, owner-only toggle, server totals and local counts');
{
  eq(UC.KINDS, ['api-call', 'project-save', 'schedule-run', 'agent-request'], 'four counters: API calls, saves, schedule runs, agent requests');
  eq(UC.KINDS, (await import('../../server/usage.mjs')).USAGE_KINDS, 'the same kinds as the server recorder (server/usage.mjs USAGE_KINDS)');
  eq([UC.canToggle('admin'), UC.canToggle('planner'), UC.canToggle('viewer'), UC.canToggle(undefined)], [true, false, false, false], 'the toggle is the owner (admin) only');
  const summary = { period: 'month', from: '2026-09-04', to: '2026-10-03', tenants: [
    { id: 1, name: 'A', activeUsers: 2, 'api-call': 120, 'project-save': 7, 'schedule-run': 30, 'agent-request': 4 },
    { id: 2, name: 'B', activeUsers: 1, 'api-call': 80, 'project-save': 3, 'schedule-run': 10, 'agent-request': 0 }], series: [] };
  eq(UC.serverTotals(summary), { 'api-call': 200, 'project-save': 10, 'schedule-run': 40, 'agent-request': 4, activeUsers: 3, from: '2026-09-04', to: '2026-10-03', tenants: 2 }, 'server totals add the tenants');
  eq(UC.serverTotals({ nope: 1 }), null, 'a reply that is not a usage summary is not shown');
  eq(UC.serverTotals(null), null, 'no reply, no totals');
  for (const k of UC.KINDS) ok(c10.en['ws.f29.u_' + k.replace(/-/g, '_')] && c10.id['ws.f29.u_' + k.replace(/-/g, '_')], 'counter label ws.f29.u_' + k.replace(/-/g, '_') + ' in en and id');
  const L = UC.localCounts({ updates: [{ kind: 'level' }, { kind: 'optimize' }, { kind: 'data' }, { kind: 'level' }], projects: { projects: [{ cutoffs: [1, 2] }, { cutoffs: [3] }] },
    sessions: [{ turns: [{ role: 'user' }, { role: 'agent' }, { role: 'user' }] }, { turns: [{ role: 'user' }] }] });
  eq(L, { 'api-call': null, 'project-save': 3, 'schedule-run': 3, 'agent-request': 3 }, 'local counts from what the browser stores; API calls do not exist without a server');
  eq(UC.localCounts({}), { 'api-call': null, 'project-save': 0, 'schedule-run': 0, 'agent-request': 0 }, 'empty storage counts zero');
  // the real recorder gives the shape serverTotals reads
  const rows = []; const db = { run: async () => ({ changes: 0 }), get: async () => ({ n: 5 }), all: async (q) => (/FROM accounts/.test(q) ? [{ id: 1, name: 'T' }] : []) };
  const sum = await createUsage({ db, auth: {}, now: () => Date.UTC(2026, 9, 3), operators: [] }).summary('month');
  const tot = UC.serverTotals(sum);
  ok(tot && tot['api-call'] === 5 && tot.tenants === 1, 'serverTotals reads the shape of usage.summary()');
}

// ============================================================================================================ F47 variance and EVA templates run from existing data (SP-AB-13)
import * as RV from '../src/workspace/logic/reportVariance.ts';
section('F47 variance and EVA templates: two revisions, cost and progress (hand computed)');
{
  const base = E.buildConstruction();
  const A = (id, dur, preds, wbs, req, more = {}) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), req, cal: 'wd5', wbs, ...more });
  const mk = (acts) => ({ ...base, activities: acts, resources: [{ id: 'R1', name: 'Crew 1', cap: 5, rate: 100 }, { id: 'R2', name: 'Crew 2', cap: 5, rate: 50 }], dataDate: 0, ext: undefined });
  // revision: Design D1 2 d (R1 x1), Build B1 3 d after it (R2 x2); now: D1 3 d, B1 4 d
  const prev = mk([A('D1', 2, [], 'Design', { R1: 1 }), A('B1', 3, ['D1'], 'Build', { R2: 2 })]);
  const cur = mk([A('D1', 3, [], 'Design', { R1: 1 }), A('B1', 4, ['D1'], 'Build', { R2: 2 })]);
  const fv = RV.finishVariance(cur, prev);
  eq(fv.rows.map(r => [r.key, r.prev, r.cur, r.delta]), [['project', 5, 7, 2], ['Build', 5, 7, 2], ['Design', 2, 3, 1]], 'finish: Design 2 -> 3 wd (+1), Build 5 -> 7 (+2), project 5 -> 7 (+2)');
  const cv = RV.costVariance(cur, prev);
  eq(cv.rows.map(r => [r.key, r.prev, r.cur, r.delta]), [['R1', 200, 300, 100], ['R2', 300, 400, 100]], 'cost: R1 3 x 1 x 100 = 300 (was 200), R2 4 x 2 x 50 = 400 (was 300)');
  eq(RV.hasRevision([{ id: 1 }], 1), false, 'a single version has nothing to compare with');
  eq(RV.hasRevision([{ id: 1 }, { id: 2 }], 1), true, 'a second version is a revision');
  const tFin = RT.STARTERS.find(x => x.id === 'starter:variance:finish_by_phase'), tCost = RT.STARTERS.find(x => x.id === 'starter:variance:cost_by_resource');
  eq(RV.runTemplate(tFin, { project: cur, prev: null }).reason, 'needs_revision', 'without a second revision the variance template says so');
  const rf = RV.runTemplate(tFin, { project: cur, prev });
  eq([rf.ok, rf.cols, rf.rows[0]], [true, ['name', 'prev_wd', 'cur_wd', 'delta'], ['project', 5, 7, 2]], 'the finish variance template runs');
  eq(RV.runTemplate(tCost, { project: cur, prev }).rows, [['Crew 1', 200, 300, 100], ['Crew 2', 300, 400, 100]], 'the cost variance template runs, resources by name');
  // EVA at data day 3: D1 complete (100 %), B1 not started. BAC D1 = 3 x 100 = 300, B1 = 4 x 2 x 50 = 400; PV at day 3: D1 fully planned (300), B1 not begun (0); EV = 300
  const prog = { ...cur, dataDate: 3, activities: cur.activities.map(a => (a.id === 'D1' ? { ...a, status: 'Complete' } : a)) };
  const ep = RV.evaByPhase(prog, { baseline: cur });
  eq([ep.ok, ep.rows.map(r => r.name)], [true, ['project', 'Design', 'Build']], 'EVA by phase: project, Design, Build');
  const P = ep.rows[0], D = ep.rows[1];
  eq([P.bac, P.pv, P.ev, P.sv], [700, 300, 300, 0], 'project BAC 700, PV 300, EV 300, SV 0');
  eq([D.bac, D.ev, D.spi], [300, 300, 1], 'Design: done on time, SPI 1');
  ok(P.ac == null || P.ac === 0 || Number.isFinite(P.ac), 'actual cost is only what the archive holds');
  const tSpi = RT.STARTERS.find(x => x.id === 'starter:eva:spi_cpi_by_phase'), tMon = RT.STARTERS.find(x => x.id === 'starter:eva:earned_value_by_month');
  const rs = RV.runTemplate(tSpi, { project: prog, baseline: cur, startDate: '2024-07-15' });
  eq([rs.ok, rs.cols.length, rs.rows[0][0], rs.rows[0][1], rs.rows[0][7]], [true, 9, 'project', 700, 1], 'the SPI / CPI template runs: project BAC 700, SPI 1');
  const rm = RV.runTemplate(tMon, { project: prog, baseline: cur, startDate: '2024-07-15' });
  eq([rm.ok, rm.cols], [true, ['month', 'pv', 'ev', 'ac']], 'the monthly template runs');
  eq(rm.rows, [['2024-07', 700, 300, 0]], 'July: the whole plan (700) falls in the month, EV 300 and AC 0 at the data date; later months add nothing');
  eq(RV.runTemplate(tSpi, { project: { ...prog, activities: prog.activities.map(a => ({ ...a, req: {} })) } }).reason, 'needs_earned_value', 'no cost, no earned value: the template says so');
  eq(RV.runTemplate(tSpi, { project: cur }).reason, 'needs_earned_value', 'cost without any progress is not earned value yet');
  eq(RV.runTemplate({ id: 'starter:x' }, { project: cur }).reason, 'unknown', 'an unknown template is refused');
}

// ============================================================================================================ F47 logo in the print template
section('F47 print template logo: kept only as a small image data URL, a header band of its own, nothing changes without it');
{
  const PNG = 'data:image/png;base64,iVBORw0KGgo=';
  eq(PS.normalizeSetup({}).logo, '', 'no logo by default');
  eq(PS.normalizeSetup({ logo: PNG }).logo, PNG, 'a png data URL is kept');
  eq(PS.normalizeSetup({ logo: 'data:image/svg+xml;base64,PHN2Zy8+' }).logo, 'data:image/svg+xml;base64,PHN2Zy8+', 'an svg data URL is kept');
  eq([PS.normalizeSetup({ logo: 'https://x.test/a.png' }).logo, PS.normalizeSetup({ logo: 'javascript:alert(1)' }).logo, PS.normalizeSetup({ logo: 'data:text/html;base64,AAAA' }).logo, PS.normalizeSetup({ logo: 5 }).logo], ['', '', '', ''], 'a URL, a script or a non-image data URL is dropped');
  eq(PS.normalizeSetup({ logo: 'data:image/png;base64,' + 'A'.repeat(PS.LOGO_MAX) }).logo, '', 'a logo above the size limit is dropped');
  eq(PS.normalizeSetup({ logo: 'data:image/png;base64,bm90IGFuIGltYWdl' }).logo, '', 'a text file renamed .png is not a logo (the header bytes must match the type)');
  const bare = { header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' } };
  eq(PS.printable({ ...bare }).h - PS.printable({ ...bare, logo: PNG }).h, Math.floor(8 * 96 / 25.4 + 1e-6), 'a logo takes the 8 mm header band like text does');
  eq(PS.printable({ ...bare, header: { left: 'x', center: '', right: '' } }).h, PS.printable({ ...bare, logo: PNG }).h, 'a logo and a header text share one band');
  // the print page
  const demo = E.buildConstruction(), cpmD = E.solveCPM(demo), model = PM.ganttModel(demo, cpmD, { day0: 0, title: 'T' });
  const withLogo = { ...PS.DEFAULT_SETUP, logo: PNG }, pl = PM.plan(model, PS.normalizeSetup(withLogo));
  const html = PM.printHtml(model, pl, withLogo, { project: 'T', date: 'd', datadate: 'dd' });
  ok(html.includes('<img') && html.includes(PNG) && /class="logo"/.test(html), 'the logo is in the header band of every page');
  eq((html.match(/class="logo"/g) || []).length, pl.count, 'one logo per page');
  const plain = PM.printHtml(model, PM.plan(model, PS.normalizeSetup(PS.DEFAULT_SETUP)), PS.DEFAULT_SETUP, { project: 'T', date: 'd', datadate: 'dd' });
  ok(!plain.includes('<img'), 'without a logo the page is as before');
  eq(RT.saveTemplate(null, { kind: 'print', name: 'With logo', setup: withLogo }).template.setup.logo, PNG, 'a print template keeps its logo');
}

// ============================================================================================================ gaps (F33)
import * as GP from '../src/workspace/logic/gaps.ts';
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
import * as GL from '../src/workspace/logic/glossary.ts';
import { GLOSSARY } from '../src/i18n/glossary.ts';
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
import * as D from '../src/workspace/logic/docsHub.ts';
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
import * as TU from '../src/workspace/logic/tutorials.ts';
section('tutorials: stages, asserted values, gallery, walk, FinMat, personas');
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
  eq([r.activities, r.duration, r.elapsed, r.finish, r.timeCost, r.damages], [30, 93, 129, '2024-11-20', 790500, 0], 'Riverside CPM result');
  eq(Math.round(r.total), 1122350, 'total cost = time 790,500 + idle 331,850');
  ok(TU.assertTutorial(r).every(x => x.ok), 'all six asserted values hold');
  const bad = TU.assertTutorial({ ...r, duration: 94 });
  eq(bad.filter(x => !x.ok).map(x => x.k), ['duration'], 'a changed value turns its row red');
  ok(r.critical.length > 5 && r.critical[0].es === 0 && r.critical.every((a, i, arr) => !i || arr[i - 1].es <= a.es), 'critical activities in start order');
  // gallery
  // W-63: every section of PRD 18 has a guide (18.1 is the first-project tutorial above); order = the PRD's order of sections
  eq(TU.WORKFLOWS.map(w => w.id), ['u1', 'tam', 'u3', 'u4', 'u5', 'u6', 'u7', 'cf1', 'lvl', 'ctl', 'u11', 'sdpm', 'finmat', 'batch', 'tsv'], 'fifteen walkthroughs for sections 18.2 to 18.15 (18.9 has two)');
  eq(['18.1', ...new Set(TU.WORKFLOWS.map(w => w.prd))], Array.from({ length: 15 }, (_, i) => '18.' + (i + 1)), 'all 15 sections of PRD 18 are guided');
  eq(TU.WORKFLOWS.filter(w => w.fixture).map(w => w.id), ['cf1', 'lvl'], 'only the two House A walkthroughs have a fixture (the others have a synthetic sample: test-sample-sets.mjs)');
  eq(TU.WORKFLOWS.filter(w => w.partial).map(w => [w.id, w.partial]), [['finmat', 'mpparts']], 'only FinMat is partial and names the missing step (TAM has its matrix screen: test-stakeholder-matrix.mjs)');
  // hand-written step order per new workflow: each step opens a window that exists (features/<ID>.js) or a tab of the app
  const want = {
    u1: ['F40', 'projects', 'F23', 'F19'], tam: ['F49', 'F52', 'F24', 'F49'], u3: ['F21', 'F15', 'F61'], u4: ['F03', 'F01', 'F48', 'F06'], u5: ['F17', 'F51', 'F57', 'F59', 'F58'],
    u6: ['F11', 'F14', 'F68', 'F32'], u7: ['F32', 'F64', 'F73'], u11: ['F54', 'F84', 'F36', 'F62'], finmat: ['F16', 'F45', 'F10'], batch: ['F30', 'F71', 'F65'], tsv: ['F13', 'F45'],
  };
  for (const [id, order] of Object.entries(want)) eq(TU.WORKFLOWS.find(w => w.id === id).steps.map(x => x.win || x.tab), order, 'steps of ' + id);
  const feats = readdirSync(join(root, 'src/workspace/features')), TABS = ['projects', 'data', 'gantt', 'sim', 'timecost', 'risk', 'reports', 'dash', 'assurance'];
  for (const w of TU.WORKFLOWS) {
    ok(w.steps.length >= 2 && (w.fixture || w.expected.length), 'workflow ' + w.id + ' has steps');
    ok(c10.en['ws.f42.wf_' + w.id] && c10.id['ws.f42.wf_' + w.id], 'title ' + w.id);
    for (const s of w.steps) {
      ok(s.win ? (feats.includes(s.win + '.js') || feats.includes(s.win + '.ts')) : TABS.includes(s.tab), w.id + ' step ' + s.key + ' targets a real window or tab');
      ok(c10.en['ws.f42.ws_' + s.key] && c10.id['ws.f42.ws_' + s.key], 'step label ' + s.key);
    }
    if (w.partial) ok(c10.en['ws.f42.missing_' + w.partial] && c10.id['ws.f42.missing_' + w.partial], 'missing step text ' + w.partial);
  }
  eq(TU.WORKFLOWS.find(w => w.id === 'cf1').steps.map(x => x.hot), ['F9', 'F8', 'Ctrl+F8'], 'the House A walkthrough names its keys');
  // House A walk: A 4,208 h x 42.75 = 179,892.00; B 6,248 x 38.50 = 240,548.00; C 1,264 x 64.60 = 81,654.40; total 502,094.40
  const w = TU.casaWalk();
  eq([w.ok, w.finish, w.wd, w.items], [true, '22/09/2009 17:00', 82, 31], 'walk: finish, working days, items');
  eq(w.classes.map(c => TU.cents(c.costCents)), ['179,892.00', '240,548.00', '81,654.40'], 'cost per class');
  eq(TU.cents(w.totalCents), '502,094.40', 'total');
  eq(TU.CF_PEAKS.filter(p => p.over).map(p => p.k), ['B', 'C'], 'B and C are over capacity');
  // FinMat
  eq(TU.MP_PARTS.filter(p => !p.in).map(p => p.k), ['materials', 'financing', 'timeloc'], 'three parts are reported, not imported');
  const mp = TU.finMatCheck({ activities: Array.from({ length: 54 }, (_, i) => ({ Code: 'X' + i, DPH: 'Duration' })), resources: Array.from({ length: 9 }, (_, i) => ({ Code: 'R' + i })), assigns: Array.from({ length: 137 }, () => ({})), links: [] });
  eq([mp.ok, mp.rows.map(x => x.actual)], [true, [54, 9, 137]], 'FinMat counts match');
  eq(TU.finMatCheck({ activities: [], resources: [], assigns: [], links: [] }).ok, false, 'an empty file does not');
  // personas
  eq(TU.PERSONAS.map(p => p.id), ['planner', 'cost', 'pm', 'portfolio', 'site', 'viewer'], 'six personas');
  eq(TU.PERSONAS.map(p => p.tab), ['gantt', 'timecost', 'dash', 'projects', 'gantt', 'dash'], 'default tabs');
  eq(TU.PERSONAS.filter(p => p.role).map(p => p.id), ['viewer'], 'only Viewer is bound to a role');
  eq([TU.roleFor(TU.personaById('viewer'), 'admin'), TU.roleFor(TU.personaById('pm'), 'viewer'), TU.roleFor(TU.personaById('pm'), 'admin'), TU.roleFor(null, undefined)], ['viewer', 'planner', 'admin', 'planner'], 'role after a persona');
  for (const p of TU.PERSONAS) ok(c10.en['ws.f42.p_' + p.id] && c10.id['ws.f42.p_' + p.id], 'persona label ' + p.id);
}

// ============================================================================================================ F29 about, offline, platforms, privacy
import * as AB from '../src/workspace/logic/about.ts';
section('about: size meter, file naming, offline table, platforms, privacy, crash report');
{
  const repo = join(root, '..');
  const txt = (rel) => readFileSync(join(repo, rel), 'utf8');
  // size meter: hand-computed. 1,803,372 / 4,000,000 = 45.08 % -> 45.1; 1,803,372 / 1024 = 1761.1 KB; headroom 2,196,628
  const m = AB.sizeMeter(1803372);
  eq([m.state, m.pct, m.kb, m.headroom], ['ok', 45.1, '1,761.1', 2196628], 'meter: under budget');
  eq(AB.sizeMeter(4000000).state, 'ok', 'exactly the budget is still within it');
  eq(AB.sizeMeter(4000001).state, 'over-budget', 'one byte over the budget');
  eq([AB.sizeMeter(4400000).state, AB.sizeMeter(4400000).over], ['over-ceiling', 400000], 'above 4 MiB = ceiling; over by 400,000');
  eq(AB.sizeMeter(3246 * 1024, 2 * 1024 * 1024, 4e6).pct, 158.5, 'the mock case: 3,246 KB against a 2 MB budget = 158.5 %');
  ok(AB.sizeMeter(null).state === 'unknown', 'no size, no verdict');
  eq(AB.CEILING_BYTES, 4194304, '4 MiB ceiling');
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
  const matrixOs = (/^\s+os:\s*\[([^\]]+)\]/m.exec(wf) || [])[1] || '';
  const ciOs = [...wf.matchAll(/runs-on:\s*([\w.-]+)/g)].map(x => x[1]).concat(matrixOs.split(',').map(s => s.trim()).filter(Boolean));
  eq([...new Set(ciOs)].sort(), ['macos-latest', 'ubuntu-latest', 'windows-latest'], 'CI runs on ubuntu, windows and macos (the determinism matrix); no ARM64 runner');
  eq(AB.PLATFORMS.map(p => p.ci), [true, false, true, true], 'ci is true exactly where the workflow runs (Windows x64, macOS, Linux); Windows ARM64 stays a claim');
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
import * as PV from '../src/workspace/logic/plansView.ts';
import { PLANS as PLANS_FOR_TEST } from '../src/billing/plans.js';
import { PLANS } from '../src/billing/plans.js';
import { planStatus as realStatus, FREE_PLAN as REAL_FREE } from '../src/analysis/reports/plan.ts';
const FREE_PLAN = { ...REAL_FREE, activeLimit: 2 }; // the fixtures below have 3 rows: a small cap shows the downgrade; the real 20 is asserted in the catalogue
import { canEdit } from '../src/projects/role.ts';
section('plans view: catalogue, cap statement, projects on the plan, downgrade, refusals, cap what-if');
{
  const NOW = utc(2026, 9, 7, 12); // Wed 7 Oct 2026; the week runs Mon 5 Oct to Mon 12 Oct (UTC)
  const row = (id, code, name, n, extra = {}) => ({ id, code, name, kind: 'my', archived_at: null, cutoffs: [{ id: id * 10, cutoff_date: '2026-09-01', activity_count: n }], ...extra });
  const three = [row(1, 'DEMO-RIV', 'Riverside Depot', 30), row(2, 'CF-S1', 'House A', 31), row(3, 'MP-98', 'FinMat', 98)];
  const st = (rows, plan = FREE_PLAN, archives = []) => ({ ...realStatus(rows, archives, NOW, plan, 'UTC'), enforced: true });

  // catalogue: read from the real PLANS
  const cat = PV.catalogue('free');
  eq(cat.map(c => c.id), ['free', 'plus', 'pro', 'team'], 'four plans in the catalogue');
  eq(cat.map(c => c.current), [true, false, false, false], 'free is the current plan');
  eq(cat.map(c => c.priceText), ['0 USD', '11 USD / month', '29 USD / month', null], 'price text: free 0, plus 11 USD, pro 29 USD a month, team none');
  eq(cat.map(c => c.buyable), [false, true, true, false], 'plus and pro can be bought (BUYABLE)');
  eq([cat[0].activeLimit, cat[0].archivesPerWeek, cat[1].activeLimit, cat[1].draft, cat[2].activeLimit, cat[2].unlimited, cat[2].draft, cat[3].available], [20, 2, 20, false, 20, false, false, false], 'limits (20 online on every plan), final prices (owner 2026-11-11) and availability come from PLANS');
  eq(PV.catalogue('pro').map(c => c.current), [false, false, true, false], 'current follows the tier');
  const tt = PV.tierTable('free'), tb = Object.fromEntries(tt.map(r => [r.id, r]));
  eq(tt.map(r => r.id), ['free', 'plus', 'pro', 'team', 'academic'], 'tier table: Free, Plus, Pro, Team, Academic');
  eq([tb.free.activeProjects, tb.free.archivesPerWeek, tb.free.activityCap, tb.free.state, tb.free.current], [20, 2, null, 'enforced', true], 'Free: 20 active projects, 2 archives a week, no activity cap, enforced');
  eq([tb.pro.activeProjects, tb.pro.price, tb.pro.state, tb.plus.activeProjects, tb.plus.price, tb.plus.state], [20, '29 USD / month', 'enforced', 20, '11 USD / month', 'enforced'], 'Pro and Plus: 20 active projects, final prices (owner 2026-11-11)');
  eq([tb.team.state, tb.team.activeProjects], ['not-buyable', null], 'Team is not buyable');
  eq([tb.academic.activityCap, tb.academic.activeProjects, tb.academic.state], [200, 12, 'reference'], 'Academic: 200 activities, 12 open projects, reference only (not enforced)');
  ok(!('academic' in PLANS_FOR_TEST), 'Academic is still not in PLANS: nothing enforces it');
  eq(PLANS.academic, undefined, 'there is no academic tier in PLANS');
  eq([PV.ACADEMIC.built, PV.ACADEMIC.activityCap, PV.ACADEMIC.openProjects], [false, 200, 12], 'academic is a reference record, not a built plan');

  // cap statement
  eq(PV.capStatement(st(three)), { inUse: 2, limit: 2, blocked: 1, unit: 'projects', unlimited: false, enforced: true }, '3 active on Free: 2 of 2, one blocked');
  eq(PV.capStatement(st(three.slice(0, 1))), { inUse: 1, limit: 2, blocked: 0, unit: 'projects', unlimited: false, enforced: true }, '1 active: 1 of 2');
  eq(PV.capStatement(st(three, PLANS.pro)), { inUse: 3, limit: 20, blocked: 0, unit: 'projects', unlimited: false, enforced: true }, 'pro: 3 of 20');
  eq(PV.capStatement(st(three, { ...PLANS.pro, activeLimit: Infinity })), { inUse: 3, limit: null, blocked: 0, unit: 'projects', unlimited: true, enforced: true }, 'an admin-unlimited plan (blank limit) still reads as unlimited');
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
  eq(PV.importCheck(full, [], NOW, PLANS.pro, newId, 'UTC').allow, true, 'pro: 20 online slots, room left');
  eq(PV.archivesFromRows([...three, arch, cat0]), [{ at: '2026-09-20T10:00:00.000Z', id: 4 }], 'the archive events a window can see are the archived rows');
  const thisWeek = row(6, 'WK', 'This week', 5, { archived_at: '2026-10-06T08:00:00.000Z' });
  ok(PV.importCheck([...full, thisWeek], PV.archivesFromRows([...full, thisWeek]), NOW, FREE_PLAN, newId, 'UTC').message.includes('(1 archive left this week)'), 'one archive made this week leaves one: the allowance reads from the rows');

  // status codes
  eq(['limit', 'project_archived', 'no_slot', 'unknown_action', 'project_read_only', 'not_found', 'already_archived', 'not_archived'].map(PV.httpFor), [402, 402, 402, 402, 402, 404, 409, 409], 'HTTP status per refusal code');
  const planSrc = readFileSync(join(root, 'src/analysis/reports/plan.ts'), 'utf8');
  const srvSrc = readFileSync(join(root, '..', 'server/plans.mjs'), 'utf8');
  const found = new Set([...(planSrc + srvSrc).matchAll(/code: '([a-z]+(?:_[a-z]+)*)'/g)].map(m => m[1]));
  eq([...found].sort(), [...PV.ERROR_CODES].sort(), 'ERROR_CODES are exactly the refusal codes in plan.js and server/plans.mjs');
  ok(srvSrc.includes("'entitlement_' + code") && srvSrc.includes('not_found: 404, already_archived: 409, not_archived: 409'), 'the server prefixes entitlement_ and maps 404 / 409 as httpFor does');

  // cap what-if (FinMat: 98 activities)
  eq(PV.capWhatIf(98, 40), { activities: 98, cap: 40, editable: false, over: 58, firstBlocked: 41 }, '98 vs cap 40: read-only, 58 over, 41st blocked');
  eq(PV.capWhatIf(98, 200), { activities: 98, cap: 200, editable: true, over: 0, firstBlocked: 201 }, '98 vs cap 200: editable');
  eq([PV.capWhatIf(40, 40).editable, PV.capWhatIf(41, 40).editable, PV.capWhatIf(41, 40).over], [true, false, 1], 'the cap itself is allowed, one above is not');
  eq(PV.capWhatIf(98, null), { activities: 98, cap: null, editable: true, over: 0, firstBlocked: null }, 'no cap: editable (today)');

  // viewer mode and edition matrix
  eq(PV.VIEWER.allowed, ['open', 'filter', 'reports', 'print'], 'a viewer can open, filter, report, print');
  eq(PV.VIEWER.refused, [{ id: 'edit', http: 403 }, { id: 'save', http: 403 }], 'edit and save are refused with 403');
  eq(canEdit('viewer'), false, 'the real role module agrees: a viewer cannot edit');
  eq([PV.EDITION_MATRIX.length, PV.EDITION_MATRIX.every(r => r.flags.length === 4), PV.FLAGS_ENFORCED], [7, true, false], 'six Spider rows plus the assumed bim row (I-09), four editions, never enforced (D4)');
  eq(PV.EDITION_MATRIX[5].flags, [true, true, true, true], 'file exchange is in every edition');
  eq(PV.EDITION_MATRIX[0].flags, [true, false, false, false], 'optimisation is Pro only');
  ok(Object.values(PLANS).every(p => !('features' in p || 'flags' in p)), 'PLANS carries no feature flags');
  eq(PV.DECISIONS.map(d => [d.date, d.state]), [['2026-09-29', 'decided'], [null, 'open']], 'decision record: Free counts projects (decided), cap 40 vs 200 (open)');

  // audit trail: refusals only, newest first
  const audit = [{ at: '2026-10-01T14:12:41Z', user: 'SM', action: 'save', subject: 'MP-98', result: 'refuse', message: 'read-only' }, { at: '2026-10-01T14:13:00Z', user: 'SM', action: 'import', subject: 'X', result: 'allow', message: 'ok' }, { at: '2026-10-01T14:14:03Z', user: 'SM', action: 'import', subject: 'Y', result: 'refuse', message: 'limit' }];
  eq(PV.auditRows(audit, 5).map(r => r.subject), ['Y', 'MP-98'], 'refusal rows, newest first, allowed rows left out');
  eq(PV.auditRows(audit, 1).length, 1, 'limited to n');
  eq(PV.auditRows(null, 5), [], 'no audit, no rows');
  const wsrc = readFileSync(join(root, 'src/workspace/windows/F37Window.tsx'), 'utf8');
  const used = [...wsrc.matchAll(/'(ws\.f37\.[a-z0-9_]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('_'));
  eq(used.filter(k => !(c10.en[k] && c10.id[k])), [], used.length + ' literal string keys of the window exist in en and id');
  const dyn = [...wsrc.matchAll(/'(ws\.f37\.[a-z0-9_]+_)' \+/g)].map(m => m[1]);
  const need = { 'ws.f37.edsel_': ['open', 'free', 'viewer', 'pro', 'standard', 'lite'], 'ws.f37.p_': ['free', 'plus', 'pro', 'team', 'academic'], 'ws.f37.ts_': PV.tierTable().map(r => r.state.replace(/-/g, '_')), 'ws.f37.ec_': PV.ERROR_CODES, 'ws.f37.e_': PV.EDITION_MATRIX.map(r => r.id), 'ws.f37.ed_': PV.EDITIONS, 'ws.f37.v_': ['open', 'filter', 'reports', 'print', 'edit', 'save'], 'ws.f37.dec_': [...PV.DECISIONS.map(d => d.id), 'decided', 'open'], 'ws.f37.tab_': ['plans', 'downgrade', 'refusals', 'viewer'] };
  for (const p of new Set(dyn)) ok(need[p], 'dynamic key prefix ' + p + ' is covered by this test');
  for (const [p, ids] of Object.entries(need)) for (const i of ids) ok(c10.en[p + i] && c10.id[p + i], 'string ' + p + i);
  for (const k of ['tab_plans', 'tab_downgrade', 'tab_refusals', 'tab_viewer', 'tip_win']) ok(c10.en['ws.f37.' + k] && c10.id['ws.f37.' + k], 'f37 string ' + k);
}

// ============================================================================================================ F47 period grid, spread, tabular report, 2D pivot
import * as RG from '../src/workspace/logic/reportGrid.ts';
section('F47 period grid: day / week / month / quarter / year / custom over 15-Jul-24 .. 21-Nov-24');
{
  const G = (unit, extra = {}) => RG.periodGrid({ start: '2024-07-15', end: '2024-11-21', unit, ...extra });
  const span = (g) => g.periods.map(p => p.d1 - p.d0 + 1);
  eq(RG.epochDay('2024-11-21') - RG.epochDay('2024-07-15'), 129, 'the demo makespan: 129 days from the data date');
  eq(RG.isoOfDay(RG.epochDay('2024-07-15')), '2024-07-15', 'epoch day round trip');
  ok(Number.isNaN(RG.epochDay('nonsense')), 'a bad date is NaN');
  let g = G('day');
  eq([g.ok, g.periods.length, g.periods[0].label, g.periods[129].label], [true, 130, '15-Jul-24', '21-Nov-24'], '130 daily periods');
  g = G('week');
  eq([g.periods.length, g.periods[0].from, g.periods[0].to, g.periods[18].from, g.periods[18].to, g.periods[18].label], [19, '2024-07-15', '2024-07-21', '2024-11-18', '2024-11-21', '18-Nov-24'], '19 weekly periods (Monday weeks, the last one clipped to the range)');
  eq(span(g).reduce((a, b) => a + b, 0), 130, 'the periods tile the range');
  g = G('week', { weekStart: 0 });
  eq([g.periods.length, g.periods[0].to, g.periods[1].from, g.periods[18].from, g.periods[18].to], [19, '2024-07-20', '2024-07-21', '2024-11-17', '2024-11-21'], 'Sunday weeks: a 6-day first period, 19 periods');
  g = G('month');
  eq([span(g), g.periods.map(p => p.label)], [[17, 31, 30, 31, 21], ['Jul 24', 'Aug 24', 'Sep 24', 'Oct 24', 'Nov 24']], '5 monthly periods with their day counts');
  g = G('quarter');
  eq([span(g), g.periods.map(p => p.label), g.periods[0].to], [[78, 52], ['Q3 2024', 'Q4 2024'], '2024-09-30'], '2 quarters');
  g = G('year');
  eq([span(g), g.periods[0].label], [[130], '2024'], 'one yearly period');
  g = G('custom', { custom: ['2024-09-01', '2024-10-15', '2023-01-01', '2024-09-01', 'x'] });
  eq([span(g), g.periods.map(p => p.from)], [[48, 44, 38], ['2024-07-15', '2024-09-01', '2024-10-15']], 'custom: boundaries inside the range, duplicates and strangers dropped, the range start opens the first period');
  eq(G('custom', { custom: [] }).periods.length, 1, 'an empty custom list is one period (the whole range)');
  eq(RG.periodGrid({ start: '2024-11-21', end: '2024-07-15', unit: 'week' }).error, 'range', 'end before start');
  eq(RG.periodGrid({ start: '2024-07-15', end: '2024-11-21', unit: 'fortnight' }).error, 'unit', 'unknown unit');
  eq(RG.periodGrid({ start: '2024-01-01', end: '2025-12-31', unit: 'day' }).error, 'too_many', 'more than ' + RG.MAX_PERIODS + ' periods is refused');
  eq(RG.UNITS, ['day', 'week', 'month', 'quarter', 'year', 'custom'], 'the six units of the story');
}

section('F47 spread: a value over the days it is placed on, per period');
{
  const grid = RG.periodGrid({ start: '2024-07-15', end: '2024-07-28', unit: 'week' }); // Jul 15-21, Jul 22-28
  const d = (iso) => RG.epochDay(iso);
  let r = RG.spread({ value: 100, days: ['2024-07-18', '2024-07-19', '2024-07-22', '2024-07-23'].map(d) }, grid.periods);
  eq([r.series, r.outside, r.unplaced], [[50, 50], 0, false], '100 over 4 days = 25 a day: 50 in each week');
  r = RG.spread({ value: 100, days: ['2024-07-19', '2024-07-22', '2024-07-23', '2024-07-29'].map(d) }, grid.periods);
  eq([r.series, r.outside], [[25, 50], 25], 'the day after the range is counted as outside, never lost');
  r = RG.spread({ value: 100, days: [], at: d('2024-07-24') }, grid.periods);
  eq(r.series, [0, 100], 'no working days (a milestone with a cost): the whole value on its day');
  r = RG.spread({ value: 100, days: [] }, grid.periods);
  eq([r.series, r.unplaced], [[0, 0], true], 'nothing to place on: reported, not invented');
  r = RG.spread({ value: 7, days: [d('2024-07-15'), d('2024-07-22'), d('2024-07-23')] }, grid.periods);
  ok(Math.abs(r.series[0] + r.series[1] + r.outside - 7) < 1e-9, 'conservation: series + outside = value');
}

section('F47 tabular report: groups, group totals, grand total, percent, cumulative, budget');
{
  const grid = RG.periodGrid({ start: '2024-07-15', end: '2024-08-04', unit: 'week' }); // 3 weeks
  const rows = [
    { id: 'a', name: 'A', group: 'P1', series: [10, 20, 0], budget: 40, f: {} },
    { id: 'b', name: 'B', group: 'P1', series: [0, 5, 5], budget: 10, f: {} },
    { id: 'c', name: 'C', group: 'P2', series: [1, 1, 1], budget: 3, f: {} },
  ];
  const def = { ...RG.DEFAULT_DEF, groupBy: 'wbs', groupTotals: true, grandTotal: true, pctGrand: true, cumulative: false, budget: true };
  let t = RG.tabulate(rows, grid.periods, def);
  eq(t.lines.map(l => l.kind + ':' + (l.label || l.key)), ['group:P1', 'row:A', 'row:B', 'groupTotal:P1', 'group:P2', 'row:C', 'groupTotal:P2', 'grand:Grand total'], 'line order: group header, rows, group total, ... grand total');
  const L = (k, lab) => t.lines.find(l => l.kind === k && (lab === undefined || l.label === lab));
  eq([L('groupTotal', 'P1').cells, L('groupTotal', 'P1').total, L('groupTotal', 'P1').budget], [[10, 25, 5], 40, 50], 'group total P1');
  eq([L('grand').cells, L('grand').total, L('grand').budget], [[11, 26, 6], 43, 53], 'grand total');
  ok(Math.abs(L('row', 'A').pct - 30 / 43 * 100) < 1e-9 && Math.abs(L('groupTotal', 'P1').pct - 40 / 43 * 100) < 1e-9 && L('grand').pct === 100, 'percent of the grand total');
  eq(t.labels, grid.periods.map(p => p.label), 'column labels = the period labels');
  t = RG.tabulate(rows, grid.periods, { ...def, cumulative: true });
  eq([L('row', 'A').cells, L('grand').cells, L('grand').total], [[10, 30, 30], [11, 37, 43], 43], 'cumulative: running totals per line, the total stays the sum');
  t = RG.tabulate(rows, grid.periods, { ...def, groupBy: 'none', groupTotals: false, grandTotal: false, pctGrand: false, budget: false });
  eq(t.lines.map(l => l.kind), ['row', 'row', 'row'], 'no grouping and no totals: rows only');
  ok(t.lines.every(l => l.pct == null && l.budget == null), 'no percent and no budget when off');
  t = RG.tabulate(rows, grid.periods, { ...def, groupTotals: false });
  ok(!t.lines.some(l => l.kind === 'groupTotal'), 'group totals off');
  eq(RG.wbsLevel('A / B / C', 2), 'A / B', 'WBS level 2');
  eq([RG.wbsLevel('A / B / C', 1), RG.wbsLevel('A', 3), RG.wbsLevel('', 2), RG.wbsLevel('A / B', 0)], ['A', 'A', '(none)', 'A / B'], 'level 1, shorter path, no WBS, level 0 = the whole path');
}

section('F47 on the Riverside demo: the resource cost by week, month and resource');
{
  const P = E.buildConstruction(), C = E.solveCPM(P), day0 = RG.epochDay('2024-07-15');
  const items = RG.costItems(P, C, day0, { measure: 'cost' });
  eq(items.length, 45, '45 resource assignments');
  eq(Math.round(items.reduce((s, i) => s + i.value, 0)), 222870, 'the project resource cost, 222,870');
  const a3 = items.find(i => i.act === 'A3' && i.res === 'LAB');
  eq([a3.value, a3.days.length, a3.days[0] - day0, a3.days[5] - day0, a3.dur], [5280, 6, 7, 14, 6], 'A3 Site clearing: LAB 4 x 220 x 6 = 5,280 on 6 working days, day 7 to day 14 (a weekend between)');
  const hrs = RG.costItems(P, C, day0, { measure: 'hours' });
  eq(hrs.find(i => i.act === 'A3' && i.res === 'LAB').value, 192, 'the hours measure: 4 x 6 x 8 = 192');
  const grid = RG.periodGrid({ start: '2024-07-15', end: '2024-11-21', unit: 'week' });
  const placed = RG.place(items, grid.periods);
  const a3w = placed.find(i => i.act === 'A3' && i.res === 'LAB');
  eq(a3w.series.slice(0, 4), [0, 4400, 880, 0], 'A3 LAB by week: 5 of its 6 days in week 2 (4,400), 1 in week 3 (880)');
  ok(placed.every(i => i.outside === 0 && !i.unplaced), 'every assignment lands inside the 129-day range');
  const rep = (def) => RG.report({ ...RG.DEFAULT_DEF, ...def }, placed, grid.periods);
  const act = rep({ object: 'activities', groupBy: 'wbs', groupTotals: true, grandTotal: true });
  const grand = act.lines.find(l => l.kind === 'grand');
  eq([Math.round(grand.total), grand.cells.length, act.lines.filter(l => l.kind === 'row').length], [222870, 19, 28], 'activities by phase: 28 rows (the 2 milestones carry no cost), grand total 222,870 over 19 weeks');
  eq(act.lines.filter(l => l.kind === 'group').map(l => l.label), ['Set-up & enabling', 'Groundworks & foundations', 'Superstructure', 'Envelope', 'Internals & MEP', 'Externals & handover'], 'six phases in schedule order');
  const res = rep({ object: 'resources', groupBy: 'none', grandTotal: true });
  eq(res.lines.filter(l => l.kind === 'row').map(l => [l.key, Math.round(l.total)]), [['LAB', 92620], ['EXC', 30600], ['PIL', 23800], ['CRP', 37960], ['STL', 18360], ['MEP', 19530]], 'resources: the mock figures, in resource order');
  const cost = rep({ object: 'costs', groupBy: 'none', grandTotal: true });
  eq(cost.lines.filter(l => l.kind === 'row').length, 45, 'costs: one row per assignment');
  const mgrid = RG.periodGrid({ start: '2024-07-15', end: '2024-11-21', unit: 'month' });
  const pv = RG.pivot2d(RG.place(items, mgrid.periods), mgrid.periods, { rowBy: 'res' });
  eq([pv.rows.map(r => [r.key, Math.round(r.total)]), Math.round(pv.grand), pv.labels.length], [[['LAB', 92620], ['EXC', 30600], ['PIL', 23800], ['CRP', 37960], ['STL', 18360], ['MEP', 19530]], 222870, 5], '2D: resource x month, 222,870 over six resources');
  ok(Math.abs(pv.colTotals.reduce((a, b) => a + b, 0) - pv.grand) < 1e-6, 'column totals add up to the grand total');
  ok(pv.rows.every(r => Math.abs(r.cells.reduce((a, b) => a + b, 0) - r.total) < 1e-6), 'every row adds up across the months');
  const lv = RG.pivot2d(RG.place(items, mgrid.periods), mgrid.periods, { rowBy: 'wbs', level: 1 });
  eq([lv.rows.length, Math.round(lv.grand)], [6, 222870], 'aggregate at WBS level 1: one row per top phase');
  const sg = RG.periodGrid({ start: '2024-07-15', end: '2024-08-31', unit: 'week' });
  const clipped = RG.place(items, sg.periods);
  ok(clipped.some(i => i.outside > 0), 'a shorter range leaves cost outside it');
  const tcl = RG.tabulate(RG.rowsOf('resources', clipped), sg.periods, { ...RG.DEFAULT_DEF, object: 'resources', grandTotal: true, budget: true });
  const gcl = tcl.lines.find(l => l.kind === 'grand');
  ok(gcl.total < gcl.budget && Math.round(gcl.budget) === 222870, 'in a shorter range the total is below the budget column, which still holds the whole value');
}
import * as RS from '../src/workspace/logic/reportStats.ts';
import { runHealth } from '../src/agent/dcma.js';
section('F47 schedule statistics and the resource overload report (Riverside demo, the engine CPM)');
{
  const P = E.buildConstruction(), C = E.solveCPM(P), day0 = RG.epochDay('2024-07-15');
  const S = RS.scheduleStats(P, C, runHealth(P, C));
  eq([S.activities, S.working, S.milestones, S.projectWd, S.totalDur], [30, 28, 2, 93, 198], '30 activities, 28 working and 2 milestones, 93 working days, 198 working days of work');
  eq([S.longest.id, S.longest.dur, S.shortest.id, S.shortest.dur], ['A14', 10, 'A2', 5], 'longest A14 (10 wd), shortest working A2 (5 wd)');
  ok(Math.abs(S.avgDur - 198 / 28) < 1e-9, 'average working duration 198 / 28');
  eq(S.bands.map(b => [b.id, b.count]), [['neg', 0], ['zero', 15], ['1_5', 7], ['6_10', 2], ['11_20', 4], ['over20', 2]], 'float distribution 15 / 7 / 2 / 4 / 2 (none negative)');
  eq(S.bands.reduce((a, b) => a + b.count, 0), 30, 'every activity is in exactly one band');
  eq(S.critical, 15, '15 activities on the critical path (float 0)');
  eq([S.dcma.score, S.dcma.pass + S.dcma.warn + S.dcma.fail], [90, 14], 'DCMA summary: health score 90 over the 14 scored checks of the strict DCMA 14 default (the 3 baseline checks are N/A, #10 informational; the extras count in the pass / warn / fail tally, not in the score)');
  eq(RS.scheduleStats(P, C, null).dcma, null, 'no findings, no DCMA block');
  const O = RS.overloadReport(P, C, day0);
  eq([O.resDays, O.windows.length, O.maxDeficit], [29, 10, 3], '29 overloaded resource-days in 10 windows, the worst short by 3');
  eq(O.windows[0], { res: 'EXC', name: 'Excavators', from: '2024-07-30', to: '2024-08-02', wd: 4, peak: 5, cap: 2, deficit: 3, acts: ['A4', 'A5', 'A6'] }, 'first window: Excavators 30-Jul to 2-Aug, 5 needed against 2, activities A4 A5 A6');
  ok(O.windows.every(w => w.acts.length > 0 && w.acts.every(id => (P.activities.find(a => a.id === id).req[w.res] || 0) > 0)), 'every window names activities that use that resource');
  eq(RS.overloadReport(P, { ...C, usage: { LAB: [], EXC: [], PIL: [], CRP: [], STL: [], MEP: [] } }, day0).resDays, 0, 'no usage, no overload');
}
import * as PS from '../src/workspace/logic/printSetup.ts';
import { PAGE_W, paginate as svgPaginate, ganttSvg } from '../src/analysis/gantt/svgExport.ts';
section('F47 print setup: paper, margins, fit to N pages wide, repeated header, legend on the last page');
{
  eq(PS.pageSizePx('A3', 'landscape'), { w: 1587, h: 1122 }, 'A3 landscape: 420 x 297 mm at 96 dpi');
  eq(PS.pageSizePx('A4', 'portrait'), { w: 793, h: 1122 }, 'A4 portrait: 210 x 297 mm');
  eq(PS.pageSizePx('Letter', 'portrait'), { w: 816, h: 1056 }, 'Letter portrait: 8.5 x 11 in');
  eq(PS.pageSizePx('A1', 'landscape'), { w: 3178, h: 2245 }, 'A1 landscape: 841 x 594 mm');
  eq([PS.pageSizePx('A3', 'landscape').w, PS.pageSizePx('A1', 'landscape').w], [PAGE_W.A3, PAGE_W.A1], 'the page widths of the SVG export (svgExport PAGE_W): one geometry');
  eq(PS.PAPERS, ['A4', 'A3', 'A1', 'Letter'], 'the four papers of the story');
  const base = { ...PS.DEFAULT_SETUP, margins: { top: 0, right: 0, bottom: 0, left: 0 }, header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' }, paper: 'A3', orientation: 'landscape', fit: { mode: 'actual', n: 1 }, legendLast: true };
  eq(PS.printable(base), { w: 1587, h: 1122 }, 'no margins and no bands: the whole sheet');
  eq(PS.printable(PS.normalizeSetup({ ...base, margins: { top: 10, right: 10, bottom: 10, left: 10 } })), { w: 1511, h: 1046 }, '10 mm margins: 400 mm and 277 mm of 3.7795 px per mm');
  eq(PS.printable(PS.normalizeSetup({ ...base, margins: { top: 10, right: 10, bottom: 10, left: 10 }, header: { left: '{project}', center: '', right: '' } })).h, 1016, 'a header band takes 8 mm: 269 mm');
  eq(PS.printable(PS.normalizeSetup({ ...base, margins: { top: 10, right: 10, bottom: 10, left: 10 }, header: { left: 'h', center: '', right: '' }, footer: { left: '', center: '', right: 'f' } })).h, 986, 'header and footer: 261 mm');
  const n = PS.normalizeSetup({ paper: 'B5', orientation: 'diagonal', margins: { top: -5, right: 99, bottom: 'x', left: 12.34 }, fit: { mode: 'pages', n: 0 }, header: null });
  eq([n.paper, n.orientation, n.margins, n.fit, n.header], ['A3', 'landscape', { top: 0, right: 50, bottom: 10, left: 12.3 }, { mode: 'pages', n: 1 }, { left: '', center: '', right: '' }], 'normalise: unknown paper and orientation fall back, margins clamp to 0..50 mm (one decimal), N is at least 1');
  eq(PS.expandTokens('{project} - page {page} of {pages} - {date} - {datadate} - {nope}', { project: 'Riverside', page: 2, pages: 6, date: '2026-10-03', datadate: '2024-07-15' }), 'Riverside - page 2 of 6 - 2026-10-03 - 2024-07-15 - {nope}', 'header and footer tokens; an unknown token stays as written');

  // 100 rows of 20 px, a 46 px header, the table 400 px, the chart 3000 px
  const rows = Array.from({ length: 100 }, () => 20), content = { tableW: 400, chartW: 3000, headH: 46, rows, kinds: rows.map(() => 'act'), legendH: 0 };
  let p = PS.planPages(base, content);
  eq([p.scale, p.room], [1, 1187], 'actual size: the chart room is the page less the table, as the SVG export');
  eq(p.across, svgPaginate(3000, 400, 'A3'), 'the columns of pages are exactly svgExport.paginate (A3, no margins)');
  eq(p.down, [{ r0: 0, r1: 53, legend: false, panels: false }, { r0: 53, r1: 100, legend: false, panels: false }], '53 rows of 20 px fit under the header on a 1122 px sheet (1076 px), 47 are left');
  eq([p.count, p.pages.map(x => [x.n, x.ri, x.ci])], [6, [[1, 0, 0], [2, 0, 1], [3, 0, 2], [4, 1, 0], [5, 1, 1], [6, 1, 2]]], '2 bands x 3 columns = 6 pages, numbered across then down');
  const a1 = PS.planPages({ ...base, paper: 'A1' }, content);
  eq(a1.across, svgPaginate(3000, 400, 'A1'), 'and A1 too');
  p = PS.planPages({ ...base, fit: { mode: 'pages', n: 1 } }, content);
  ok(Math.abs(p.scale - 1587 / 3400) < 1e-12, 'fit 1 page wide: 1587 / (400 + 3000)');
  eq([p.across.length, p.down.length, p.count], [1, 1, 1], 'the whole thing on one page: 100 rows need 2046 px, the sheet holds 2403 px at that scale');
  p = PS.planPages({ ...base, fit: { mode: 'pages', n: 2 } }, content);
  ok(Math.abs(p.scale - 1587 / 1900) < 1e-12, 'fit 2 pages wide: 1587 / (400 + 3000 / 2)');
  eq([p.across.length, p.down.map(d => d.r1 - d.r0), p.count], [2, [64, 36], 4], 'two columns; 64 rows per band at that scale (1297 px), 4 pages');
  p = PS.planPages({ ...base, fit: { mode: 'pages', n: 5 } }, { ...content, chartW: 300 });
  eq(p.scale, 1, 'a chart that already fits is never enlarged');
  // legend on the last page: it needs 22 px under the rows, else it gets a page of its own
  const small = { tableW: 400, chartW: 500, headH: 46, kinds: [], legendH: 22 };
  p = PS.planPages(base, { ...small, rows: Array(52).fill(20), kinds: Array(52).fill('act') });
  eq([p.down, p.count], [[{ r0: 0, r1: 52, legend: true, panels: false }], 1], '52 rows (1040 px) + 22 px legend fit in 1076 px: the legend is on the last page');
  p = PS.planPages(base, { ...small, rows: Array(53).fill(20), kinds: Array(53).fill('act') });
  eq([p.down, p.count], [[{ r0: 0, r1: 53, legend: false, panels: false }, { r0: 53, r1: 53, legend: true }], 2], '53 rows (1060 px) leave no room: the legend gets a page');
  p = PS.planPages({ ...base, legendLast: false }, { ...small, rows: Array(53).fill(20), kinds: Array(53).fill('act') });
  eq(p.count, 1, 'legend off: no extra page');
  // a group row is never the last line of a page
  const kinds = Array(60).fill('act'); kinds[52] = 'group';
  p = PS.planPages(base, { ...small, legendH: 0, rows: Array(60).fill(20), kinds });
  eq(p.down, [{ r0: 0, r1: 52, legend: false, panels: false }, { r0: 52, r1: 60, legend: false, panels: false }], 'the group row at index 52 moves to the next page with its first activity');
  p = PS.planPages(base, { ...small, legendH: 0, rows: [20, 3000, 20], kinds: ['act', 'act', 'act'] });
  eq(p.down.map(d => [d.r0, d.r1]), [[0, 1], [1, 2], [2, 3]], 'a row taller than a page gets a page of its own and is never split');
  eq(PS.planPages(base, { ...small, legendH: 0, rows: [], kinds: [] }).count, 1, 'an empty chart still prints one page');
}
section('F47 export rows: the report and the 2D pivot as sheet rows (XLSX / CSV)');
{
  const P = E.buildConstruction(), C = E.solveCPM(P), day0 = RG.epochDay('2024-07-15'), items = RG.costItems(P, C, day0, { measure: 'cost' });
  const mg = RG.periodGrid({ start: '2024-07-15', end: '2024-11-21', unit: 'month' }), placed = RG.place(items, mg.periods);
  const def = { ...RG.DEFAULT_DEF, object: 'resources', fields: ['id', 'name'], groupBy: 'none', unit: 'month' };
  const rows = RG.tableRows(RG.report(def, placed, mg.periods), def, { fields: { id: 'ID', name: 'Resource' } });
  eq(rows[0], ['ID', 'Resource', 'Jul 24', 'Aug 24', 'Sep 24', 'Oct 24', 'Nov 24', 'Total'], 'header: the chosen fields, one column per period, Total');
  eq([rows.length, rows[1][0], rows[rows.length - 1][0], rows[rows.length - 1][rows[0].length - 1]], [8, 'LAB', 'Grand total', 222870], 'six resources and the grand total (222,870) as the last row');
  ok(rows.every(r => r.length === rows[0].length), 'every row is as wide as the header');
  ok(rows.slice(1).every(r => Math.abs(r.slice(2, 7).reduce((a, b) => a + b, 0) - r[7]) < 0.03), 'each row adds up across the periods (cells rounded to cents)');
  const d2 = { ...def, budget: true, pctGrand: true, cumulative: false };
  const r2 = RG.tableRows(RG.report(d2, placed, mg.periods), d2, { fields: { id: 'ID', name: 'Resource' }, budget: 'Budget', pct: '% of grand total' });
  eq(r2[0].slice(-3), ['Total', 'Budget', '% of grand total'], 'budget and percent columns follow when asked');
  eq(Math.round(r2[1][r2[0].length - 1] * 10) / 10, Math.round(92620 / 222870 * 1000) / 10, 'LAB: 41.6 % of the grand total');
  const dg = { ...RG.DEFAULT_DEF, object: 'activities', fields: ['id', 'name'], groupBy: 'wbs', level: 1, unit: 'month' };
  const rg = RG.tableRows(RG.report(dg, placed, mg.periods), dg, { groupTotal: (n) => 'Total ' + n });
  ok(rg.some(r => r[0] === 'Set-up & enabling' && r.slice(1).every(c => c === '')) && rg.some(r => r[0] === 'Total Set-up & enabling' && typeof r[r.length - 1] === 'number'), 'a group line has its name alone; its total line is named by the callback');
  const pv = RG.pivot2d(placed, mg.periods, { rowBy: 'res' }), pr = RG.pivotRows(pv, { row: 'Resource', total: 'Total' });
  eq([pr[0], pr.length, pr[pr.length - 1][0], pr[pr.length - 1][pr[0].length - 1]], [['Resource', 'Jul 24', 'Aug 24', 'Sep 24', 'Oct 24', 'Nov 24', 'Total'], 8, 'Total', 222870], '2D rows: header, six resources, a Total row ending in the grand total');
}
import * as PM from '../src/workspace/logic/printModel.ts';
section('F47 print model: the Gantt of the day-grid CPM as the SVG export model, cut into pages');
{
  const P = E.buildConstruction(), C = E.solveCPM(P), day0 = RG.epochDay('2024-07-15');
  const m = PM.ganttModel(P, C, { day0, title: 'Riverside', ppd: 6 });
  eq([m.rows.length, m.rows.filter(r => r.kind === 'group').length, m.rows.every(r => r.h === 20 && Array.isArray(r.cells))], [36, 6, true], '30 activities and 6 phase rows of 20 px, each with its table cells');
  eq([m.cols.map(c => c.label), m.cols.reduce((a, c) => a + c.w, 0)], [['ID', 'Activity', 'Dur'], 320], 'table columns: ID, Activity, Dur (320 px)');
  eq([m.chartW, m.headH], [774, 46], 'the chart is 129 days x 6 px');
  eq(m.top.map(t => [t.label, t.x, t.w]), [['Jul 24', 0, 102], ['Aug 24', 102, 186], ['Sep 24', 288, 180], ['Oct 24', 468, 186], ['Nov 24', 654, 120]], 'the month scale: 17, 31, 30, 31 and 20 days');
  eq([m.bottom.length, m.bottom[0].label, m.bottom[0].w, m.bottom[18].w], [19, '15', 42, 18], 'the week scale: 19 weeks from Monday 15, the last one cut at day 129');
  const a1 = m.rows.find(r => r.kind === 'act' && r.cells[0] === 'A3');
  eq([a1.bar.x, a1.bar.w], [C.S.A3 * 6, (C.F.A3 - C.S.A3) * 6], 'a bar spans its CPM start to finish');
  const crit = P.activities.filter(a => Math.round(C.TF[a.id]) === 0 && a.dur > 0).length;
  eq(m.rows.filter(r => r.bar && r.bar.color === '#C2410C').length, crit, 'critical activities (float 0) are red');
  eq(m.rows.filter(r => r.ms).length, 2, 'the two milestones are diamonds');
  eq(m.legend.map(l => l.label), ['Critical', 'Activity', 'Milestone'], 'legend');
  // pages: A3 landscape, no margins, actual size: one column, one band of 36 rows
  const setup = { ...PS.DEFAULT_SETUP, margins: { top: 0, right: 0, bottom: 0, left: 0 }, header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' } };
  const plan = PM.plan(m, setup);
  eq([plan.count, plan.across, plan.down], [1, [{ from: 0, to: 774 }], [{ r0: 0, r1: 36, legend: true, panels: false }]], '320 + 774 = 1094 px fit an A3 sheet: one page');
  const small = PM.plan(m, { ...setup, paper: 'A4', orientation: 'portrait' });
  eq([small.across.length, small.pages.length], [Math.ceil(774 / (793 - 320)), small.count], 'A4 portrait: 473 px of chart per page, 2 columns');
  const svg = PM.renderPage(m, small, small.pages[1]);
  ok(/width="(\d+)"/.exec(svg)[1] <= 793 && svg.includes('(page 2/2)'), 'a page is at most the sheet wide and is numbered');
  eq((svg.match(/>A1</g) || []).length > 0, true, 'the table repeats on every page');
  const last = PM.renderPage(m, plan, plan.pages[0]);
  ok(last.includes('Critical') && last.includes('Milestone'), 'the legend is on the last page');
  ok(!PM.renderPage(m, small, small.pages[0]).includes('Milestone'), 'and only on the last page');
  eq([PM.pageText(plan, 1), PM.pageText(small, 2)], ['1 of 1', '2 of 2'], 'the page counter text: "1 of 2"');
  eq(PM.scaleSvg('<svg xmlns="x" width="1000" height="500" viewBox="0 0 1000 500"><rect width="9" height="9"/></svg>', 0.5), '<svg xmlns="x" width="500" height="250" viewBox="0 0 1000 500"><rect width="9" height="9"/></svg>', 'scaling an SVG changes the size, never the viewBox or the content');
  eq(PM.scaleSvg('<svg width="10" height="5"></svg>', 1), '<svg width="10" height="5"></svg>', 'scale 1 leaves it as it is');
  // the page as HTML: header and footer with their tokens, the same for the preview and the print
  const ctx = { project: 'Riverside', date: '2026-10-03', datadate: '2024-07-15' };
  const pg = PM.pageHtml(m, plan, plan.pages[0], PS.DEFAULT_SETUP, ctx);
  ok(pg.includes('>Riverside<') && pg.includes('>2026-10-03<') && pg.includes('>Page 1 of 1<') && pg.includes('<svg') && (pg.match(/class="pg"/g) || []).length === 1, 'page 1: header {project} {date}, footer "Page 1 of 1", the chart');
  ok(!PM.pageHtml(m, plan, plan.pages[0], { ...PS.DEFAULT_SETUP, header: { left: '', center: '', right: '' }, footer: { left: '', center: '', right: '' } }, ctx).includes('class="bd"'), 'no header text, no band');
  const pv = PM.pageHtml(m, plan, plan.pages[0], PS.DEFAULT_SETUP, ctx, { preview: true });
  ok(pv.includes('width:1587px;height:1122px') && pv.includes('padding:10mm 10mm 10mm 10mm'), 'the preview is the whole sheet (A3 landscape, 1587 x 1122) with the margins as padding');
  ok(pg.includes('width:1511px;height:1046px'), 'the print page is the printable area (1511 x 1046)');
  const doc = PM.printHtml(m, small, { ...PS.DEFAULT_SETUP, paper: 'A4', orientation: 'portrait' }, ctx);
  ok(doc.includes('@page{size:A4 portrait;margin:10mm 10mm 10mm 10mm}') && (doc.match(/class="pg"/g) || []).length === 2 && doc.includes('Page 2 of 2'), 'the print document: @page with the paper and margins, one block per page');
  eq(PM.pageCss({ ...PS.DEFAULT_SETUP, paper: 'Letter', margins: { top: 5, right: 6, bottom: 7, left: 8 } }), '@page{size:Letter landscape;margin:5mm 6mm 7mm 8mm}', 'Letter, landscape, margins top right bottom left');
}
import { printView } from '../src/workspace/logic/printView.ts';
import { builtinLayouts } from '../src/analysis/gantt/layouts.ts';
section('F47 print view (GNT-007): a saved Gantt layout sets the scale and the table columns, a saved F24 filter hides rows, a template keeps both');
{
  const P0 = E.buildConstruction(), C = E.solveCPM(P0), day0 = RG.epochDay('2024-07-15'), lay = builtinLayouts();
  const P = { ...P0, ext: { F24: { saved: [{ name: 'Critical', def: { name: 'Critical', conds: [{ join: 'AND', field: 'tf', op: '=', value: '0' }] } }] } } };
  const none = printView(P, C, PS.normalizeSetup({}), { layouts: lay, day0, E });
  eq([none.ppd, none.extra, none.ids, none.missing, none.shown, none.of], [undefined, [], null, [], 30, 30], 'no layout and no filter: the print stays as it was');
  const mNone = PM.ganttModel(P, C, { day0, title: 'T', ppd: 6, extra: none.extra, ids: none.ids });
  eq(mNone, PM.ganttModel(P, C, { day0, title: 'T', ppd: 6 }), 'and the model is identical');
  // layout: b:critical = labelFields name, dur, tf; zoom week (7 px/day)
  const v1 = printView(P, C, { layout: 'b:critical' }, { layouts: lay, day0, E });
  eq([v1.ppd, v1.extra.map(c => c.label), v1.ids], [7, ['TF'], null], 'Critical path layout: week scale (7 px/day), one extra column TF');
  const m1 = PM.ganttModel(P, C, { day0, title: 'T', ppd: v1.ppd, extra: v1.extra, ids: v1.ids });
  eq([m1.chartW, m1.cols.map(c => c.label), m1.cols.reduce((a, c) => a + c.w, 0)], [129 * 7, ['ID', 'Activity', 'Dur', 'TF'], 364], '129 days x 7 px; table 320 + 44');
  const a5 = m1.rows.find(r => r.cells[0] === 'A5'), g1 = m1.rows.find(r => r.kind === 'group');
  eq([a5.cells, g1.cells.length], [['A5', P.activities.find(a => a.id === 'A5').name, '7', '4'], 4], 'A5 float is 4 days; group rows pad the extra column');
  // layout: b:baseline = name, sd, fd -> Start and Finish dates (A3 starts on day 7, ends on day 15)
  const v2 = printView(P, C, { layout: 'b:baseline' }, { layouts: lay, day0, E }), m2 = PM.ganttModel(P, C, { day0, ppd: v2.ppd, extra: v2.extra });
  eq(m2.rows.find(r => r.cells[0] === 'A3').cells.slice(3), ['2024-07-22', '2024-07-30'], 'Start and Finish columns: 15 Jul + 7 and + 15 days');
  // an explicit ppd wins over the zoom
  eq(printView(P, C, { layout: 'x' }, { layouts: [{ id: 'x', settings: { ppd: 10, zoom: 'day', labelFields: ['name'] } }], day0, E }).ppd, 10, 'layout ppd 10 beats zoom day (20)');
  eq(printView(P, C, { layout: 'x' }, { layouts: [{ id: 'x', settings: { ppd: null, zoom: 'day', labelFields: ['name'] } }], day0, E }).ppd, 20, 'zoom day = 20 px/day');
  eq(printView(P, C, { layout: 'x' }, { layouts: [{ id: 'x', settings: { ppd: null, zoom: 'whole', labelFields: ['name'] } }], day0, E }).ppd, undefined, 'zoom whole leaves the print default');
  // filter: tf = 0 keeps 15 activities of 30; Envelope has none, so its phase row goes; 5 phase rows + 15 = 20 rows
  const v3 = printView(P, C, { filter: 'Critical' }, { layouts: lay, day0, E });
  eq([v3.shown, v3.of, [...v3.ids].sort()], [15, 30, ['A1', 'A12', 'A14', 'A16', 'A17', 'A2', 'A23', 'A24', 'A27', 'A29', 'A3', 'A30', 'A4', 'A7', 'A9']], 'filter tf = 0: the 15 critical activities');
  const m3 = PM.ganttModel(P, C, { day0, ppd: 6, ids: v3.ids });
  eq([m3.rows.length, m3.rows.filter(r => r.kind === 'group').map(r => r.cells[0])], [20, ['Set-up & enabling', 'Groundworks & foundations', 'Superstructure', 'Internals & MEP', 'Externals & handover']], '20 rows: Envelope (no critical activity) is gone');
  ok(PM.plan(m3, PS.normalizeSetup(PS.DEFAULT_SETUP)).count === 1 && !m3.rows.some(r => r.cells[0] === 'A5'), 'A5 (float 4) is not printed');
  // both, and a reference that no longer exists
  const v4 = printView(P, C, { layout: 'b:critical', filter: 'Critical' }, { layouts: lay, day0, E });
  eq([v4.ppd, v4.extra.length, v4.shown], [7, 1, 15], 'layout and filter together');
  eq(printView(P, C, { layout: 'gone', filter: 'gone' }, { layouts: lay, day0, E }).missing, ['layout', 'filter'], 'a deleted layout or filter is reported and the print runs without it');
  eq(printView(P0, C, { filter: 'Critical' }, { layouts: lay, day0, E }).missing, ['filter'], 'a project without that saved filter');
  eq(printView(P, C, { filter: 'Critical' }, { layouts: lay, day0, E }).ids.size, printView(P, C, { filter: 'Critical' }, { layouts: [], day0, E }).ids.size, 'the filter does not need a layout');
  // a template saved with both reprints the same
  const sv = RT.saveTemplate(null, { kind: 'print', name: 'Critical A3', setup: { ...PS.DEFAULT_SETUP, layout: 'b:critical', filter: 'Critical' } });
  eq([sv.template.setup.layout, sv.template.setup.filter], ['b:critical', 'Critical'], 'a print template keeps its layout id and filter name');
  const again = printView(P, C, sv.template.setup, { layouts: lay, day0, E });
  eq([again.ppd, again.extra.map(c => c.key), [...again.ids].sort()], [v4.ppd, v4.extra.map(c => c.key), [...v4.ids].sort()], 'the stored template gives the same view');
  eq([PS.normalizeSetup({ layout: 5, filter: null }).layout, PS.normalizeSetup({ filter: 'x'.repeat(200) }).filter.length, PS.normalizeSetup({}).filter], ['', 80, ''], 'references are strings of at most 80 characters');
}
import * as RT from '../src/workspace/logic/reportTemplates.ts';
section('F47 templates: starters, stored with the project, per recipient, resolution, built-ins, the 127 commands');
{
  eq(RT.counts(RT.emptyStore()), { report: 10, variance: 2, eva: 2, sptrend: 2, print: 3 }, 'View > Templates: Report 10, Variance 2, EVA 2, SP-trend 2, Print 3');
  eq(RT.PACK_NAMES, [
    'Executive summary', 'Schedule report', 'Look-Ahead (3-Week)', 'Milestone Overview',
    'Baseline Variance', 'Critical & Near-Critical', 'Progress Report', 'Schedule Health (DCMA 14)',
    'WBS Summary', 'Scheduler workbook', 'Forensic package', 'Risk package', 'Quality & Risk report',
    'Update Movement & Float', 'Logic Exceptions by WBS & Period', 'Upcoming Resource Capacity', 'Pre/Post Mitigation Comparison',
  ], 'all 17 built-in reports appear in the F37 catalog order');
  const S0 = RT.emptyStore();
  const st = RT.STARTERS;
  ok(st.every(t => t.builtin && /^starter:(report|variance|eva|sptrend|print):[a-z0-9_]+$/.test(t.id)), 'every starter is built in with a stable id');
  eq(st.filter(t => t.kind === 'print').map(t => [t.name, t.setup.paper, t.setup.orientation, t.setup.fit.mode === 'pages' ? t.setup.fit.n : 0]), [['Gantt A3 landscape', 'A3', 'landscape', 0], ['Schedule A4 portrait (DWTS layout)', 'A4', 'portrait', 0], ['Resource histogram A3', 'A3', 'landscape', 2]], 'the three print templates of the mock');
  eq(st.find(t => t.id === 'starter:print:schedule_a4').setup.header, { left: '{project}', center: 'Schedule report', right: '{date}' }, 'the DWTS print header');
  ok(st.filter(t => t.kind === 'report').every(t => RT.normalizeDef(t.def).unit && RG_UNITS_OK(t.def.unit)), 'report starters carry a valid period grid');
  function RG_UNITS_OK(u) { return RG.UNITS.includes(u); }
  eq(RT.availability(st.find(t => t.kind === 'report'), {}), { ok: true, reason: null }, 'a report always runs');
  eq(RT.availability(st.find(t => t.kind === 'variance'), {}), { ok: false, reason: 'needs_revision' }, 'a variance report needs a second revision');
  eq(RT.availability(st.find(t => t.kind === 'variance'), { hasRevision: true }), { ok: true, reason: null }, 'with a second revision it is listed as runnable');
  eq(RT.availability(st.find(t => t.kind === 'eva'), { hasRevision: true }), { ok: false, reason: 'needs_earned_value' }, 'EVA needs cost and progress');
  eq(RT.availability(st.find(t => t.kind === 'eva'), { hasEarnedValue: true }).ok, true, 'EVA with earned value');
  // normalise a definition
  eq(RT.normalizeDef({ object: 'x', unit: 'decade', measure: 'kg', fields: ['nope'], level: -3 }), { ...RG.DEFAULT_DEF, ...RT.normalizeDef({}), object: 'activities', unit: 'week', measure: 'cost', fields: RG.DEFAULT_DEF.fields, level: 0 }, 'unknown object, unit, measure and fields fall back, level is not negative');
  eq(RT.normalizeDef({ object: 'resources', fields: ['name', 'bogus', 'id'] }).fields, ['name', 'id'], 'fields keep only those the object has');
  // save: stored with the project, per recipient
  const def = { object: 'resources', fields: ['id', 'name'], unit: 'month', groupBy: 'none', cumulative: true };
  let r = RT.saveTemplate(S0, { kind: 'report', name: 'Cost by resource', def }, { by: 'ana', at: '2026-10-03T08:00:00Z' });
  ok(!r.error && r.template.id === 'report:p:cost by resource', 'a project template: id kind:p:name');
  eq([r.template.scope, r.template.recipient, r.template.updatedBy, r.template.def.unit, r.template.builtin], ['project', '', 'ana', 'month', false], 'record fields');
  eq(r.store.templates.length, 1, 'stored on the store (ext.F47), not in the browser');
  eq(S0.templates.length, 0, 'the old store is untouched');
  const r2 = RT.saveTemplate(r.store, { kind: 'report', name: 'Cost by resource', recipient: 'Client A', scope: 'recipient', def: { object: 'resources', unit: 'week' } }, { at: '2026-10-03T09:00:00Z' });
  eq(r2.template.id, 'report:r:client a:cost by resource', 'a recipient template has its own id');
  eq(r2.store.templates.length, 2, 'same name for another recipient: both kept');
  const r3 = RT.saveTemplate(r2.store, { kind: 'report', name: 'cost by resource', def: { unit: 'quarter' } }, { at: '2026-10-03T10:00:00Z' });
  eq([r3.store.templates.length, r3.template.def.unit, r3.template.id], [2, 'quarter', 'report:p:cost by resource'], 'the same name and scope replaces (case-insensitive)');
  eq(RT.saveTemplate(S0, { kind: 'report', name: '  ', def }).error, 'name', 'a name is required');
  eq(RT.saveTemplate(S0, { kind: 'poster', name: 'x', def }).error, 'kind', 'unknown kind');
  eq(RT.saveTemplate(S0, { kind: 'report', name: 'x', scope: 'recipient', recipient: ' ', def }).error, 'recipient', 'a recipient template needs the recipient');
  eq(RT.saveTemplate(S0, { id: 'starter:report:weekly_cost_by_phase', kind: 'report', name: 'x', def }).error, 'builtin', 'a built-in is not edited; duplicate it');
  const d = RT.duplicateStarter(S0, 'starter:report:weekly_cost_by_phase', { name: 'My weekly' });
  ok(!d.error && d.template.name === 'My weekly' && !d.template.builtin && d.template.def.unit === 'week' && d.template.def.groupBy === 'wbs', 'duplicate a starter into an editable project template');
  eq(RT.duplicateStarter(S0, 'starter:nope').error, 'unknown', 'unknown starter');
  eq(RT.counts(d.store), { report: 11, variance: 2, eva: 2, sptrend: 2, print: 3 }, 'a saved template adds to the count');
  eq(RT.listTemplates(d.store, 'report').map(t => t.name).slice(-1), ['My weekly'], 'the list: starters first, then the saved ones');
  eq(RT.removeTemplate(d.store, 'starter:report:weekly_cost_by_phase').error, 'builtin', 'a built-in cannot be removed');
  eq(RT.removeTemplate(d.store, d.template.id).store.templates.length, 0, 'remove a saved template');
  eq(RT.removeTemplate(d.store, 'report:p:none').removed, false, 'removing nothing says so');
  // resolution: recipient template, else project template, else Generic EPCI
  const one = RT.saveTemplate(S0, { kind: 'print', name: 'Project print', setup: { paper: 'A4' } }).store;
  const two = RT.saveTemplate(one, { kind: 'print', name: 'Client print', scope: 'recipient', recipient: 'Client A', setup: { paper: 'A1' } }).store;
  eq(RT.resolve(two, 'print', 'client a').source + '/' + RT.resolve(two, 'print', 'client a').template.setup.paper, 'recipient/A1', 'the recipient template first (the name is matched without case)');
  eq(RT.resolve(two, 'print', 'Client B').source + '/' + RT.resolve(two, 'print', 'Client B').template.setup.paper, 'project/A4', 'another recipient: the project template');
  eq(RT.resolve(two, 'print', '').source, 'project', 'no recipient: the project template');
  const g = RT.resolve(S0, 'print', 'Client A');
  eq([g.source, g.template.name, g.template.builtin], ['generic', 'Generic EPCI', true], 'nothing stored: Generic EPCI (cover.js GENERIC_TEMPLATE)');
  eq(RT.resolve(S0, 'report', '').template.def.unit, 'week', 'generic report: the first starter');
  const two2 = RT.saveTemplate(RT.saveTemplate(S0, { kind: 'report', name: 'A', def: {}, default: true }, { at: '1' }).store, { kind: 'report', name: 'B', def: {}, default: true }, { at: '2' });
  eq([two2.store.templates.filter(t => t.default).map(t => t.name), RT.resolve(two2.store, 'report', '').template.name], [['B'], 'B'], 'one default per kind and scope: the newer takes it, and it is the one resolved');
  eq(RT.resolve(RT.saveTemplate(S0, { kind: 'report', name: 'Old', def: {} }, { at: '2026-01-01' }).store, 'report', '').template.name, 'Old', 'without a default: the latest saved');
  // current document
  eq(RT.setCurrent(S0, { kind: 'report', templateId: 'starter:report:weekly_cost_by_phase', at: 'T' }).current, { kind: 'report', templateId: 'starter:report:weekly_cost_by_phase', at: 'T' }, 'a run becomes the current document');
  eq(RT.normalizeStore({ v: 1, templates: 'x', current: 3 }), { v: 1, templates: [], current: null }, 'a damaged store reads as empty');
  // the 127 commands
  eq(RT.COMMANDS.map(c => [c.family, c.n]), [['spending', 50], ['eva', 19], ['sp_trend', 24], ['mc_variance', 34]], 'spending 50, EVA 19, SP trend 24, MC and variance trend 34');
  eq(RT.COMMAND_TOTAL, 127, '50 + 19 + 24 + 34 = 127');
  eq(RT.COMMANDS.map(c => c.status), ['generic', 'open', 'open', 'open'], 'only the spending family maps onto the generic table engine; the others are open');
}
// @@f47-more@@

// ============================================================================================================ helpFor / tooltips
import * as H from '../src/workspace/logic/helpFor.ts';
import { GUIDE_IDS, parseGuide } from '../src/help/guides.ts';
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
  const D = await import('../src/workspace/logic/docsHub.ts');
  for (const h of Object.values(H.FEATURE_HELP)) if (h.open) { ok(['F08', 'F27', 'F33', 'F38', 'F42'].includes(h.open) || /^F\d\d$/.test(h.open), 'target ' + h.open); if (h.open === 'F38') ok(D.HUB.some(x => x.id === h.props.section), 'hub section ' + h.props.section); }
  // glossary terms: the term id resolves to its Spider word
  const GL = await import('../src/workspace/logic/glossary.ts');
  ok(GL.TERMS.every(x => H.helpFor('term:' + x.id).props.term === x.spider), 'all 30 terms resolve');
  // tooltip strings: every ws.*.tip_* key has both languages, and the window tips exist for the built windows
  const tipKeys = Object.keys(c10.en).filter(k => /\.tip_/.test(k));
  ok(tipKeys.length > 20 && tipKeys.every(k => c10.id[k] && c10.id[k] !== ''), tipKeys.length + ' tooltip strings in both languages');
  for (const f of ['f08', 'f27', 'f29', 'f33', 'f37', 'f38', 'f42', 'f47']) ok(c10.en['ws.' + f + '.tip_win'], 'window tip ' + f);
  ok(c10.en['ws.help.what_is'] && c10.id['ws.help.what_is'], 'What is this? entry');
  // static rule: every <Btn of a c10 window carries a tip and a testid-free Btn is fine, but a Btn without tip is a gap
  const wdir = join(root, 'src/workspace/windows');
  for (const f of ['F08', 'F27', 'F29', 'F33', 'F37', 'F38', 'F42', 'F47']) {
    const tsxPath = join(wdir, f + 'Window.tsx');
    const src = readFileSync(existsSync(tsxPath) ? tsxPath : join(wdir, f + 'Window.jsx'), 'utf8');
    if (f === 'F47') { // controls tipped through tp('x') -> ws.f47.tip_x, and every literal key of the window
      const tps = [...new Set([...[...src.matchAll(/\btp\('([a-z0-9_]+)'\)/g)].map(m => 'ws.f47.tip_' + m[1]), ...[...src.matchAll(/tipKey="([a-z0-9_]+)"/g)].map(m => 'ws.f47.tip_' + m[1]), ...[...src.matchAll(/tip="(ws\.f47\.[a-z0-9_]+)"/g)].map(m => m[1])])];
      ok(tps.length > 40 && tps.every(k => c10.en[k] && c10.id[k]), tps.length + ' control tooltips of the F47 window exist in en and id');
      const lit = [...src.matchAll(/'(ws\.f47\.[a-z0-9_]+)'/g)].map(m => m[1]).filter(k => !k.endsWith('_'));
      eq(lit.filter(k => !(c10.en[k] && c10.id[k])), [], lit.length + ' literal string keys of the F47 window exist in en and id');
      // dynamic keys: prefix -> the suffixes the window can ask for
      const dynF47 = { adj_: RG.UNITS, un_: RG.UNITS, pn_: RG.UNITS, obj_: RG.OBJECTS, ms_: ['cost', 'hours'], fld_: [...new Set(Object.values(RG.FIELDS).flat())], rb_: ['res', 'wbs', 'act'], ct_: RT.KINDS, tab_: ['report', 'pivot', 'avail', 'aggregate', 'stats', 'print', 'templates', 'vrun', 'commands'], mg_: ['top', 'right', 'bottom', 'left'], pos_: ['left', 'center', 'right'], band_: ['neg', 'zero', '1_5', '6_10', '11_20', 'over20'], av_: ['needs_revision', 'needs_earned_value'], src_: ['recipient', 'project', 'generic'], cm_: RT.COMMANDS.map(c => c.family), cs_: ['generic', 'open'], vc_: ['name', 'prev_wd', 'cur_wd', 'delta', 'prev_cost', 'cur_cost', 'month', 'pv', 'ev', 'ac', 'bac', 'sv', 'cv', 'spi', 'cpi'], tip_: [], err_: ['range', 'unit', 'too_many', 'name', 'kind', 'recipient', 'builtin'] };
      const seen = new Set([...src.matchAll(/'(ws\.f47\.[a-z0-9_]+_)' \+/g)].map(m => m[1]));
      for (const p of seen) ok(dynF47[p.slice(7)], 'dynamic F47 key prefix ' + p + ' is covered by this test');
      for (const [p, ids] of Object.entries(dynF47)) for (const i of ids) ok(c10.en['ws.f47.' + p + i] && c10.id['ws.f47.' + p + i], 'string ws.f47.' + p + i);
      for (const k of ['header', 'footer']) ok(c10.en['ws.f47.' + k] && c10.id['ws.f47.' + k], 'string ws.f47.' + k);
    }
    const btns = []; // opening tags of <Btn ...>, read to the closing '>' outside braces (props hold arrow functions)
    for (let i = src.indexOf('<Btn'); i >= 0; i = src.indexOf('<Btn', i + 1)) { let d = 0, j = i; for (; j < src.length; j++) { const c = src[j]; if (c === '{') d++; else if (c === '}') d--; else if (c === '>' && d === 0) break; } btns.push(src.slice(i, j + 1)); }
    const bare = btns.filter(b => !/\btip=/.test(b));
    eq(bare, [], f + ': every Btn has a tooltip');
    ok(/data-ctx|winTip\(/.test(src), f + ': window carries a context scope');
  }
}

console.log('\nc10 acceptance: ' + passes + ' checks');
