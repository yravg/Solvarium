// Probe-pack parity harness: Solvarium's Spider profile against Spider's own exports of the probe pack (GUI runs, black box).
//
//   node scripts/probe-parity.mjs [--group CPM|RSC|MODE|MAT|COST|COMBO|BRIDGE|CPMV2|v26|<probe-id prefix>[,..]] [--json out.json]
//                                 [--verbose] [--input sprj|export] [--baseline file.json] [--no-drag]
//   env PROBE_PACK = the pack folder (default: the owner's copy); a missing pack SKIPs (exit 0).
//
// Per MANIFEST.csv row with exports: the INPUT is the probe's saved project (.sprj, io/sprj.js; `--input export` = the Spider JSON derived from the export),
// the OPTIONS are the run's PROJSETSCHED line mapped to the Spider-profile option record, the ENGINE is the one the app runs (CPM: networkFromSpider +
// solveTimeCpm + spiderExportFields + computeSpiderDrag; RSC: runSpiderLevel + runSpiderRscDrag), the EXPECTED values are Spider's raw export tables
// (exports/<probe>/<run>/raw/*.txt: oper, obs_cont, res, link). Comparison is EXACT: dates to the second (both sides are on the second grid), floats in
// the exported unit to 1e-9 relative (Spider prints full precision), flags and codes equal. Nothing is loosened to hide a mismatch.
//
// Verdict per probe: exact (every compared value equal) | mismatch (first 5 diffs: activity, field, expected, got) | skipped (reason).
// A mismatch has exactly one cause (a Solvarium bug, a harness/import artefact, a Spider GUI-only behaviour the export cannot express, or an ambiguous
// Spider rule), see docs/prds/spider-probe-baseline.md. Options of the run the engine has no switch for are listed per probe (`unmodelled`), never faked.
// --baseline file.json: exit 1 when a probe that file lists as exact is not exact any more (the regression guard group agents run).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { networkFromSpider } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { spiderExportFields, spiderSummary } from '../src/analysis/parity/spiderFloats.js';
import { computeSpiderDrag } from '../src/analysis/parity/spiderDrag.js';
import { runSpiderLevel, runSpiderRscDrag } from '../src/analysis/parity/spiderLevel.js';

const DEFAULT_PACK = 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack';
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const PACK = (process.env.PROBE_PACK || DEFAULT_PACK).replace(/\\/g, '/').replace(/\/?$/, '/');
const VERBOSE = flag('--verbose'), INPUT = opt('--input') || 'sprj', DRAG = !flag('--no-drag');
const MAX_DRAG_TASKS = 80; // RSC drag = one levelling per activity; the probes are tiny, a bigger project is reported as skipped for that field
const TOL = 1e-9;

// ---------------------------------------------------------------------------------------------------------------- reading the pack
function csv(text) {
  const rows = []; let r = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  const h = rows[0];
  return rows.slice(1).filter(x => x.length > 1).map(x => Object.fromEntries(h.map((k, i) => [k, x[i] ?? ''])));
}
// Spider raw table (tab separated, header row). Academy writes dd/mm/yyyy, v26 mm/dd/yy.
function table(dir, name) {
  const f = dir + name + '.txt';
  if (!existsSync(f)) return null;
  const L = readFileSync(f, 'utf8').split('\n').map(s => s.replace(/\r$/, '')).filter(s => s !== '');
  if (!L.length) return [];
  const H = L[0].split('\t');
  return L.slice(1).map(l => { const v = l.split('\t'); return Object.fromEntries(H.map((k, i) => [k, v[i] ?? ''])); });
}
function dt(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(s || '').trim());
  if (!m) return null;
  const four = m[3].length === 4; let y = +m[3]; if (!four) y += y < 70 ? 2000 : 1900;
  const [d, mo] = four ? [+m[1], +m[2]] : [+m[2], +m[1]];
  return Date.UTC(y, mo - 1, d, +m[4], +m[5], +(m[6] || 0));
}
const nu = (s) => (s === '' || s == null || !Number.isFinite(+s) ? null : +s);
const show = (ms) => { if (ms == null) return 'none'; const d = new Date(ms).toISOString(); return d.slice(0, 16).replace('T', ' ') + (ms % 60000 ? d.slice(16, 19) : ''); };

