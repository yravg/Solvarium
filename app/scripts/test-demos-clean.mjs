// test:demos-clean (T-DEMO-02 DEMO-R-005, docs/plans/demo-recreation.prd.md s. 5-6): our own demo files are at least as rich as the
// originals (T3), share none of their text or structure (T4), build byte-for-byte the same every time (pinned SHA-256) and import and
// schedule in Solvarium with zero errors (DEMO-R-004). Reads only demos/spec/, demos/spec-allow.json and demos/expected/; never a vendor file.
// Spider slots SKIP until owner step O1 (demos/templates/spider-blank.sprj). Local gate (owner 2026-11-15: no GitHub Actions).
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseXER } from '../src/io/xer.js';
import { loadSpecs, specContext, generateP6, checkCoverage, cpm, loadAllow } from '../../demos/lib/p6gen.mjs';
import { buildSlot } from '../../demos/lib/solvcheck.mjs';
import { spiderStatus, generateSpider } from '../../demos/lib/spidergen.mjs';
import { xerFile, xerProjects, stringHashes, wbsShape, networkWL, sha256, normaliseString } from '../../demos/lib/fingerprint.mjs';

let fails = 0;
const ok = (c, m) => { if (c) console.log('  ok   ' + m); else { fails++; console.log('  FAIL ' + m); } };
const ROOT = new URL('../../', import.meta.url);

// ---------------------------------------------------------------- unit: the CPM on a hand-worked network
console.log('cpm (hand-worked)');
{ // A(2) -FS-> B(3); A -SS+1-> C(1); B, C -FS-> D(0). ES A0 B2 C1 D5; LS A0 B2 C4 D5; TF A0 B0 C3; FF C3
  const acts = [{ i: 0, dur: 2, preds: [], status: 'N' }, { i: 1, dur: 3, preds: [{ p: 0, type: 'FS', lag: 0 }], status: 'N' },
    { i: 2, dur: 1, preds: [{ p: 0, type: 'SS', lag: 1 }], status: 'N' }, { i: 3, dur: 0, preds: [{ p: 1, type: 'FS', lag: 0 }, { p: 2, type: 'FS', lag: 0 }], status: 'N' }];
  const r = cpm(acts, 0, 0);
  ok(r.ES.join() === '0,2,1,5' && r.EF.join() === '2,5,2,5', 'forward pass ES 0,2,1,5 EF 2,5,2,5 (got ' + r.ES + ' / ' + r.EF + ')');
  ok(r.LS.join() === '0,2,4,5' && r.TF.join() === '0,0,3,0' && r.FF[2] === 3, 'backward pass LS 0,2,4,5 TF 0,0,3,0, free float of C 3');
  acts[2].cstr = { type: 'ALAP' };
  const r2 = cpm(acts, 0, 0);
  ok(r2.ES[2] === 4 && r2.EF[2] === 5, 'ALAP moves C to its free-float limit (ES 4)');
}

