// PlanLab wave 4 (pl4-io): IMP-001 (P6 risks read into the risk register) and IMP-003 (the exported XER is well formed, checked the way a
// loader would: structure, keys, references, enumerations). Every file is built in the test; no fixture is read.
// Usage: node scripts/test-pl4-io.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as X from '../src/io/xer.js';
import { analyze, xerUserData } from '../src/workspace/logic/importWizard.js';
import { p6Risks, acceptProposal, validateRisk } from '../src/analysis/risk/register.js';
import { synthProject } from './synth-fixtures.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('  ✓ ' + m); };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ✓ ' + m); };
const bytes = (text) => new TextEncoder().encode(text);
const tbl = (T, name, fields, rows) => { T[name] = { fields, rows: rows.map(v => Object.fromEntries(fields.map((f, i) => [f, String(v[i])]))) }; };

// The risk tables with the columns P6 writes (column names read from the header lines of P6 exports; the rows here are invented).
const RISK_F = ['risk_id', 'risk_code', 'proj_id', 'add_date', 'status_code', 'risk_name', 'risk_type_id', 'rsrc_id', 'risk_desc', 'risk_to_type', 'identified_by_id', 'response_type', 'response_text', 'pre_rsp_prblty', 'pre_rsp_schd_prblty', 'pre_rsp_cost_prblty', 'post_rsp_prblty', 'post_rsp_schd_prblty', 'post_rsp_cost_prblty', 'risk_cause', 'risk_effect', 'notes', 'risk_descr'];
function sourceWithRisks(project, { udf = false } = {}) {
  const px = X.parseXER(X.projectToXER(project, E.solveCPM(project), { start: '2024-07-15' })), T = px.tables;
  for (const t of ['TASK', 'TASKPRED', 'TASKRSRC']) for (const r of T[t].rows) r.task_id = String(+r.task_id + 5000); // P6's own id range
  for (const r of T.TASKPRED.rows) r.pred_task_id = String(+r.pred_task_id + 5000);
  const pid = T.PROJECT.rows[0].proj_id, tasks = T.TASK.rows;
  const risk = (id, code, proj, name, type, o = {}) => RISK_F.map(f => ({ risk_id: id, risk_code: code, proj_id: proj, risk_name: name, risk_type_id: type, add_date: '2024-07-01 00:00', status_code: 'RS_OPEN', risk_to_type: 'RT_Threat', pre_rsp_prblty: 5, ...o })[f] ?? '');
  tbl(T, 'RISKTYPE', ['risk_type_id', 'seq_num', 'risk_type', 'parent_risk_type_id'], [[71, 1, 'Weather', ''], [72, 2, 'Supply', '']]);
  tbl(T, 'PROJRISK', RISK_F, [
    risk(301, 'RK-1', pid, 'Monsoon stops the earthworks', 71, { risk_desc: 'Site floods in the wet season.', risk_cause: 'Heavy rain.', risk_effect: 'Earthworks stop.', response_type: 'RR_Reduce', response_text: 'Temporary drainage before June' }),
    risk(302, 'RK-2', pid, 'Late steel delivery', 72, { status_code: 'RS_MANAGED', notes: 'Single supplier.' }),
    risk(303, 'RK-3', pid, 'Permit renewal', ''),
    risk(304, 'RK-9', 777, 'Risk of another project', 71)]);
  tbl(T, 'TASKRISK', ['task_id', 'risk_id', 'proj_id'], [[tasks[0].task_id, 301, pid], [tasks[2].task_id, 301, pid], [tasks[1].task_id, 302, pid], [999999, 302, pid], [tasks[3].task_id, 304, 777]]);
  if (udf) { tbl(T, 'UDFTYPE', ['udf_type_id', 'table_name', 'udf_type_name', 'udf_type_label', 'logical_data_type'], [[31, 'TASK', 'user_text_1', 'Zone', 'FT_TEXT']]); tbl(T, 'UDFVALUE', ['udf_type_id', 'fk_id', 'proj_id', 'udf_date', 'udf_number', 'udf_text'], [[31, tasks[0].task_id, pid, '', '', 'North']]); }
  return { text: X.writeXER(px), codes: tasks.map(t => t.task_code) };
}

