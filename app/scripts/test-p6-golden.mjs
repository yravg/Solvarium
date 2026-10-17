// P6 golden gate (ACC-P6): the P6 calculation profile (analysis CPM, analysis/parity) against the values P6 itself stored in every real XER.
//   Golden = TASK early / late start and finish, total and free float, driving_path_flag of each project, as P6 wrote them on export.
//   Scope: every .xer under AIRL_P6_DIR (sub folders included) and the folders listed under "p6-golden-dirs" in scripts/fixtures.local.json
//   (gitignored); identical files counted once, PSPLIB / PlanLab dataset XER skipped; every PROJECT row of a file scored on its own (its own options and data date).
//   Prints cells compared / equal / % per field, per parity state (passed / failed / rejected), per scheduling-option combination and per
//   activity feature. Never prints file or project names (file indexes only). SKIPS (exit 0) without the folders.
//   Gate: on the files whose preconditions hold (state passed or failed), every field must stay at or above the floor in "p6-golden-floor"
//   (fixtures.local.json, per field %, recorded on this machine); without a floor it reports only.
// Usage: node scripts/test-p6-golden.mjs [-v] [--max N]
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseXER, decodeXERBytes } from '../src/io/xer.js';
import { networkFromXer } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { checkPreconditions } from '../src/analysis/parity/parity.js';
import { P6_DIR } from './fixtures.mjs';
import { categorize } from '../src/projects/libraryCats.js';

const argv = process.argv.slice(2), verbose = argv.includes('-v');
const max = argv.includes('--max') ? +argv[argv.indexOf('--max') + 1] : Infinity;
const LOCAL = new URL('./fixtures.local.json', import.meta.url);
const cfg = existsSync(LOCAL) ? JSON.parse(readFileSync(LOCAL, 'utf8')) : {};
const roots = [P6_DIR, ...(cfg['p6-golden-dirs'] || [])].filter(d => existsSync(d));
if (!roots.length) { console.log('SKIP: no AIRL_P6_DIR and no p6-golden-dirs'); process.exit(0); }

const walk = (d, out = []) => { for (const f of readdirSync(d)) { const p = d.replace(/\/?$/, '/') + f; let s; try { s = statSync(p); } catch { continue; } if (s.isDirectory()) walk(p, out); else if (/\.xer$/i.test(f)) out.push(p); } return out; };
const seen = new Set(), files = [];
// PSPLIB / PlanLab dataset XER (generated dates, never scheduled by P6) are not golden: the Projects shelf's own category rule leaves them out
for (const r of roots) for (const p of walk(r)) { if (categorize(p.slice(r.length)) !== 'p6') continue; const h = createHash('sha1').update(readFileSync(p)).digest('hex'); if (!seen.has(h)) { seen.add(h); files.push(p); } }

const FIELDS = ['ES', 'EF', 'LS', 'LF', 'TF', 'FF', 'DRV'];
const tallies = {}; // group -> field -> [compared, equal]
const add = (g, f, eq) => { const t = (tallies[g] ||= {}); const c = (t[f] ||= [0, 0]); c[0]++; if (eq) c[1]++; };
const states = {}; let projects = 0, acts = 0, errors = 0;
const sameT = (cal, a, b) => a === b || cal.idx(a) === cal.idx(b);
const r2 = (x) => Math.round(x * 100) / 100;

/** The live activities on P6's longest path: every task that finishes last, traced back through the driving links (res.drv), levels of effort included. */
function longest(net, res) {
  const live = (t) => t.status !== 'Complete' && t.type !== 'loe' && t.type !== 'wbs';
  let last = -Infinity; net.tasks.forEach((t, i) => { if (live(t) && res.EF[i] > last) last = res.EF[i]; });
  const on = new Uint8Array(net.tasks.length), stack = [];
  net.tasks.forEach((t, i) => { if (live(t) && res.EF[i] === last) stack.push(i); });
  while (stack.length) { const i = stack.pop(); if (on[i]) continue; on[i] = 1; for (const p of res.drv[i] || []) if (net.tasks[p].status !== 'Complete' && net.tasks[p].type !== 'wbs') stack.push(p); }
  return on;
}

