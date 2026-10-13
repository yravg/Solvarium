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
import { stepsWork } from '../src/analysis/parity/spiderRsc.js';
import { spiderLoad } from '../src/io/spider.js';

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
const SCRIPT_FIELD = { Start: 'start', AlapStart: 'alapStart', AsapStart: 'asapStart', AlapFin: 'alapFinish', AsapFin: 'asapFinish', DurPlan: 'durPlan' };
// Optimization / Optimization Plus: Spider's search is not published, but the runs repeat byte for byte (original vs v26_material re-run, 9 projects) and the engine's own
// deterministic stand-in (variant 'optimise' = the shortest of the dispatch variants) gives the same result on 15 of 17 probes. ASSUMED: that is a coincidence of the small probe projects, not Spider's search.
const isOptim = (row) => /OPTIM/.test(row.projsetsched) || /^(rsc_optim|rsc_optimplus|v26_rsc_optim|v26_rsc_optimplus)/.test(row.run);
function optionsOf(row) {
  const kv = {};
  for (const p of row.projsetsched.replace(/^\s*PROJSETSCHED\s*\(/i, '').replace(/\)\s*;?\s*$/, '').split(',')) { const i = p.indexOf(':'); if (i > 0) kv[p.slice(0, i).trim()] = p.slice(i + 1).trim(); }
  const run = row.run, unmodelled = [], assumed = [];
  let type = kv.TYPE;
  if (!type) { type = /std/.test(run) ? 'STANDARD' : 'ADVANCED'; assumed.push(`TYPE ${type}: the row has no PROJSETSCHED line, taken from the run name`); }
  // a run named *_noprior ran with PRIOROPER N (the Prior of an activity is not a criterion): the engine's switch is to read every Prior as 0
  const priorOper = kv.PRIOROPER ? kv.PRIOROPER === 'Y' : !/noprior/.test(run);
  // only a bridge rsc_stored run has no PROJSETSCHED line (it runs the settings stored in the project): TYPE, PRIOROPER and the field are ASSUMED there (AlapStart as the other bridge scripts state it; Start gives 0/36 on Bridge_noreslinks rsc_adv_noprior)
  const stored = !kv.PRIOR && /as stored in project/.test(row.gui_only_options || '');
  if (stored) assumed.push('MINPARALL off (plain priority list): ASSUMED for the stored settings, 1km_road.002 rsc_stored matches 17 of 17 starts with the list and 3 of 17 with the earliest-start rule that its rsc_adv_alapstart run (MINPARALL Y) needs; the Bridge stored runs match either way');
  if (stored) assumed.push('PRIOR AlapStart, PRIOROPER Y: the run keeps the settings stored in the project (no PROJSETSCHED line), taken as the other bridge scripts state them');
  const field = kv.PRIOR ? SCRIPT_FIELD[kv.PRIOR] : stored ? 'alapStart' : 'start';
  if (kv.PRIOR && !field) unmodelled.push(`PRIOR: ${kv.PRIOR} (the engine's priority fields are Start, AlapStart, AsapStart, AlapFin, AsapFin, DurPlan)`);
  for (const [k, v, why, applies = true] of [['PRIORPHASE', 'Y', 'phase priority needs the phase values of the project'], ['SPLITDIS', 'Y', 'splitting disabled'], ['WORKMIN', 'Y', 'work minimisation'],
    ['IGNFACTLINK', 'Y', 'ignore links of actual dates'], ['WITHOUTFLOAT', 'Y', 'the rsc comparison scores no extended float family, so the blanks are not checked here (the CPM engine blanks them: cpm probes)', /rsc/.test(row.run_mode)], ['PRIORPOOL', 'Y', 'skill pool priority'], ['MINPARALL', 'N', 'parallel minimisation off: only a variable workload (Variable = Yes) differs, which needs the variable-workload solver']]) if (applies && kv[k] === v) unmodelled.push(`${k}: ${v} (${why})`);
  // MINPARALL Y is the batch default of every run; the engine's minimizeParallel is an assumed sequence rule for variable workloads (RCS-013), not what Spider does on fixed loads
  if (kv.MINPARALL === 'Y') assumed.push('MINPARALL Y not passed to the engine (it is the default of every run; minimizeParallel is an assumed rule for variable workloads)');
  if (isOptim(row)) assumed.push("OPTIM / OPTIMPLUS: run as the engine's 'optimise' variant (the shortest of the dispatch variants, a stand-in of ours, not Spider's search)");
  if (/^reconstructed/.test(row.settings_source || '')) assumed.push('options reconstructed from the pipeline (not the executed script): the PROJSETSCHED line may differ from what the GUI run used');
  return { kv, type, field: field || 'start', direction: kv.ORDERASC === 'N' ? 'desc' : 'asc', priorOper, optim: isOptim(row), stored, unmodelled, assumed };
}