console.log('IMP-001 P6 risks (RISKTYPE / PROJRISK / TASKRISK) are read by the import and offered to the risk register');
{
  const S = sourceWithRisks(E.buildConstruction()), A = analyze({ files: [{ name: 'risks.xer', bytes: bytes(S.text) }] });
  ok(A.ok && A.kind === 'XER', 'the import wizard reads the file (' + (A.error || 'ok') + ')');
  const kept = A.project.ext && A.project.ext.F16 && A.project.ext.F16.risks;
  eq(kept && kept.map(r => [r.code, r.name, r.type, r.status, r.acts]), [['RK-1', 'Monsoon stops the earthworks', 'Weather', 'RS_OPEN', [S.codes[0], S.codes[2]]], ['RK-2', 'Late steel delivery', 'Supply', 'RS_MANAGED', [S.codes[1]]], ['RK-3', 'Permit renewal', '', 'RS_OPEN', []]],
    'the three risks of this project are kept on the project with their type, status and mapped activities (by activity ID); a file with risks and no UDF is enough');
  ok(!kept.some(r => r.code === 'RK-9') && !JSON.stringify(kept).includes('999999'), 'the risk of another project in the file and a mapping to an unknown activity are not read');
  eq([kept[0].text, kept[0].response, A.userData.counts.risks], ['Site floods in the wet season. Heavy rain. Earthworks stop.', 'Temporary drainage before June', 3], 'description, cause and effect are kept as the text, the response as the response');

  const props = p6Risks(A.project, []);
  eq(props.map(p => [p.id, p.kind, p.category, p.title, p.acts.length]), [['RK-1', 'P6 risk', 'Weather', 'Monsoon stops the earthworks', 2], ['RK-2', 'P6 risk', 'Supply', 'Late steel delivery', 1], ['RK-3', 'P6 risk', '', 'Permit renewal', 0]], 'the register offers each as a proposal of kind "P6 risk"');
  const reg = acceptProposal([], props[0]), row = reg[0], ids = new Set(A.project.activities.map(a => a.id));
  eq([row.id, row.title, row.category, row.source, row.acts, row.mitigation, row.status], ['R-01', 'Monsoon stops the earthworks', 'Weather', 'P6 risk', [S.codes[0], S.codes[2]], 'Temporary drainage before June', 'accepted'], 'accepted: a register row with the P6 name, type, mapped activities and response');
  ok(row.description.startsWith('P6 risk RK-1: Monsoon stops the earthworks. Site floods'), 'the row keeps where it came from and the P6 text');
  eq([validateRisk(row, ids), row.prob, row.o, row.ml, row.p], ['', 30, 1, 3, 6], 'it is a valid register row; probability and impact are the placeholders of every proposal (P6 stores scoring-matrix levels, not % or days)');
  eq(p6Risks(A.project, reg).map(p => p.id), ['RK-2', 'RK-3'], 'a risk already in the register is not offered again');
  eq(validateRisk(acceptProposal(reg, props[2]).pop(), ids), 'R-02: map it to at least one activity', 'a P6 risk with no activity is accepted as written and the register says what it still needs');
  eq([p6Risks(E.buildConstruction()), p6Risks(null), xerUserData(X.parseXER(X.projectToXER(E.buildConstruction(), E.solveCPM(E.buildConstruction()), { start: '2024-07-15' })), {})], [[], [], null], 'a project without P6 risks: no proposal, no user data');
  const gone = { ...A.project, activities: A.project.activities.filter(a => a.id !== S.codes[2]) };
  eq(p6Risks(gone)[0].acts, [S.codes[0]], 'an activity removed since the import is not named by the proposal');

  const view = readFileSync(new URL('../src/views/analysis/risk/Register.jsx', import.meta.url), 'utf8');
  ok(/\.\.\.proposeRisks\(ctx\.project, ctx\.cpm, st\.result\), \.\.\.p6Risks\(ctx\.project, st\.register\)/.test(view) && /list\.filter\(p => !done\[p\.text\]\)/.test(view), 'the Register screen lists them with the other proposals (Accept, Edit then accept, Reject; a decided one is not shown again)');

  // export with the source file, then import again: the risks are still there, on the renumbered activities
  const edited = { ...A.project, activities: A.project.activities.filter(a => a.id !== S.codes[1]).map(a => ({ ...a, preds: a.preds.filter(q => q.id !== S.codes[1]) })) };
  const text = X.projectToXER(edited, E.solveCPM(edited), { start: A.meta.day0, source: S.text, taskIdMap: A.meta.taskIdMap }), out = X.parseXER(text);
  const B = analyze({ files: [{ name: 'again.xer', bytes: bytes(text) }] });
  eq(B.project.ext.F16.risks.map(r => [r.code, r.acts]), [['RK-1', [S.codes[0], S.codes[2]]], ['RK-2', []], ['RK-3', []]], 'exported to P6 with the source file and imported again: the same risks on the same activities; the mapping of a removed activity is gone');
  const have = new Set(out.tables.PROJRISK.rows.map(r => r.risk_id));
  ok(out.tables.TASKRISK.rows.every(r => have.has(r.risk_id)) && !have.has('304'), 'no exported risk mapping points at a risk that was not exported');
  eq(xerProblems(text), [], 'and that file is well formed');
}