// ---------------------------------------------------------------------------------------------------------------- comparison ledger
function ledger() {
  const f = {}, diffs = [];
  const tally = (field, ok) => { const c = (f[field] = f[field] || [0, 0]); c[1]++; if (ok) c[0]++; };
  const miss = (code, field, expected, got) => diffs.push({ code, field, expected, got });
  return {
    f, diffs,
    date(code, field, exp, got) { if (exp == null) return; const ok = got === exp; tally(field, ok); if (!ok) miss(code, field, show(exp), show(got)); },
    num(code, field, exp, got) { if (exp == null) return; const ok = got != null && Math.abs(got - exp) <= TOL * Math.max(1, Math.abs(exp)); tally(field, ok); if (!ok) miss(code, field, exp, got == null ? null : +(+got).toPrecision(12)); },
    same(code, field, exp, got) { const ok = String(got) === String(exp); tally(field, ok); if (!ok) miss(code, field, exp, got); },
  };
}

// ---------------------------------------------------------------------------------------------------------------- run options
// PROJSETSCHED(TYPE:.., PRIORPHASE:.., ...) -> { kv, type, field, direction, resetPrior, unmodelled[], assumed[] }
const SCRIPT_FIELD = { Start: 'start', AlapStart: 'alapStart', AsapStart: 'asapStart', AlapFin: 'alapFinish', AsapFin: 'asapFinish' };
function optionsOf(row) {
  const kv = {};
  for (const p of row.projsetsched.replace(/^\s*PROJSETSCHED\s*\(/i, '').replace(/\)\s*;?\s*$/, '').split(',')) { const i = p.indexOf(':'); if (i > 0) kv[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
  const run = row.run, unmodelled = [], assumed = [];
  let type = kv.TYPE;
  if (!type) { type = /std/.test(run) ? 'STANDARD' : 'ADVANCED'; assumed.push(`TYPE ${type}: the row has no PROJSETSCHED line, taken from the run name`); }
  // a run named *_noprior ran with PRIOROPER N (the Prior of an activity is not a criterion): the engine's switch is to read every Prior as 0
  const priorOper = kv.PRIOROPER ? kv.PRIOROPER === 'Y' : !/noprior/.test(run);
  const field = kv.PRIOR ? SCRIPT_FIELD[kv.PRIOR] : 'start';
  if (kv.PRIOR && !field) unmodelled.push(`PRIOR: ${kv.PRIOR} (the engine's priority fields are Start, AlapStart, AsapStart, AlapFin, AsapFin)`);
  for (const [k, v, why] of [['PRIORPHASE', 'Y', 'phase priority needs the phase values of the project'], ['DIRFORW', 'N', 'backward levelling'], ['SPLITDIS', 'Y', 'splitting disabled'], ['WORKMIN', 'Y', 'work minimisation'],
    ['IGNFACTLINK', 'Y', 'ignore links of actual dates'], ['WITHOUTFLOAT', 'Y', 'calculation without floats'], ['PRIORPOOL', 'Y', 'skill pool priority'], ['MINPARALL', 'N', 'parallel minimisation off: the engine levels as MINPARALL Y']]) if (kv[k] === v) unmodelled.push(`${k}: ${v} (${why})`);
  // MINPARALL Y is the batch default of every run; the engine's minimizeParallel is an assumed sequence rule for variable workloads (RCS-013), not what Spider does on fixed loads
  if (kv.MINPARALL === 'Y') assumed.push('MINPARALL Y not passed to the engine (it is the default of every run; minimizeParallel is an assumed rule for variable workloads)');
  if (/^reconstructed/.test(row.settings_source || '')) assumed.push('options reconstructed from the pipeline (not the executed script): the PROJSETSCHED line may differ from what the GUI run used');
  return { kv, type, field: field || 'start', direction: kv.ORDERASC === 'N' ? 'desc' : 'asc', priorOper, unmodelled, assumed };
}

// ---------------------------------------------------------------------------------------------------------------- the two engines
const carried = (rows, col, gui) => rows.length > 0 && col in rows[0] && (gui || rows.some(r => r[col] !== ''));

function projectRow(dir) { // the project line (Level 1) of wbs_cont = the activity structure (obs_cont is the resource structure: it only spans the activities with resources)
  const t = table(dir, 'wbs_cont') || table(dir, 'obs_cont');
  return t && (t.find(r => r.Level === '1') || t[0]) || null;
}

function compareCpm(L, spj, exp, ctx) {
  const net = networkFromSpider(spj, { unit: 1000 }), res = solveTimeCpm(net);
  if (!res.ok) throw new Error('CPM failed: ' + res.error);
  const byCode = new Map(exp.map(r => [r.Code, r]));
  const gui = ctx.gui;
  const fam = { super: carried(exp, 'ReservSuperH', gui), neg: carried(exp, 'f_ReservNegStartH', gui), days: carried(exp, 'f_ReservNumDays', gui), type: carried(exp, 'f_CritType', gui), drag: carried(exp, 'f_DRAGH', gui) };
  const drag = fam.drag ? computeSpiderDrag(net) : null;
  net.tasks.forEach((t, i) => {
    const e = byCode.get(t.code); if (!e) { L.same(t.code, 'present in export', 'yes', 'no'); return; }
    const x = spiderExportFields(res.floats[i]);
    L.date(t.code, 'AsapStart', dt(e.AsapStart), res.ES[i]); L.date(t.code, 'AsapFin', dt(e.AsapFin), res.EF[i]);
    L.date(t.code, 'AlapStart', dt(e.AlapStart), res.LS[i]); L.date(t.code, 'AlapFin', dt(e.AlapFin), res.LF[i]);
    const ps = res.placed ? res.placed.ES[i] : res.ES[i], pf = res.placed ? res.placed.EF[i] : res.EF[i];
    L.date(t.code, 'Start', dt(e.Start), ps); L.date(t.code, 'Fin', dt(e.Fin), pf);
    const hs = ['Reserv', 'ReservD', 'ReservFinH', 'ReservFinD', 'f_FreeReservH', 'f_FreeReservD', ...(fam.super ? ['ReservSuperH', 'ReservSuperD', 'f_ReservSuperNegH', 'f_ReservSuperNegD', 'f_FlexFinH', 'f_FlexFinD', 'f_FlexStartH', 'f_FlexStartD'] : []),
      ...(fam.neg ? ['f_ReservNegFinH', 'f_ReservNegFinD', 'f_ReservNegStartH', 'f_ReservNegStartD'] : []), ...(fam.days ? ['f_ReservNumDays', 'f_ReservFinNumDays'] : []), 'NumDays'];
    for (const k of hs) L.num(t.code, k, nu(e[k]) ?? (k in e ? 0 : null), x[k]);
    L.same(t.code, 'f_Critical', e.f_Critical === '1' ? '1' : '', x.f_Critical);
    if (fam.type) L.same(t.code, 'f_CritType', e.f_CritType, x.f_CritType);
    if (drag && drag.ok) { L.num(t.code, 'f_DRAGH', nu(e.f_DRAGH) ?? 0, drag.hours[i] ?? 0); L.num(t.code, 'f_DRAGD', nu(e.f_DRAGD) ?? 0, drag.days[i] ?? 0); }
  });
  const p = projectRow(ctx.dir);
  if (p) {
    const base = { ES: res.ES, EF: res.EF, LS: res.LS, LF: res.LF }, s = spiderSummary(net, base);
    const live = net.tasks.map((_, i) => i).filter(i => net.tasks[i].type !== 'hammock' && res.ES[i] != null);
    L.date('project', 'Start', dt(p.AsapStart), live.length ? Math.min(...live.map(i => res.ES[i])) : null); L.date('project', 'Fin', dt(p.AsapFin), res.finish);
    if (s) { L.num('project', 'DurPlan', nu(p.DurPlan), s.durPlanH); L.num('project', 'DurPlanD', nu(p.DurPlanD), s.durPlanD); L.num('project', 'NumDays', nu(p.NumDays), s.numDays); }
  }
  return { n: net.tasks.length, notes: [], fam };
}

// Spider's reason text -> { kind: 'resource'|'logic'|'limit'|'alap', code, days, type }
function reasonOf(s) {
  if (!s) return null;
  let m;
  if ((m = /^Resource ".*" \(Code: (.+?)\); ([\d.]+) days?$/.exec(s))) return { kind: 'resource', code: m[1], days: +m[2] };
  if ((m = /^((?:Material|Cost component) ".*" \(Code: .+?\)|Object "Total cost"); ([\d.]+) days?$/.exec(s))) return { kind: 'limit', label: m[1], days: +m[2] };
  if ((m = /^Activity ".*" \(Code: (.+?)\); Type: (.+?);/.exec(s))) return { kind: 'logic', code: m[1], type: { 'Finish-Start': 'FS', 'Start-Start': 'SS', 'Finish-Finish': 'FF', 'Start-Finish': 'SF' }[m[2]] || m[2] };
  if (/^ALAP/.test(s)) return { kind: 'alap' };
  return { kind: 'other', text: s };
}

// The material and cost limits of Spider v26 (PROJSETSCHED MAT / TOTALCOST / COST = Y) from the sprj. A negative amount supplies (a milestone adds its amount at its early start),
// a positive one is drawn whole at the start. Material Fix consumers lead the supply by 2 s (ASSUMED, MAT02); Academy runs ignore the flags (their MAT / COST keys are inert).
// Cost of an activity = Fix + Hour x working hours + the Hour rate of each assigned resource x units x hours.
function limitsOf(spj, o, edition) {
  const on = (k) => o.kv[k] === 'Y';
  if (edition !== 'v26' || !(on('MAT') || on('TOTALCOST') || on('COST'))) return null;
  const net = networkFromSpider(spj, { unit: 1000 }), es = new Map(solveTimeCpm(net).ES.map((v, i) => [net.tasks[i].code, v])), hrs = new Map(net.tasks.map(t => [t.code, t.dur / 3600]));
  const num = (v) => (v === undefined || v === '' ? null : +v), nameOf = (list, c) => (list || []).find(x => x.Code === c)?.Name || c;
  const build = (id, label, amounts) => {
    const lim = { id, label, use: {}, supplies: [], lead: {} };
    for (const [code, v, fixed] of amounts) { if (v > 0) { lim.use[code] = v; if (fixed) lim.lead[code] = 2000; } else if (v < 0) lim.supplies.push({ code, time: es.get(code), amount: -v }); }
    return lim.supplies.length || Object.keys(lim.use).length ? lim : null;
  };
  const out = [];
  if (on('MAT')) {
    const by = new Map();
    for (const r of spj.activitiesMaterials || []) { if (!by.has(r.MatCode)) by.set(r.MatCode, []); by.get(r.MatCode).push(r); }
    for (const [m, rows] of by) {
      out.push(build(m, `Material "${nameOf(spj.materials, m)}" (Code: ${m})`, rows.map(r => [r.OperCode, num(r.Fix) ?? (num(r.Hour) != null ? num(r.Hour) * (hrs.get(r.OperCode) || 0) : num(r.Plan) || 0), num(r.Fix) != null])));
    }
  }
  if (on('TOTALCOST') || on('COST')) {
    const comps = new Map(), add = (c, code, v) => { if (!comps.has(c)) comps.set(c, new Map()); comps.get(c).set(code, (comps.get(c).get(code) || 0) + v); };
    for (const r of spj.activitiesCosts || []) add(r.CostCode, r.OperCode, (num(r.Fix) ?? 0) + (num(r.Hour) ?? 0) * (hrs.get(r.OperCode) || 0));
    for (const rc of spj.resourcesCosts || []) for (const a of spj.assigns || []) if (a.ResCode === rc.ResCode) add(rc.CostCode, a.OperCode, (num(rc.Hour) ?? 0) * (hrs.get(a.OperCode) || 0) * (num(a.Number) || 1));
    if (on('TOTALCOST')) { const tot = new Map(); for (const m of comps.values()) for (const [k, v] of m) tot.set(k, (tot.get(k) || 0) + v); out.push(build('TOTAL', 'Object "Total cost"', tot)); }
    if (on('COST')) for (const [c, m] of comps) out.push(build(c, `Cost component "${nameOf(spj.costs, c)}" (Code: ${c})`, m));
  }
  const lims = out.filter(Boolean);
  return lims.length ? lims : null;
}

function compareRsc(L, spj, exp, ctx) {
  const o = ctx.opt, notes = [];
  const src = o.priorOper ? spj : { ...spj, activities: spj.activities.map(a => ({ ...a, Prior: '' })) };
  const limits = limitsOf(src, o, ctx.edition);
  if (limits) notes.push('limits from the file: ' + limits.map(l => l.label).join(', '));
  const run = runSpiderLevel({ spiderSource: src }, { field: o.field, direction: o.direction, variant: 'advance', unit: 1000, ...(limits ? { limits } : {}) });
  if (!run.ok) throw new Error('RSC failed: ' + run.error);
  const byCode = new Map(exp.map(r => [r.Code, r]));
  const gui = ctx.gui;
  const hasDrag = DRAG && carried(exp, 'f_DRAGH', gui);
  let dragMap = null;
  if (hasDrag) { if (run.net.tasks.length <= MAX_DRAG_TASKS) dragMap = runSpiderRscDrag(run); else notes.push(`RSC drag not compared: ${run.net.tasks.length} activities > ${MAX_DRAG_TASKS}`); }
  run.net.tasks.forEach((t, i) => {
    const e = byCode.get(t.code); if (!e) { L.same(t.code, 'present in export', 'yes', 'no'); return; }
    const r = run.rows.get(t.code);
    if (!r) { L.same(t.code, 'levelled', 'yes', 'no'); return; }
    L.date(t.code, 'Start', dt(e.Start), r.S); L.date(t.code, 'Fin', dt(e.Fin), r.F);
    L.date(t.code, 'EarlyStart', dt(e.EarlyStart), r.cpmES); L.date(t.code, 'EarlyFin', dt(e.EarlyFin), r.cpmEF);
    L.date(t.code, 'AlapStart', dt(e.AlapStart), run.res.LS[i]); L.date(t.code, 'AlapFin', dt(e.AlapFin), run.res.LF[i]);
    if (t.type !== 'hammock') {
      L.num(t.code, 'Reserv', nu(e.Reserv) ?? 0, Math.max(0, r.rcTfH ?? 0));
      L.same(t.code, 'f_Critical', e.f_Critical === '1' ? '1' : '', r.rcCritical ? '1' : '');
    }
    const want = reasonOf(e.f_DelayReason), d = r.delay;
    if (want && want.kind !== 'alap') {
      if (want.kind === 'resource') {
        L.same(t.code, 'f_DelayReason.kind', 'resource', d ? d.kind : 'none');
        if (d && d.kind === 'resource') { L.same(t.code, 'f_DelayReason.resource', want.code, d.resource); L.num(t.code, 'f_DelayReason.days', want.days, d.delayMs / 86400000); }
      } else if (want.kind === 'logic') {
        L.same(t.code, 'f_DelayReason.kind', 'logic', d ? d.kind : 'none');
        if (d && d.kind === 'logic') { L.same(t.code, 'f_DelayReason.driver', want.code + ' ' + want.type, d.driver ? d.driver.pred + ' ' + d.driver.type : 'none'); }
      } else if (want.kind === 'limit') { // Material / Object / Cost component: a limit of the project, not a resource
        L.same(t.code, 'f_DelayReason.kind', 'limit', d ? d.kind : 'none');
        if (d && d.kind === 'limit') { L.same(t.code, 'f_DelayReason.limit', want.label, d.limit.label); L.num(t.code, 'f_DelayReason.days', want.days, d.delayMs / 86400000); }
      } else L.same(t.code, 'f_DelayReason.kind', want.text, d ? d.kind : 'none');
    } else if (!want && d && (d.kind === 'resource' || d.kind === 'limit')) L.same(t.code, 'f_DelayReason.kind', 'none', d.kind + ' ' + d.resource);
    if (dragMap) { const g = dragMap.get(t.code); L.num(t.code, 'f_DRAGH', nu(e.f_DRAGH) ?? 0, g ? g.h : 0); L.num(t.code, 'f_DRAGD', nu(e.f_DRAGD) ?? 0, g ? g.d : 0); }
  });
  const p = projectRow(ctx.dir);
  // (c) Spider GUI-only: the project row (obs_cont level 1) of a levelled run does not carry the levelled finish (RSC01: row 23/01, last activity levelled to 26/01;
  // RSC06: row 26/01, last activity 27/01). Start is scored, Fin / DurPlan / NumDays are noted so the evidence stays visible with --verbose.
  if (p) {
    // (b) Spider writes the project row to the minute (MAT02: activity A starts 16:59:58, the row says 16:59:00); the activities are compared to the second
    L.date('project', 'Start', dt(p.AsapStart), Math.floor(run.start / 60000) * 60000);
    if (dt(p.AsapFin) !== run.finish) notes.push(`project row Fin not scored (c): export ${show(dt(p.AsapFin))}, levelled finish ${show(run.finish)}`);
  }
  // resource dependencies Spider generated (links with f_ResourLink = Yes): the same pairs
  const links = table(ctx.dir, 'link');
  if (links && links.length && 'f_ResourLink' in links[0] && gui) {
    const want = new Set(links.filter(l => l.f_ResourLink === 'Yes').map(l => l.PredCode + '>' + l.SuccCode)), got = new Set(run.links.map(l => l.pred + '>' + l.succ));
    for (const k of want) L.same(k, 'resource dependency', 'yes', got.has(k) ? 'yes' : 'no');
    for (const k of got) if (!want.has(k)) L.same(k, 'resource dependency', 'no', 'yes');
  }
  // resource totals: first use, last use, work (units x working hours)
  const res = table(ctx.dir, 'res');
  if (res) for (const e of res) {
    const mine = [...run.rows.values()].filter(r => (run.res.assigned[r.i] || []).some(a => a.res === e.Code) && r.F > r.S);
    if (!mine.length) continue;
    L.date('resource ' + e.Code, 'Start', dt(e.Start), Math.min(...mine.map(r => r.S))); L.date('resource ' + e.Code, 'Fin', dt(e.Fin), Math.max(...mine.map(r => r.F)));
    const work = mine.reduce((s, r) => { const c = run.net.cals[run.net.tasks[r.i].cal], a = run.res.assigned[r.i].filter(x => x.res === e.Code).reduce((q, x) => q + x.units, 0); return s + a * (c.idx(r.F) - c.idx(r.S)) / 3600; }, 0);
    L.num('resource ' + e.Code, 'WorkLoadSum', nu(e.WorkLoadSum), work);
  }
  return { n: run.net.tasks.length, notes };
}

// ---------------------------------------------------------------------------------------------------------------- one probe
function inputOf(row, ctx) {
  if (INPUT === 'export') {
    const f = ctx.dir.replace(/raw\/$/, '') + 'spider_json_native/';
    const nat = existsSync(f) && row.export_paths.split(';').find(p => /spider_json_native\/.+\.json$/.test(p));
    if (nat) return JSON.parse(readFileSync(PACK + nat, 'utf8'));
    const d = row.export_paths.split(';').find(p => /spider_json\/.+\.json$/.test(p));
    if (!d) throw new Error('no spider_json in the export');
    const j = JSON.parse(readFileSync(PACK + d, 'utf8'));
    return { ...j, weeks: j.calendarWeeks, days: j.calendarPeriods, project: { ...j.project, CurTime: Math.floor(dt(j.project.CurTimeText__ddmm) / 1000) } };
  }
  const bytes = new Uint8Array(readFileSync(PACK + row.sprj_path));
  const j = sprjToSpiderJSON(bytes, { name: row.sprj_path });
  if (j._decoder.status === 'ERROR') throw new Error('sprj decode: ' + j._decoder.errors[0]);
  return j;
}

function skipReason(row) {
  if (row.export_set.startsWith('v26_material')) return 'duplicate of the original row: the raw export is identical, only the time-phased cost / material report is added (no engine counterpart)';
  if (!row.export_paths) return 'no export recorded (' + (row.recorded === 'no' ? 'the run could not be made' : 'no files') + ')';
  if (/^(as_imported|as_stored)$/.test(row.run)) return 'no calculation was run for this export (the stored dates of the file)';
  if (/^(rsc_optim|rsc_optimplus|v26_rsc_optim|v26_rsc_optimplus)/.test(row.run) || /OPTIM/.test(row.projsetsched)) return '(c) Spider Optimization / Optimization Plus is a heuristic search the export cannot express; the pack rates it closeness only';
  if (/PREVVER/.test(row.projsetsched)) return '(c) previous-version levelling needs the earlier version the export does not carry';
  return null;
}
const groupOf = (r) => (r.export_set === 'bridge' ? 'BRIDGE' : r.export_set === 'cpm_v2_check' ? 'CPMV2' : (r.probe_id.match(/^[A-Za-z]+/) || [''])[0].toUpperCase());

function probe(row) {
  const out = { id: `${row.probe_id}/${row.run}${row.export_set.startsWith('v26_material') ? ' [material]' : ''}`, probe: row.probe_id, run: row.run, edition: row.edition, group: groupOf(row), status: 'skipped' };
  const why = skipReason(row);
  if (why) return { ...out, reason: why };
  const rawPath = row.export_paths.split(';').find(p => /\/raw\//.test(p));
  const ctx = { dir: PACK + rawPath.replace(/raw\/[^/]*$/, 'raw/'), gui: /^ON/.test(row.gui_only_options), edition: row.edition };
  const exp = table(ctx.dir, 'oper');
  if (!exp) return { ...out, reason: 'no raw oper table in the export' };
  const isRsc = /rsc/.test(row.run_mode);
  const o = optionsOf(row); ctx.opt = o;
  const L = ledger();
  let info;
  try { info = (isRsc ? compareRsc : compareCpm)(L, inputOf(row, ctx), exp, ctx); }
  catch (e) { return { ...out, status: 'mismatch', mode: isRsc ? 'rsc' : 'cpm', options: o.kv, unmodelled: o.unmodelled, assumed: o.assumed, nDiff: 1, diffs: [{ code: '-', field: 'engine', expected: 'a result', got: String(e && e.message || e).slice(0, 160) }], compared: {} }; }
  const total = Object.values(L.f).reduce((s, c) => s + c[1], 0);
  return {
    ...out, mode: isRsc ? 'rsc' : 'cpm', activities: info.n, options: o.kv, unmodelled: o.unmodelled, assumed: o.assumed, notes: info.notes,
    status: !total ? 'skipped' : L.diffs.length ? 'mismatch' : 'exact', ...(!total ? { reason: 'nothing comparable in the export' } : {}),
    compared: L.f, nDiff: L.diffs.length, diffs: L.diffs.slice(0, VERBOSE ? 200 : 5),
  };
}

// ---------------------------------------------------------------------------------------------------------------- main
if (!existsSync(PACK + 'MANIFEST.csv')) { console.log(`SKIP  no probe pack at ${PACK} (set PROBE_PACK)`); process.exit(0); }
const wanted = (opt('--group') || '').split(',').map(s => s.trim()).filter(Boolean);
const pick = (r) => !wanted.length || wanted.some(w => (/^v26$/i.test(w) ? r.edition === 'v26' && r.export_set === 'original' : groupOf(r) === w.toUpperCase() || r.probe_id.toLowerCase().startsWith(w.toLowerCase())));
const rows = csv(readFileSync(PACK + 'MANIFEST.csv', 'utf8')).filter(pick);
if (!rows.length) { console.log(`no probe matches --group ${wanted.join(',')}`); process.exit(1); }

const results = [];
for (const row of rows) {
  const t0 = Date.now(), r = probe(row); r.ms = Date.now() - t0; results.push(r);
  const mark = { exact: 'EXACT   ', mismatch: 'MISMATCH', skipped: 'SKIP    ' }[r.status];
  console.log(`${mark} ${r.id}${r.status === 'mismatch' ? `  (${r.nDiff} diffs)` : r.status === 'skipped' ? `  - ${r.reason}` : ''}${r.unmodelled && r.unmodelled.length ? `  [unmodelled: ${r.unmodelled.map(u => u.split(' (')[0]).join(', ')}]` : ''}`);
  if (r.status === 'mismatch' || VERBOSE) for (const d of r.diffs || []) console.log(`           ${d.code} ${d.field}: expected ${d.expected}, got ${d.got}`);
  if (VERBOSE && r.notes) for (const n of r.notes) console.log(`           note: ${n}`);
}

const groups = [...new Set(results.map(r => r.group))];
const baseline = groups.map(g => { const rs = results.filter(r => r.group === g); return { group: g, total: rs.length, exact: rs.filter(r => r.status === 'exact').length, mismatch: rs.filter(r => r.status === 'mismatch').length, skipped: rs.filter(r => r.status === 'skipped').length }; });
const sum = (k) => baseline.reduce((s, b) => s + b[k], 0);
console.log('\ngroup      total  exact  mismatch  skipped');
for (const b of baseline) console.log(`${b.group.padEnd(10)} ${String(b.total).padStart(5)}  ${String(b.exact).padStart(5)}  ${String(b.mismatch).padStart(8)}  ${String(b.skipped).padStart(7)}`);
console.log(`${'ALL'.padEnd(10)} ${String(results.length).padStart(5)}  ${String(sum('exact')).padStart(5)}  ${String(sum('mismatch')).padStart(8)}  ${String(sum('skipped')).padStart(7)}`);

if (opt('--json')) writeFileSync(opt('--json'), JSON.stringify({ pack: PACK, input: INPUT, baseline, probes: results }, null, 1));
let regress = 0;
if (opt('--baseline')) {
  const old = JSON.parse(readFileSync(opt('--baseline'), 'utf8')), was = new Set(old.probes.filter(p => p.status === 'exact').map(p => p.id));
  for (const r of results) if (was.has(r.id) && r.status !== 'exact') { regress++; console.log(`REGRESSED ${r.id}`); }
  console.log(regress ? `${regress} probe(s) that were exact are not any more` : 'no regression against the baseline');
}
process.exit(regress ? 1 : 0);