// ---------------------------------------------------------------------------------------------------------------- the two engines
const carried = (rows, col, gui) => rows.length > 0 && col in rows[0] && (gui || rows.some(r => r[col] !== ''));

// The project line (Level 1) of wbs_cont = the WHOLE project. obs_cont is the organisation structure: it holds only the activities that have a responsible / resource
// (probes MODE10 cpm_detail, RSC33 cpm_bwd: the activity without a resource is missing from its dates), so it is the fallback only for files without wbs_cont.
function projectRow(dir) {
  for (const f of ['wbs_cont', 'obs_cont']) { const t = table(dir, f), r = t && (t.find(x => x.Level === '1') || t[0]); if (r && r.AsapFin) return r; }
  return null;
}

function compareCpm(L, spj, exp, ctx) {
  const net = networkFromSpider(spj, { unit: 1000, cpmPools: true });
  // DIRFORW N = backward scheduling from the project DirTime (SCH-002; DirTime is unix seconds like CurTime, the engine works in ms)
  if (ctx.opt.kv.DIRFORW === 'N') { net.options.direction = 'backward'; if (spj.project && spj.project.DirTime != null) net.options.targetFinish = Number(spj.project.DirTime) * 1000; }
  // WITHOUTFLOAT Y: the engine blanks the extended float families (spiderExportFields) and the harness scores those blanks against the export
  if (ctx.opt.kv.WITHOUTFLOAT === 'Y') net.options.withoutFloat = true;
  // Spider v26.10 does not flag a critical hammock f_Critical (CPM22 v26_cpm); Academy 23.08 does (CPM22 cpm, CPM50)
  if (ctx.edition === 'v26') net.options.hammockCritical = false;
  const res = solveTimeCpm(net);
  if (!res.ok) throw new Error('CPM failed: ' + res.error);
  const byCode = new Map(exp.map(r => [r.Code, r]));
  const gui = ctx.gui;
  // WITHOUTFLOAT Y (probe MODE09): Spider calculates only the total / finish float, NumDays, critical and DRAG; every other float family and f_CritType are blank, not zero
  const nf = ctx.opt.kv.WITHOUTFLOAT === 'Y', BLANK = ['f_FreeReservH', 'f_FreeReservD', 'ReservSuperH', 'ReservSuperD', 'f_ReservSuperNegH', 'f_ReservSuperNegD', 'f_FlexFinH', 'f_FlexFinD', 'f_FlexStartH', 'f_FlexStartD', 'f_ReservNegFinH', 'f_ReservNegFinD', 'f_ReservNegStartH', 'f_ReservNegStartD', 'f_CritType'];
  const fam = { free: !nf, super: !nf && carried(exp, 'ReservSuperH', gui), neg: !nf && carried(exp, 'f_ReservNegStartH', gui), days: carried(exp, 'f_ReservNumDays', gui), type: !nf && carried(exp, 'f_CritType', gui), drag: carried(exp, 'f_DRAGH', gui) };
  const drag = fam.drag ? computeSpiderDrag(net) : null;
  net.tasks.forEach((t, i) => {
    const e = byCode.get(t.code); if (!e) { L.same(t.code, 'present in export', 'yes', 'no'); return; }
    const x = spiderExportFields(res.floats[i]);
    L.date(t.code, 'AsapStart', dt(e.AsapStart), res.ES[i]); L.date(t.code, 'AsapFin', dt(e.AsapFin), res.EF[i]);
    // res.alap: the dates Spider calls AlapStart / AlapFin, where the engine separates them from the estimated late dates that give negative float; else the late dates
    const al = res.alap || res;
    L.date(t.code, 'AlapStart', dt(e.AlapStart), al.LS[i]); L.date(t.code, 'AlapFin', dt(e.AlapFin), al.LF[i]);
    // a started activity: Spider's Start is the ACTUAL start (FactStart); AsapStart is where the remaining work starts (probe cpm_v2_check 1km_road drl / pnd)
    const ps = t.status === 'Active' && t.actStart != null ? t.actStart : res.placed ? res.placed.ES[i] : res.ES[i], pf = res.placed ? res.placed.EF[i] : res.EF[i];
    L.date(t.code, 'Start', dt(e.Start), ps); L.date(t.code, 'Fin', dt(e.Fin), pf);
    const hs = ['Reserv', 'ReservD', 'ReservFinH', 'ReservFinD', ...(fam.free ? ['f_FreeReservH', 'f_FreeReservD'] : []), ...(fam.super ? ['ReservSuperH', 'ReservSuperD', 'f_ReservSuperNegH', 'f_ReservSuperNegD', 'f_FlexFinH', 'f_FlexFinD', 'f_FlexStartH', 'f_FlexStartD'] : []),
      ...(fam.neg ? ['f_ReservNegFinH', 'f_ReservNegFinD', 'f_ReservNegStartH', 'f_ReservNegStartD'] : []), ...(fam.days ? ['f_ReservNumDays', 'f_ReservFinNumDays'] : []), 'NumDays'];
    for (const k of hs) L.num(t.code, k, nu(e[k]) ?? (k in e ? 0 : null), x[k]);
    if (nf) for (const k of BLANK) if (k in e) L.same(t.code, k + ' (blank)', e[k], x[k] == null ? '' : x[k]);
    L.same(t.code, 'f_Critical', e.f_Critical === '1' ? '1' : '', x.f_Critical);
    if (fam.type) L.same(t.code, 'f_CritType', e.f_CritType, x.f_CritType);
    if (drag && drag.ok) { L.num(t.code, 'f_DRAGH', nu(e.f_DRAGH) ?? 0, drag.hours[i] ?? 0); L.num(t.code, 'f_DRAGD', nu(e.f_DRAGD) ?? 0, drag.days[i] ?? 0); }
  });
  const p = projectRow(ctx.dir);
  if (p) {
    const base = { ES: res.ES, EF: res.EF, LS: res.LS, LF: res.LF }, s = spiderSummary(net, base);
    const live = net.tasks.map((_, i) => i).filter(i => net.tasks[i].type !== 'hammock' && res.ES[i] != null);
    // Spider writes the seconds of an activity row, but its summary rows (obs_cont / wbs_cont, level 1) are cut to the minute (probe cpm_v2_check: Fin 13:23:00 for 13:23:22)
    const mn = (v) => (v == null ? v : Math.floor(v / 60000) * 60000);
    L.date('project', 'Start', dt(p.AsapStart), live.length ? mn(Math.min(...live.map(i => res.ES[i]))) : null); L.date('project', 'Fin', dt(p.AsapFin), mn(res.finish));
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

// The material and cost limits of Spider v26 (PROJSETSCHED MAT / TOTALCOST / COST = Y) are derived from the file by the engine (analysis/parity/spiderLimits.js, option fileLimits);
// the harness only passes the flags of the run. Academy runs ignore the flags (their MAT / COST keys are inert).
const limitFlags = (o, edition) => (edition === 'v26' && (o.kv.MAT === 'Y' || o.kv.TOTALCOST === 'Y' || o.kv.COST === 'Y') ? { mat: o.kv.MAT === 'Y', totalCost: o.kv.TOTALCOST === 'Y', cost: o.kv.COST === 'Y' } : null);

// PRIOROPER Y: the Prior propagated to the predecessors outranks the priority field (priorityModel.first, Bridge). The other reading, the own Prior ahead of the field (priorityModel.relative, RSC02),
// gives the same result on RSC02 and breaks RSC30 (probe-pack run, integration-3), so the harness passes `first` only.
const PRIORITY_MODEL = { first: true };

// DIRFORW N: levelling from the project DirTime (unix seconds like CurTime, the engine works in ms), the late dates are the schedule (spiderRsc.js opts.backward)
const backwardOf = (o, spj) => (o.kv.DIRFORW === 'N' && spj.project && spj.project.DirTime != null ? { backward: true, targetFinish: Number(spj.project.DirTime) * 1000 } : {});

function compareRsc(L, spj, exp, ctx) {
  const o = ctx.opt, notes = [];
  // PROJCALCSCHEDRES recalculates from scratch: the resource dependencies stored by an earlier levelling are dropped (bridge README), they must not feed the priority field
  const fresh = { ...spj, links: (spj.links || []).filter(l => l.f_ResourLink !== 'Yes') };
  const src = o.priorOper ? fresh : { ...fresh, activities: fresh.activities.map(a => ({ ...a, Prior: '' })) };
  const fileLimits = limitFlags(o, ctx.edition);
  // parallel: the earliest start goes first (the Bridge probes; the older owner exports keep the list, see spiderRsc.js)
  // (d) ASSUMED: PRIOROPER Y = the Prior of an activity outranks the priority field (see PRIORITY_MODEL)
  const run = runSpiderLevel({ spiderSource: src }, { field: o.field, direction: o.direction, variant: o.optim ? 'optimise' : 'advance', unit: 1000, allowExported: true, parallel: !o.stored, ...backwardOf(o, spj), ...(fileLimits ? { fileLimits } : {}), ...(o.priorOper ? { priorityModel: PRIORITY_MODEL } : {}) });
  if (!run.ok) throw new Error('RSC failed: ' + run.error);
  if (run.options.limits) notes.push('limits from the file: ' + run.options.limits.map(l => l.label).join(', '));
  const byCode = new Map(exp.map(r => [r.Code, r]));
  const gui = ctx.gui;
  const hasDrag = DRAG && carried(exp, 'f_DRAGH', gui);
  let dragMap = null;
  if (hasDrag) { if (run.net.tasks.length <= MAX_DRAG_TASKS) dragMap = runSpiderRscDrag(run); else notes.push(`RSC drag not compared: ${run.net.tasks.length} activities > ${MAX_DRAG_TASKS}`); }
  run.net.tasks.forEach((t, i) => {
    const e = byCode.get(t.code); if (!e) { L.same(t.code, 'present in export', 'yes', 'no'); return; }
    const r = run.rows.get(t.code);
    if (!r) { L.same(t.code, 'levelled', 'yes', 'no'); return; }
    L.date(t.code, 'Start', dt(e.Start), t.status === 'Active' && t.actStart != null ? t.actStart : r.S); L.date(t.code, 'Fin', dt(e.Fin), r.F); // a started activity: Start is the actual start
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
  // the project row is the wbs_cont line (the whole project): Start and the levelled Fin are scored. (b) The rows of the material / cost limit runs (v26 MAT, TOTALCOST, COST) are written to the minute
  // (MAT02: activity A starts 16:59:58, the row says 16:59:00; COMBO01, COMBO02 resmat the same), so those runs are floored to the minute. Every wbs_cont line of the pack (227 of 227) has zero seconds, so every run is floored (1km_road.002 rsc: 17:02:25 is written 17:02:00).
  if (p) {
    const q = (v) => Math.floor(v / 60000) * 60000;
    L.date('project', 'Start', dt(p.AsapStart), q(run.start)); L.date('project', 'Fin', dt(p.AsapFin), q(run.finish));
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
    // Start / Fin span every activity assigned to the resource, a Load 0 assignment included (it books nothing: RSC41 R1 ends with the Load 0 activity X); an assignment with Load 100 that books nothing is not (Bridge 1.1.1, no Number); the work counts the demand only
    const direct = new Set((spj.assigns || []).filter(a => String(a.ResCode) === e.Code && spiderLoad(a) === 0).map(a => String(a.OperCode)));
    const mine = [...run.rows.values()].filter(r => (direct.has(run.net.tasks[r.i].code) || (run.res.assigned[r.i] || []).some(a => a.res === e.Code)) && r.F > r.S);
    if (!mine.length) continue;
    // a started activity (Productivity or Duration, FactStart only) also counts its done part: from the calendar start of FactStart, units x DurFact hours (1km_road.002 rsc_stored: drl 40 h, pnd 24 h)
    const factOf = (r) => { const t = run.net.tasks[r.i], x = t.status === 'Active' && t.actStart != null && (spj.activities || []).find(q => q.Code === t.code); return x ? { s: run.net.cals[t.cal].snapStart(t.actStart), h: nu(x.DurFact) ?? 0 } : null; };
    L.date('resource ' + e.Code, 'Start', dt(e.Start), Math.min(...mine.map(r => factOf(r)?.s ?? r.S))); L.date('resource ' + e.Code, 'Fin', dt(e.Fin), Math.max(...mine.map(r => r.F)));
    const work = mine.reduce((s, r) => { const c = run.net.cals[run.net.tasks[r.i].cal], a = (run.res.assigned[r.i] || []).filter(x => x.res === e.Code), span = (c.idx(r.F) - c.idx(r.S)) / 3600; return s + a.reduce((q, x) => q + (x.steps ? stepsWork(x.steps).hours : x.units * span) + x.units * (factOf(r)?.h ?? 0), 0); }, 0); // a topped-up variable load works its steps (RSC23)
    const prodCodes = new Set((spj.activities || []).filter(q => q.DPH === 'Productivity').map(q => String(q.Code)));
    // Spider keeps the work of a Productivity activity unrounded (Volume / Productivity) while its dates are whole seconds: each such activity may differ by under 1 s x units (rule from 1km_road.002: all 14 sums within that bound)
    const slack = mine.reduce((q, r) => q + (prodCodes.has(run.net.tasks[r.i].code) ? (run.res.assigned[r.i] || []).filter(x => x.res === e.Code).reduce((u, x) => u + x.units, 0) : 0), 0) / 3600, ex = nu(e.WorkLoadSum);
    L.num('resource ' + e.Code, 'WorkLoadSum', ex, ex != null && Math.abs(work - ex) <= slack ? ex : work);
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
  if (row.export_set.startsWith('v26_material')) return 'duplicate of the original row (verified byte-identical raw tables except proj.txt path/timestamps); the time-phased cost / material report is the only addition (no engine counterpart)';
  if (!row.export_paths) return 'no export recorded (' + (row.recorded === 'no' ? 'the run could not be made' : 'no files') + ')';
  if (/^(as_imported|as_stored)$/.test(row.run)) return 'no calculation was run for this export (the stored dates of the file)';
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
// a bridge row has no projsetsched in the manifest ("see scripts/"): the executed bridge/scripts/<variant>__<run>.spsc states it (rsc_stored has no such line: it runs the stored settings)
for (const r of rows) {
  const f = PACK + (/^bridge:/.test(r.probe_id) ? `bridge/scripts/${r.probe_id.replace(/^bridge:/, '')}__${r.run}.spsc` : `cpm_v2_check/scripts/${r.run}.spsc`); // cpm_v2_check rows: scripts/<run>.spsc
  if (!r.projsetsched && /^(bridge|cpm_v2_check):/.test(r.probe_id) && existsSync(f)) r.projsetsched = (/^\s*PROJSETSCHED\s*\(.*\)\s*;?\s*$/im.exec(readFileSync(f, 'utf8')) || [''])[0].trim();
}
if (!rows.length) { console.log(`no probe matches --group ${wanted.join(',')}`); process.exit(1); }

const results = [];
for (const row of rows) {
  const t0 = Date.now(), r = probe(row); r.ms = Date.now() - t0; results.push(r);
  const mark = { exact: 'EXACT   ', mismatch: 'MISMATCH', skipped: 'SKIP    ' }[r.status];
  console.log(`${mark} ${r.id}${r.status === 'mismatch' ? `  (${r.nDiff} diffs)` : r.status === 'skipped' ? `  - ${r.reason}` : ''}${r.unmodelled && r.unmodelled.length ? `  [unmodelled: ${r.unmodelled.map(u => u.split(' (')[0]).join(', ')}]${r.status === 'exact' ? ' exact by the default order, option not exercised' : ''}` : ''}`);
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