// ---------------------------------------------------------------- IMP-003: what a loader checks before it reads a single activity
// -> a list of problems in words (empty = well formed). Structure of the text, then keys and references of the tables.
function xerProblems(text) {
  const out = [], bad = (m) => { if (out.length < 12) out.push(m); };
  const lines = text.split('\r\n');
  if (/\r|\n/.test(lines.join(''))) bad('a line break that is not CRLF');
  if (!/^ERMHDR\t[\d.]+\t\d{4}-\d\d-\d\d\t/.test(lines[0])) bad('the first line is not an ERMHDR header with version and date');
  if (lines[lines.length - 1] !== '%E' || lines.filter(l => l === '%E').length !== 1) bad('the file does not end with exactly one %E');
  const T = {}; let name = null, fields = null;
  lines.slice(1, -1).forEach((l, i) => {
    const c = l.split('\t'), at = 'line ' + (i + 2);
    if (c[0] === '%T') { name = c[1]; fields = null; if (!name || c.length !== 2) bad(at + ': bad %T'); if (T[name]) bad(at + ': table ' + name + ' twice'); T[name] = { fields: [], rows: [] }; }
    else if (c[0] === '%F') { if (!name || fields) bad(at + ': %F without its %T'); fields = c.slice(1); if (new Set(fields).size !== fields.length || fields.some(f => !/^\w+$/.test(f))) bad(at + ': ' + name + ' has a repeated or unnamed column'); if (name) T[name].fields = fields; }
    else if (c[0] === '%R') { if (!fields) bad(at + ': %R before %F'); else if (c.length - 1 !== fields.length) bad(at + ': ' + name + ' row has ' + (c.length - 1) + ' values for ' + fields.length + ' columns'); else T[name].rows.push(Object.fromEntries(fields.map((f, k) => [f, c[k + 1]]))); }
    else bad(at + ': not a %T, %F or %R line');
  });
  const rows = (t) => (T[t] ? T[t].rows : []);
  for (const t of ['PROJECT', 'CALENDAR', 'PROJWBS', 'TASK']) if (!rows(t).length) bad('table ' + t + ' is missing or empty');
  const PK = { CURRTYPE: 'curr_id', PROJECT: 'proj_id', CALENDAR: 'clndr_id', PROJWBS: 'wbs_id', RSRC: 'rsrc_id', TASK: 'task_id', TASKPRED: 'task_pred_id', TASKRSRC: 'taskrsrc_id', ACTVTYPE: 'actv_code_type_id', ACTVCODE: 'actv_code_id', UDFTYPE: 'udf_type_id', RISKTYPE: 'risk_type_id', PROJRISK: 'risk_id' };
  const keys = {};
  for (const [t, k] of Object.entries(PK)) {
    keys[t] = new Set();
    for (const r of rows(t)) { if (!/^\d+$/.test(r[k] || '')) bad(t + '.' + k + ' is not a number: "' + r[k] + '"'); if (keys[t].has(r[k])) bad(t + '.' + k + ' ' + r[k] + ' twice'); keys[t].add(r[k]); }
  }
  const FK = [['PROJWBS', 'proj_id', 'PROJECT'], ['TASK', 'proj_id', 'PROJECT'], ['TASK', 'wbs_id', 'PROJWBS'], ['TASK', 'clndr_id', 'CALENDAR'], ['TASK', 'rsrc_id', 'RSRC'], ['PROJECT', 'clndr_id', 'CALENDAR'], ['RSRC', 'clndr_id', 'CALENDAR'],
    ['TASKPRED', 'task_id', 'TASK'], ['TASKPRED', 'pred_task_id', 'TASK'], ['TASKPRED', 'proj_id', 'PROJECT'], ['TASKPRED', 'pred_proj_id', 'PROJECT'], ['TASKRSRC', 'task_id', 'TASK'], ['TASKRSRC', 'rsrc_id', 'RSRC'], ['TASKRSRC', 'proj_id', 'PROJECT'],
    ['ACTVCODE', 'actv_code_type_id', 'ACTVTYPE'], ['TASKACTV', 'actv_code_id', 'ACTVCODE'], ['TASKACTV', 'actv_code_type_id', 'ACTVTYPE'], ['TASKACTV', 'task_id', 'TASK'], ['UDFVALUE', 'udf_type_id', 'UDFTYPE'],
    ['PROJRISK', 'proj_id', 'PROJECT'], ['PROJRISK', 'risk_type_id', 'RISKTYPE'], ['TASKRISK', 'risk_id', 'PROJRISK'], ['TASKRISK', 'task_id', 'TASK']];
  for (const [t, f, to] of FK) for (const r of rows(t)) if (r[f] != null && r[f] !== '' && !keys[to].has(r[f])) bad(t + '.' + f + ' ' + r[f] + ' has no row in ' + to);
  const udfTo = Object.fromEntries(rows('UDFTYPE').map(u => [u.udf_type_id, u.table_name]));
  for (const r of rows('UDFVALUE')) { const to = udfTo[r.udf_type_id]; if (keys[to] && !keys[to].has(r.fk_id)) bad('UDFVALUE.fk_id ' + r.fk_id + ' has no row in ' + to); }
  for (const p of rows('PROJECT')) {
    const w = rows('PROJWBS').filter(x => x.proj_id === p.proj_id), root = w.filter(x => x.proj_node_flag === 'Y');
    if (root.length !== 1) bad('project ' + p.proj_id + ' has ' + root.length + ' WBS root nodes');
    for (const x of w) if (x.proj_node_flag !== 'Y' && !keys.PROJWBS.has(x.parent_wbs_id)) bad('WBS node ' + x.wbs_id + ' has no parent');
  }
  const codes = rows('TASK').map(t => t.proj_id + '|' + t.task_code);
  if (new Set(codes).size !== codes.length || rows('TASK').some(t => !t.task_code)) bad('an activity ID is empty or used twice in a project');
  const pairs = rows('TASKPRED').map(r => r.task_id + '|' + r.pred_task_id + '|' + r.pred_type);
  if (new Set(pairs).size !== pairs.length) bad('a relationship is written twice');
  if (rows('TASKPRED').some(r => r.task_id === r.pred_task_id)) bad('an activity is its own predecessor');
  const ENUM = { TASK: { task_type: /^TT_(Task|Rsrc|Mile|FinMile|LOE|WBS)$/, status_code: /^TK_(NotStart|Active|Complete)$/, duration_type: /^DT_\w+$/, cstr_type: /^(CS_\w+)?$/ }, TASKPRED: { pred_type: /^PR_(FS|SS|FF|SF)$/ } };
  for (const [t, cols] of Object.entries(ENUM)) for (const [f, re] of Object.entries(cols)) for (const r of rows(t)) if (r[f] != null && !re.test(r[f])) bad(t + '.' + f + ' "' + r[f] + '" is not a P6 value');
  for (const t of Object.keys(T)) for (const f of T[t].fields) {
    if (/_date2?$/.test(f) && f !== 'udf_date') for (const r of T[t].rows) if (r[f] && !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(r[f])) bad(t + '.' + f + ' "' + r[f] + '" is not yyyy-mm-dd hh:mm');
    if (/_hr_cnt$|_qty$/.test(f)) for (const r of T[t].rows) if (r[f] && !Number.isFinite(+r[f])) bad(t + '.' + f + ' "' + r[f] + '" is not a number');
  }
  return out;
}