files.slice(0, max).forEach((path, fi) => {
  let px; try { px = parseXER(decodeXERBytes(readFileSync(path))); } catch { errors++; return; }
  const T = (n) => (px.tables[n] && px.tables[n].rows) || [];
  const flags = new Map(T('TASK').map(t => [t.task_id, t.driving_path_flag]));
  const withTasks = new Set(T('TASK').map(t => t.proj_id));
  for (const p of T('PROJECT').filter(p => withTasks.has(p.proj_id))) {
    let net, res, pre;
    try { net = networkFromXer(px, { projId: p.proj_id }); res = solveTimeCpm(net); } catch { errors++; continue; }
    if (!res.ok) { states.loop = (states.loop || 0) + 1; continue; }
    pre = checkPreconditions(net, res);
    const scoredNs = net.tasks.filter(t => t.status === 'NotStart' && t.type !== 'loe' && t.type !== 'wbs' && t.p6);
    if (!scoredNs.length && !net.tasks.some(t => t.status === 'Active')) { states.empty = (states.empty || 0) + 1; continue; }
    const state = pre.ok ? 'ok' : 'rejected:' + (pre.items.find(x => !x.ok) || {}).key;
    states[state] = (states[state] || 0) + 1; projects++;
    const o = net.options;
    const combo = [o.progress, (o.floatType || 'FT_FF').replace('FT_', 'TF='), (o.lagCal || 'rcal_Predecessor').replace('rcal_', 'lag='), o.criticalType === 'CT_DrivPath' ? 'crit=LP' : 'crit=TF'].join(' · ');
    const drv = longest(net, res);
    const hasDrv = net.tasks.some(t => flags.get(t.id) === 'Y');
    const hr = net.unit / 3600000;
    let fileBad = 0;
    net.tasks.forEach((t, i) => {
      if (t.type === 'loe' || t.type === 'wbs' || !t.p6 || t.status === 'Complete') return;
      const act = t.status === 'Active', cal = net.cals[t.cal];
      acts++;
      const feats = ['all', act ? 'in progress' : 'not started'];
      if (t.cstr.length) feats.push('constraint ' + t.cstr.map(k => k.type.replace('CS_', '')).join('+'));
      if (net.links.some(l => l.to === i && l.lag)) feats.push('lag in');
      if (net.calMeta[t.cal] && net.calMeta[t.cal].exceptions) feats.push('calendar with exceptions');
      if (t.type === 'start' || t.type === 'finish') feats.push('milestone');
      const groups = [pre.ok ? 'OK' : 'REJECTED', ...(pre.ok ? feats.map(f => 'feat: ' + f).concat('combo: ' + combo) : [])];
      const cells = {};
      for (const f of act ? ['EF', 'LF'] : ['ES', 'EF', 'LS', 'LF']) if (t.p6[f] != null && res[f][i] != null) cells[f] = sameT(cal, res[f][i], t.p6[f]);
      if (t.p6.TFh != null && res.TF[i] != null) cells.TF = r2(res.TF[i] * hr) === r2(t.p6.TFh);
      if (t.p6.FFh != null && res.FF && res.FF[i] != null) cells.FF = r2(res.FF[i] * hr) === r2(t.p6.FFh);
      if (hasDrv && flags.has(t.id)) cells.DRV = (flags.get(t.id) === 'Y') === !!drv[i];
      for (const [f, eq] of Object.entries(cells)) { for (const g of groups) add(g, f, eq); if (!eq && pre.ok && f !== 'FF' && f !== 'DRV') fileBad++; }
      if (verbose && pre.ok) for (const [f, eq] of Object.entries(cells)) if (!eq) console.log('  #' + fi + ' ' + t.code + ' ' + f + ' ' + (act ? 'active' : 'ns') + ' p6=' + (f === 'TF' ? t.p6.TFh : f === 'FF' ? t.p6.FFh : f === 'DRV' ? flags.get(t.id) : new Date(t.p6[f]).toISOString().slice(0, 16)) + ' ours=' + (f === 'TF' ? r2(res.TF[i] * hr) : f === 'FF' ? r2(res.FF[i] * hr) : f === 'DRV' ? drv[i] : new Date(res[f][i]).toISOString().slice(0, 16)) + ' [' + feats.slice(2).join(', ') + ']');
    });
    if (verbose && fileBad) console.log('#' + fi + ' project ' + p.proj_id + ': ' + fileBad + ' date/float mismatches (' + combo + ')');
  }
});

const pct = (c) => c[0] ? (100 * c[1] / c[0]).toFixed(2) + '%' : '—';
console.log('P6 golden: ' + Math.min(files.length, max) + ' distinct files, ' + projects + ' projects scored, ' + acts + ' live activities, ' + errors + ' unreadable');
console.log('  project states: ' + Object.entries(states).map(([k, v]) => k + ' ' + v).join(' · '));
const line = (g) => console.log('  ' + g.padEnd(60) + FIELDS.map(f => { const c = tallies[g][f]; return f + ' ' + (c ? c[1] + '/' + c[0] + ' ' + pct(c) : '—'); }).join(' | '));
for (const g of Object.keys(tallies).sort((a, b) => (a[0] === a[0].toUpperCase() ? 0 : 1) - (b[0] === b[0].toUpperCase() ? 0 : 1) || a.localeCompare(b))) line(g);

// floor: the preconditions-held score may only rise
const floor = cfg['p6-golden-floor'];
let fails = 0;
if (floor && tallies.OK) for (const [f, min] of Object.entries(floor)) {
  const c = tallies.OK[f]; const v = c && c[0] ? 100 * c[1] / c[0] : 100;
  if (v + 1e-9 < min) { console.log('  ✗ ' + f + ' ' + v.toFixed(2) + '% below the floor ' + min + '%'); fails++; } else console.log('  ✓ ' + f + ' ' + v.toFixed(2) + '% >= ' + min + '%');
}
console.log(fails ? '✗ P6 golden below floor' : '✓ P6 golden done');
process.exit(fails ? 1 : 0);