// ---------------------------------------------------------------- unit: p6gen on a tiny slot-like spec (hand-checked counts)
console.log('p6gen (tiny spec)');
{
  const tiny = { slot: 'p6-unit', kind: 'p6', features: { activities: 6, activitiesStarted: 0, links: 6, wbs: 3 },
    shape: { projects: [{ acts: 6, links: 6, wbs: 3 }] },
    tables: {
      CURRTYPE: { rows: 2, fields: ['curr_id', 'curr_short_name', 'curr_type'], enums: {} },
      PROJECT: { rows: 1, fields: ['proj_id', 'proj_short_name', 'clndr_id', 'plan_start_date', 'last_recalc_date', 'export_flag'], enums: { export_flag: ['Y'] } },
      CALENDAR: { rows: 2, fields: ['clndr_id', 'clndr_name', 'clndr_type', 'clndr_data', 'day_hr_cnt', 'default_flag'], enums: { clndr_type: ['CA_Base'], default_flag: ['N', 'Y'] } },
      PROJWBS: { rows: 3, fields: ['wbs_id', 'proj_id', 'parent_wbs_id', 'wbs_name', 'wbs_short_name', 'proj_node_flag'], enums: { proj_node_flag: ['N', 'Y'] } },
      RSRC: { rows: 2, fields: ['rsrc_id', 'rsrc_name', 'rsrc_short_name', 'clndr_id'], enums: {} },
      TASK: { rows: 6, fields: ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'early_start_date', 'early_end_date', 'target_start_date', 'target_end_date'],
        enums: { task_type: ['TT_FinMile', 'TT_Mile', 'TT_Task'], status_code: ['TK_NotStart'] } },
      TASKPRED: { rows: 6, fields: ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt'], enums: { pred_type: ['PR_FS', 'PR_SS'] } },
      TASKRSRC: { rows: 4, fields: ['taskrsrc_id', 'task_id', 'proj_id', 'rsrc_id', 'target_qty', 'target_qty_per_hr'], enums: {} },
    }, strings: [] };
  const ctx = specContext({ p6: { 'p6-unit': tiny }, all: [tiny] });
  const g = generateP6(tiny, ctx), px = parseXER(g.text), T = (n) => px.tables[n].rows;
  ok(Object.keys(px.tables).join() === 'CURRTYPE,PROJECT,CALENDAR,PROJWBS,RSRC,TASK,TASKPRED,TASKRSRC', 'exactly the spec tables, in P6 parent-first order (got ' + Object.keys(px.tables) + ')');
  ok(T('TASK').length === 6 && T('PROJWBS').length === 3 && T('PROJECT').length === 1 && T('CALENDAR').length === 2 && T('CURRTYPE').length === 2 && T('RSRC').length === 2 && T('TASKRSRC').length === 4,
    'rows: TASK 6, PROJWBS 3, PROJECT 1, CALENDAR 2, CURRTYPE 2, RSRC 2, TASKRSRC 4');
  ok(T('TASKPRED').length >= 6 && T('PROJWBS').filter((w) => w.proj_node_flag === 'Y').length === 1, 'TASKPRED >= 6 rows, one project node');
  ok(px.tables.TASK.fields.join() === ['task_id', ...tiny.tables.TASK.fields.filter((f) => f !== 'task_id')].join(), 'TASK columns = the spec fields, primary key first');
  ok(checkCoverage(tiny, px).length === 0, 'T3 coverage of the tiny spec: no gap');
  const tasks = T('TASK'), byId = new Map(tasks.map((t) => [t.task_id, t]));
  ok(tasks[0].task_type === 'TT_Mile' && tasks[5].task_type === 'TT_FinMile' && tasks.slice(1, 5).every((t) => t.task_type === 'TT_Task'), 'start milestone, four tasks, finish milestone');
  const preds = new Set(T('TASKPRED').map((l) => l.task_id)), succs = new Set(T('TASKPRED').map((l) => l.pred_task_id));
  ok(tasks.slice(1).every((t) => preds.has(t.task_id)) && tasks.slice(0, 5).every((t) => succs.has(t.task_id)), 'every activity has a predecessor (but the first) and a successor (but the last)');
  ok(T('TASKPRED').every((l) => byId.has(l.task_id) && byId.has(l.pred_task_id) && +l.pred_task_id < +l.task_id), 'links resolve and run forward (no loop)');
  ok(tasks.every((t) => +t.target_drtn_hr_cnt % 8 === 0) && tasks.filter((t) => /Mile/.test(t.task_type)).every((t) => t.target_drtn_hr_cnt === '0'), 'durations are whole 8 h days; milestones 0 h');
  ok(T('CALENDAR').filter((c) => c.default_flag === 'Y').length === 1 && /^\(0\|\|CalendarData\(\)\(\(0\|\|DaysOfWeek\(\)/.test(T('CALENDAR')[0].clndr_data), 'one default calendar; clndr_data in the P6 blob layout');
  ok(generateP6(tiny, ctx).text === g.text, 'same seed, same bytes');
  ok(generateP6(tiny, ctx, { seed: 2 }).text !== g.text, 'another seed, another file');
}

// ---------------------------------------------------------------- integrity of one generated file
// Keys unique, foreign keys resolve, every activity linked both ways (but each project's open start / finish), dates ordered.
// By design not resolved (P6 never exports the target in a project XER): RSRC.user_id, RSRC.shift_id, WBSRSRC_QTY.wbsrsrc_id and
// the project node's parent_wbs_id (the EPS node).
const FK = [['PROJECT', 'clndr_id', 'CALENDAR', 'clndr_id'], ['PROJWBS', 'proj_id', 'PROJECT', 'proj_id'], ['TASK', 'wbs_id', 'PROJWBS', 'wbs_id'], ['TASK', 'clndr_id', 'CALENDAR', 'clndr_id'], ['TASK', 'rsrc_id', 'RSRC', 'rsrc_id'],
  ['TASKPRED', 'task_id', 'TASK', 'task_id'], ['TASKPRED', 'pred_task_id', 'TASK', 'task_id'], ['TASKRSRC', 'task_id', 'TASK', 'task_id'], ['TASKRSRC', 'rsrc_id', 'RSRC', 'rsrc_id'], ['TASKRSRC', 'role_id', 'ROLES', 'role_id'],
  ['TASKRSRC', 'curv_id', 'RSRCCURVDATA', 'curv_id'], ['RSRC', 'clndr_id', 'CALENDAR', 'clndr_id'], ['RSRC', 'role_id', 'ROLES', 'role_id'], ['TASKACTV', 'actv_code_id', 'ACTVCODE', 'actv_code_id'], ['ACTVCODE', 'actv_code_type_id', 'ACTVTYPE', 'actv_code_type_id'],
  ['UDFVALUE', 'udf_type_id', 'UDFTYPE', 'udf_type_id'], ['TASKDOC', 'doc_id', 'DOCUMENT', 'doc_id'], ['TASKMEMO', 'memo_type_id', 'MEMOTYPE', 'memo_type_id'], ['TASKFIN', 'fin_dates_id', 'FINDATES', 'fin_dates_id'], ['TRSRCFIN', 'taskrsrc_id', 'TASKRSRC', 'taskrsrc_id'],
  ['PROJCOST', 'task_id', 'TASK', 'task_id'], ['PROJPCAT', 'proj_catg_id', 'PCATVAL', 'proj_catg_id'], ['RSRCRCAT', 'rsrc_catg_id', 'RCATVAL', 'rsrc_catg_id'], ['TASKRISK', 'risk_id', 'PROJRISK', 'risk_id'], ['PROJISSU', 'thresh_id', 'PROJTHRS', 'thresh_id'],
  ['CALENDAR', 'base_clndr_id', 'CALENDAR', 'clndr_id'], ['CALENDAR', 'proj_id', 'PROJECT', 'proj_id'], ['RSRCRATE', 'rsrc_id', 'RSRC', 'rsrc_id'], ['ROLERATE', 'role_id', 'ROLES', 'role_id'], ['PROJWBS', 'obs_id', 'OBS', 'obs_id']];
const PKS = { PROJECT: 'proj_id', PROJWBS: 'wbs_id', TASK: 'task_id', TASKPRED: 'task_pred_id', TASKRSRC: 'taskrsrc_id', CALENDAR: 'clndr_id', RSRC: 'rsrc_id', ACTVCODE: 'actv_code_id', DOCUMENT: 'doc_id', UDFTYPE: 'udf_type_id' };
function integrity(px) {
  const bad = [], T = (n) => (px.tables[n] ? px.tables[n].rows : []);
  for (const [t, k] of Object.entries(PKS)) { const v = T(t).map((r) => r[k]); if (new Set(v).size !== v.length) bad.push(t + '.' + k + ' not unique'); }
  for (const [t, f, pt, pf] of FK) { if (!px.tables[t] || !px.tables[t].fields.includes(f)) continue; const keys = new Set(T(pt).map((r) => r[pf])); const miss = T(t).filter((r) => r[f] && !keys.has(r[f])).length; if (miss) bad.push(t + '.' + f + ' -> ' + pt + ': ' + miss + ' unresolved'); }
  const tasks = T('TASK'), has = (rows, k) => new Set(rows.map((r) => r[k]));
  const withPred = has(T('TASKPRED'), 'task_id'), withSucc = has(T('TASKPRED'), 'pred_task_id');
  for (const p of T('PROJECT')) {
    const mine = tasks.filter((t) => t.proj_id === p.proj_id);
    const noPred = mine.filter((t) => !withPred.has(t.task_id)), noSucc = mine.filter((t) => !withSucc.has(t.task_id));
    if (noPred.length > 1 || noSucc.length > 1) bad.push(p.proj_id + ': ' + noPred.length + ' open starts, ' + noSucc.length + ' open finishes');
    const dd = p.last_recalc_date;
    for (const t of mine) {
      if (t.act_start_date && !(t.act_start_date < dd)) bad.push(t.task_code + ' actual start not before the data date');
      if (t.act_end_date && !(t.act_end_date <= dd)) bad.push(t.task_code + ' actual finish after the data date');
      if (t.late_start_date && t.early_start_date > t.late_start_date) bad.push(t.task_code + ' early start after late start');
      if (t.target_start_date === '' || t.target_end_date === '') bad.push(t.task_code + ' no target dates');
    }
  }
  return bad;
}

// ---------------------------------------------------------------- allowances (demos/spec-allow.json)
console.log('T4 allowances');
const allow = loadAllow();
for (const a of allow) {
  const [file, line] = String(a.where || '').split(':'), path = new URL(file, ROOT);
  const src = file.startsWith('app/src/') && existsSync(path) ? readFileSync(path, 'utf8').split(/\r?\n/)[+line - 1] || '' : '';
  ok(sha256(normaliseString(a.string)) === a.sha256 && src.includes(a.string), 'allowance "' + a.string + '" hashes to its entry and is written by ' + a.where);
}

// ---------------------------------------------------------------- every P6 slot
const specs = loadSpecs(), ctx = specContext(specs);
const PIN = new URL('../../demos/expected/p6-sha256.json', import.meta.url), pin = existsSync(PIN) ? JSON.parse(readFileSync(PIN, 'utf8')) : { slots: {} };
const allP6Wbs = new Set(), allP6Net = new Set();
for (const s of Object.values(specs.p6)) for (const g of [s.shape.file, ...s.shape.projects]) { for (const h of g.wbsShape) allP6Wbs.add(h); allP6Net.add(g.network); }
const OUT = new URL('../../demos/out/expected/', import.meta.url); mkdirSync(OUT, { recursive: true });
const table = [];
for (const slot of Object.keys(specs.p6).sort()) {
  const spec = specs.p6[slot];
  console.log(slot);
  const b = buildSlot(spec, ctx), px = parseXER(b.text);
  const gaps = checkCoverage(spec, px);
  ok(!gaps.length, 'T3 coverage vs spec (tables, rows, fields, enum codes)' + (gaps.length ? ': ' + gaps.slice(0, 5).join('; ') : ''));
  if (slot === 'p6-13') { const n = px.tables.PROJECT.rows.length, a = px.tables.TASK.rows.length; ok(n === spec.features.projects && a >= spec.features.activities, 'compiled slot: ' + n + ' projects (spec ' + spec.features.projects + '), ' + a + ' activities (spec >= ' + spec.features.activities + ')'); }
  if (spec.features.crossProjectLinks) ok(px.tables.TASKPRED.rows.filter((l) => l.pred_proj_id !== l.proj_id).length >= spec.features.crossProjectLinks, 'cross-project links >= ' + spec.features.crossProjectLinks);
  // T4 strings: none of our normalised text hashes is in the slot's strings (allowances excepted)
  const allowed = new Set(allow.map((a) => a.sha256)), vend = new Set(spec.strings);
  const hits = stringHashes(xerFile(px)).filter((h) => vend.has(h) && !allowed.has(h));
  const allowHits = stringHashes(xerFile(px)).filter((h) => vend.has(h) && allowed.has(h)).length;
  ok(!hits.length, 'T4 strings: 0 shared with the original' + (allowHits ? ' (' + allowHits + ' allowance(s) used)' : '') + (hits.length ? ', ' + hits.length + ' shared' : ''));
  // T4 shape: no WBS tree signature and no logic network fingerprint of any P6 original
  const ours = [xerFile(px), ...xerProjects(px)];
  const wbsHit = ours.flatMap((g) => wbsShape(g.wbs)).filter((h) => allP6Wbs.has(h)).length, netHit = ours.map((g) => networkWL(g.acts, g.links)).filter((h) => allP6Net.has(h)).length;
  ok(!wbsHit && !netHit, 'T4 shape: no WBS signature / WL network hash of any original (' + wbsHit + ' / ' + netHit + ')');
  const integ = integrity(px);
  ok(!integ.length, 'integrity: unique keys, foreign keys resolve, every activity linked both ways, actuals before the data date, early <= late' + (integ.length ? ': ' + integ.slice(0, 4).join('; ') : ''));
  ok(/^[\t\r\n\x20-\x7e]*$/.test(b.text), 'plain ASCII (any P6 code page reads it)');
  // determinism + pin
  const again = buildSlot(spec, ctx);
  ok(again.text === b.text, 'determinism: a second build gives the same bytes');
  const p = pin.slots[slot];
  ok(p && p.sha256 === b.summary.sha256 && p.activities === b.summary.activities && JSON.stringify(p.projects) === JSON.stringify(b.summary.projects), 'matches demos/expected/p6-sha256.json (sha256, activities, Solvarium finish per project)');
  // DEMO-R-004
  ok(!b.chk.errors.length, 'imports in Solvarium (xerToProject + importCheck) and schedules (solveCPM): ' + b.chk.projects.length + ' project(s), ' + b.chk.errors.length + ' error(s)' + (b.chk.errors.length ? ': ' + b.chk.errors.slice(0, 3).join('; ') : ''));
  ok(b.chk.agree.match === b.chk.agree.total, 'engine dates equal the dates written into the file (independent CPM): ' + b.chk.agree.match + '/' + b.chk.agree.total);
  writeFileSync(new URL(slot + '.dates.json', OUT), JSON.stringify(b.dates, null, 1) + '\n');
  table.push([slot, gaps.length ? 'FAIL' : 'pass', hits.length || wbsHit || netHit ? 'FAIL' : 'pass', b.chk.errors.length ? 'FAIL' : 'pass', again.text === b.text && p && p.sha256 === b.summary.sha256 ? 'pass' : 'FAIL', b.summary.activities, b.chk.warnings.length]);
}

// ---------------------------------------------------------------- Spider slots (owner step O1)
const st = spiderStatus(), spSlots = specs.all.filter((s) => s.kind === 'spider').map((s) => s.slot);
console.log('spider (' + spSlots.length + ' slots)');
if (!st.ready) { console.log('  SKIP ' + spSlots.length + ' Spider slots: ' + st.reason); let refused = false; try { generateSpider({ slot: spSlots[0] }); } catch (e) { refused = /O1 pending/.test(e.message); } ok(refused, 'spidergen refuses without the blank template (no fallback template)'); }
else console.log('  template present: the Spider part of Run B (DEMO-R-003) is still to build');

// ---------------------------------------------------------------- no client codes in tracked files
console.log('test:no-client-codes');
try { const out = execFileSync(process.execPath, [new URL('./test-no-client-codes.mjs', import.meta.url).pathname], { encoding: 'utf8' }); ok(true, out.trim().split(/\r?\n/).pop()); }
catch (e) { ok(false, 'test:no-client-codes failed: ' + String(e.stdout || e.message).trim().split(/\r?\n/).pop()); }

console.log('\nslot   T3    T4    import determinism activities solvarium-warnings');
for (const r of table) console.log(r[0] + '  ' + r[1] + '  ' + r[2] + '  ' + r[3] + '   ' + r[4] + '        ' + String(r[5]).padStart(5) + '  ' + r[6]);
console.log(fails ? '\ntest:demos-clean FAILED (' + fails + ')' : '\ntest:demos-clean OK');
process.exit(fails ? 1 : 0);