console.log('IMP-003 the exported XER is well formed (header, table structure, unique keys, every reference resolves, P6 enumerations, dates)');
{
  const ugly = (p) => ({ ...p, activities: p.activities.map((a, i) => (i === 1 ? { ...a, name: 'Pour\tslab\r\nlevel 2 "east" %R' } : a)) });
  const cases = [['construction demo', E.buildConstruction()], ['construction demo, levelled', E.buildConstruction(), true], ['synthetic 60 activities', synthProject(11, 60)], ['synthetic 400 activities', synthProject(7, 400)], ['a name with a tab, a line break, quotes and %R', ugly(E.buildConstruction())]];
  for (const [label, p, level] of cases) {
    const res = level ? E.airl(p, E.makeOrder(p, E.solveCPM(p), 'LST')) : E.solveCPM(p), text = X.projectToXER(p, res, { start: '2024-07-15' });
    eq(xerProblems(text), [], label + ': no problem (' + X.parseXER(text).tables.TASK.rows.length + ' activities)');
    const again = X.projectToXER(X.xerToProject(text, {}).project, null, { start: '2024-07-15', source: text, taskIdMap: X.xerToProject(text, {}).meta.taskIdMap });
    eq(xerProblems(again), [], label + ': imported and exported again with its source file, still no problem');
  }
  const good = X.projectToXER(E.buildConstruction(), E.solveCPM(E.buildConstruction()), { start: '2024-07-15' }), px = () => X.parseXER(good);
  const broken = (f) => { const x = px(); f(x.tables); return xerProblems(X.writeXER(x)); };
  ok(broken(T => { T.TASK.rows[3].wbs_id = '424242'; }).some(m => /TASK\.wbs_id 424242 has no row in PROJWBS/.test(m)), 'the check is not empty: it names an activity on a WBS node that does not exist');
  ok(broken(T => { T.TASK.rows[3].task_id = T.TASK.rows[2].task_id; }).some(m => /TASK\.task_id \d+ twice/.test(m)), 'a key used twice');
  ok(broken(T => { T.TASKPRED.rows[0].pred_type = 'FS'; }).some(m => /pred_type "FS" is not a P6 value/.test(m)), 'a relationship type P6 does not know');
  ok(broken(T => { T.TASK.rows[0].target_start_date = '15/07/2024'; }).some(m => /TASK\.target_start_date "15\/07\/2024" is not yyyy-mm-dd hh:mm/.test(m)), 'a date in another format');
  ok(xerProblems(good.replace('%R\t', '%R\textra\t')).some(m => /row has \d+ values for \d+ columns/.test(m)) && xerProblems(good.replace(/\r\n%E$/, '')).length > 0, 'a row with one value too many; a file without %E');
}

console.log(`\n✓ pl4-io suite passed (${n} checks)`);
