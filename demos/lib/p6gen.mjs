// T-DEMO-02 Run B (DEMO-R-002): our own P6 demo files, one deterministic XER per P6 slot (docs/plans/demo-recreation.prd.md s. 6).
// Clean room: reads only demos/spec/ (counts, field names, enum codes, hashes) and the app's own writer; every name is invented
// (demos/lib/p6themes.mjs). Same slot + seed -> same bytes: one seeded hash RNG, no clock, no Math.random.
//
//   loadSpecs()                      -> { p6: { slot: spec }, all: [spec] }        reads demos/spec/
//   specContext(specs)               -> { union, forbidStrings, forbidWbs, forbidNet } the column union and the T4 hashes to avoid
//   generateP6(spec, ctx, { seed })  -> { text, px, model, scrubbed }             text = the XER (app writeXER layout)
//   checkCoverage(spec, px)          -> [gap]   T3: tables, rows >= spec, fields carrying a value, enum codes used
//
// Scheduling model the files are built on (the T2 claim): every activity of a project uses the project's calendar; durations and
// lags are whole working days stored as hours (days x day_hr_cnt); resource calendars share the 5x8 week and the holidays, and
// resource-dependent activities appear only on 5x8 projects, so P6's resource-calendar rule gives the same dates.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { writeXER } from '../../app/src/io/xer.js';
import { sha256, normaliseString, wbsShape, networkWL, xerFile } from './fingerprint.mjs';
import { THEMES, FIRST, LAST, VENDORS, CURRENCIES } from './p6themes.mjs';

export const SPEC_DIR = new URL('../spec/', import.meta.url);
const DAY = 86400000;

// ------------------------------------------------------------------ specs
export function loadSpecs(dir = SPEC_DIR) {
  const p6 = {}, all = [];
  for (const kind of ['p6', 'spider']) {
    const d = new URL(kind + '/', dir);
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d).filter((x) => x.endsWith('.json')).sort()) {
      const s = JSON.parse(readFileSync(new URL(f, d), 'utf8'));
      all.push(s); if (s.kind === 'p6') p6[s.slot] = s;
    }
  }
  return { p6, all };
}
export const ALLOW_FILE = new URL('../spec-allow.json', import.meta.url);
export function loadAllow() { return existsSync(ALLOW_FILE) ? JSON.parse(readFileSync(ALLOW_FILE, 'utf8')).allow || [] : []; }
export function specContext(specs) {
  const union = {}, forbidStrings = new Set(), forbidWbs = new Set(), forbidNet = new Set();
  for (const s of specs.all) {
    for (const h of s.strings || []) forbidStrings.add(h);
    for (const g of [s.shape?.file, ...(s.shape?.projects || [])].filter(Boolean)) { for (const h of g.wbsShape || []) forbidWbs.add(h); if (g.network) forbidNet.add(g.network); }
    if (s.kind !== 'p6') continue;
    for (const [t, v] of Object.entries(s.tables)) { const u = union[t] || (union[t] = new Set()); for (const f of v.fields) u.add(f); }
  }
  const allow = loadAllow();
  for (const a of allow) forbidStrings.delete(a.sha256);
  return { union, forbidStrings, forbidWbs, forbidNet, allow };
}

// ------------------------------------------------------------------ rng (sfc32 seeded from SHA-256)
export function makeRng(seed) {
  const h = createHash('sha256').update(String(seed)).digest();
  let a = h.readUInt32LE(0), b = h.readUInt32LE(4), c = h.readUInt32LE(8), d = h.readUInt32LE(12);
  const next = () => { const t = (((a + b) >>> 0) + d) >>> 0; d = (d + 1) >>> 0; a = b ^ (b >>> 9); b = (c + (c << 3)) >>> 0; c = ((c << 21) | (c >>> 11)) >>> 0; c = (c + t) >>> 0; return t / 4294967296; };
  for (let i = 0; i < 16; i++) next();
  const r = { next, int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)), pick: (arr) => arr[Math.floor(next() * arr.length)], chance: (p) => next() < p };
  r.shuffle = (arr) => { const x = arr.slice(); for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
  r.guid = () => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; let s = ''; for (let i = 0; i < 22; i++) s += A[Math.floor(next() * 64)]; return s; };
  return r;
}

// ------------------------------------------------------------------ dates and calendars
const pad = (n) => String(n).padStart(2, '0');
const isoDay = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const stampAt = (ms, hhmm) => isoDay(ms) + ' ' + hhmm;
const ymd = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const serial = (ms) => Math.round((ms - Date.UTC(1899, 11, 30)) / DAY);
const EPOCH = ymd('2025-11-03'); // a Monday; every calendar's working-day list starts here
const SPAN_DAYS = 6 * 366;
// shared holidays (non-working) and one working Saturday; years 2026-2030
const HOLIDAYS = []; for (let y = 2026; y <= 2031; y++) for (const md of ['01-01', '04-10', '05-29', '08-28', '12-24', '12-25', '12-26', '12-31']) HOLIDAYS.push(y + '-' + md);
const WORK_SATURDAYS = ['2026-06-13', '2027-06-12', '2028-06-10'];
// week: index 0 = Sunday ... 6 = Saturday (P6 day 1 = Sunday); shifts as [start, finish]
const S8 = [['08:00', '12:00'], ['13:00', '17:00']], S10A = [['07:00', '12:00'], ['12:30', '17:30']], S10B = [['07:00', '12:00'], ['13:00', '18:00']];
const PATTERNS = {
  w5x8: { hpd: 8, week: [[], S8, S8, S8, S8, S8, []] },
  w6x8: { hpd: 8, week: [[], S8, S8, S8, S8, S8, S8] },
  w4x10: { hpd: 10, week: [[], S10A, S10A, S10A, S10A, [], []] },
  w7x10: { hpd: 10, week: [S10B, S10B, S10B, S10B, S10B, S10B, S10B] },
};
function calModel(id, name, patKey, extra = {}) {
  const p = PATTERNS[patKey], hol = new Set(HOLIDAYS), wsat = new Set(WORK_SATURDAYS);
  const days = [];
  for (let t = 0; t < SPAN_DAYS; t++) {
    const ms = EPOCH + t * DAY, iso = isoDay(ms), dow = new Date(ms).getUTCDay();
    const work = hol.has(iso) ? false : (p.week[dow].length > 0 || (wsat.has(iso) && dow === 6));
    if (work) days.push(ms);
  }
  const shifts = p.week.find((w) => w.length);
  return { id, name, pat: patKey, hpd: p.hpd, week: p.week, days, startHH: shifts[0][0], endHH: shifts[shifts.length - 1][1], shifts, ...extra };
}
// P6 clndr_data blob (the layout io/xer.js parseCalendarData reads)
function clndrData(cal) {
  const sh = (list) => list.map((x, k) => '(0||' + k + '(s|' + x[0] + '|f|' + x[1] + ')())').join('');
  const dow = cal.week.map((list, i) => '(0||' + (i + 1) + '()(' + sh(list) + '))').join('');
  const exc = [];
  for (const iso of HOLIDAYS) { const ms = ymd(iso), d = new Date(ms).getUTCDay(); if (cal.week[d].length) exc.push([serial(ms), '']); }
  for (const iso of WORK_SATURDAYS) if (!cal.week[6].length) exc.push([serial(ymd(iso)), sh(cal.shifts)]);
  exc.sort((x, y) => x[0] - y[0]);
  return '(0||CalendarData()((0||DaysOfWeek()(' + dow + '))(0||VIEW(ShowTotal|Y)())(0||Exceptions()(' + exc.map((e, k) => '(0||' + k + '(d|' + e[0] + ')(' + e[1] + '))').join('') + '))))';
}
const idxAtOrAfter = (cal, ms) => { let lo = 0, hi = cal.days.length; while (lo < hi) { const m = (lo + hi) >> 1; if (cal.days[m] < ms) lo = m + 1; else hi = m; } return lo; };
const startStamp = (cal, i) => stampAt(cal.days[i], cal.startHH);
const finishStamp = (cal, e, s) => (e > s || e > 0 ? stampAt(cal.days[Math.max(0, e - 1)], cal.endHH) : startStamp(cal, e));
const startMs = (cal, i) => cal.days[i] + hh(cal.startHH);
const finishMs = (cal, e) => cal.days[Math.max(0, e - 1)] + hh(cal.endHH);
function hh(s) { return (+s.slice(0, 2) * 60 + +s.slice(3, 5)) * 60000; }

// ------------------------------------------------------------------ CPM on one project calendar (working-day indices, finish exclusive)
// acts: [{ i, dur, type, preds:[{p, type, lag}], status, aS, aF, rem, cstr:{type,day}, loe }]; returns ES/EF/LS/LF/TF/FF arrays.
export function cpm(acts, DD, floor) {
  const n = acts.length, ES = new Array(n), EF = new Array(n), succ = acts.map(() => []);
  for (const a of acts) for (const l of a.preds) succ[l.p].push({ s: a.i, type: l.type, lag: l.lag });
  const net = acts.filter((a) => !a.loe);
  for (const a of net) {
    if (a.status === 'C') { ES[a.i] = a.aS; EF[a.i] = a.aF; continue; }
    let es = a.status === 'A' ? a.aS : Math.max(DD, floor), ef = -Infinity;
    for (const l of a.preds) {
      const p = acts[l.p]; if (p.loe) continue;
      if (l.type === 'FS') es = Math.max(es, EF[l.p] + l.lag);
      else if (l.type === 'SS') es = Math.max(es, ES[l.p] + l.lag);
      else if (l.type === 'FF') ef = Math.max(ef, EF[l.p] + l.lag);
      else ef = Math.max(ef, ES[l.p] + l.lag);
    }
    if (a.status === 'A') { ES[a.i] = a.aS; EF[a.i] = Math.max(DD + a.rem, ef); continue; }
    if (a.cstr && a.cstr.type === 'SNET') es = Math.max(es, a.cstr.day);
    es = Math.max(es, ef - a.dur);
    ES[a.i] = es; EF[a.i] = es + a.dur;
  }
  const PF = Math.max(...net.map((a) => EF[a.i]));
  const LS = new Array(n), LF = new Array(n);
  for (let k = net.length - 1; k >= 0; k--) {
    const a = net[k]; let lf = PF;
    for (const l of succ[a.i]) {
      const s = acts[l.s]; if (s.loe || s.status === 'C') continue;
      if (l.type === 'FS') lf = Math.min(lf, LS[l.s] - l.lag);
      else if (l.type === 'SS') lf = Math.min(lf, LS[l.s] - l.lag + a.dur);
      else if (l.type === 'FF') lf = Math.min(lf, LF[l.s] - l.lag);
      else lf = Math.min(lf, LF[l.s] - l.lag + a.dur);
    }
    LF[a.i] = a.status === 'C' ? EF[a.i] : lf; LS[a.i] = a.status === 'C' ? ES[a.i] : lf - (a.status === 'A' ? EF[a.i] - DD : a.dur);
  }
  // ALAP (as late as the successors' early dates allow; none -> late finish), reverse order
  for (let k = net.length - 1; k >= 0; k--) {
    const a = net[k]; if (!(a.cstr && a.cstr.type === 'ALAP') || a.status !== 'N') continue;
    let bound = LF[a.i];
    for (const l of succ[a.i]) {
      const s = acts[l.s]; if (s.loe) continue;
      if (l.type === 'FS') bound = Math.min(bound, ES[l.s] - l.lag);
      else if (l.type === 'SS') bound = Math.min(bound, ES[l.s] - l.lag + a.dur);
      else if (l.type === 'FF') bound = Math.min(bound, EF[l.s] - l.lag);
      else bound = Math.min(bound, EF[l.s] - l.lag + a.dur);
    }
    if (bound - a.dur > ES[a.i]) { ES[a.i] = bound - a.dur; EF[a.i] = bound; }
  }
  const FF = new Array(n), TF = new Array(n);
  for (const a of net) {
    let ff = PF - EF[a.i];
    for (const l of succ[a.i]) {
      const s = acts[l.s]; if (s.loe) continue;
      const slack = l.type === 'FS' ? ES[l.s] - l.lag - EF[a.i] : l.type === 'SS' ? ES[l.s] - l.lag - ES[a.i] : l.type === 'FF' ? EF[l.s] - l.lag - EF[a.i] : EF[l.s] - l.lag - ES[a.i];
      ff = Math.min(ff, slack);
    }
    FF[a.i] = Math.max(0, ff); TF[a.i] = LF[a.i] - EF[a.i];
  }
  for (const a of acts.filter((x) => x.loe)) { // WBS summary: spans its SS predecessor and FF successor
    const sp = a.preds.find((l) => l.type === 'SS'), fs = succ[a.i].find((l) => l.type === 'FF');
    ES[a.i] = sp ? ES[sp.p] : DD; EF[a.i] = fs ? EF[fs.s] : ES[a.i]; LS[a.i] = ES[a.i]; LF[a.i] = EF[a.i]; TF[a.i] = 0; FF[a.i] = 0;
  }
  return { ES, EF, LS, LF, TF, FF, PF };
}

// ------------------------------------------------------------------ slot plan
const THEME_OF = { 'p6-01': 'hospital', 'p6-02': 'itrollout', 'p6-03': 'rail', 'p6-04': 'fitout', 'p6-05': 'shutdown', 'p6-06': 'wind', 'p6-07': 'school',
  'p6-08': 'pipeline', 'p6-09': 'water', 'p6-10': 'datacentre', 'p6-11': 'itrollout', 'p6-12': 'bridge', 'p6-14': 'road' };
const has = (v) => v !== '' && v != null;

export function generateP6(spec, ctx, opts = {}) {
  const seed = opts.seed ?? 1, R = makeRng('solvarium-demo|' + spec.slot + '|' + seed);
  const ST = spec.tables, F = spec.features || {};
  const want = (t) => !!ST[t];
  const need = (t) => (ST[t] ? ST[t].rows : 0);
  const codes = (t, f) => (ST[t] && ST[t].enums && ST[t].enums[f]) || null;
  const E = (t, f, i, dflt) => { const c = codes(t, f); return c ? c[i % c.length] : dflt; };
  const hasCode = (t, f, c) => !!(codes(t, f) || []).includes(c);
  const tables = {};
  const add = (t, row) => { (tables[t] || (tables[t] = [])).push(row); return row; };
  const ids = {}; const nid = (t, base) => { ids[t] = (ids[t] ?? base) + 1; return String(ids[t]); };
  const person = () => R.pick(FIRST) + ' ' + R.pick(LAST);
  const STAMP = '2026-11-15 09:00';

  // ---- dictionary tables
  const currs = CURRENCIES.slice(0, Math.max(need('CURRTYPE'), 1));
  currs.forEach((c, i) => add('CURRTYPE', { curr_id: String(i + 1), base_exch_rate: String(c[3]), curr_short_name: c[0], curr_symbol: c[1], curr_type: c[2], decimal_digit_cnt: c[0] === 'JPY' ? '0' : '2', decimal_symbol: '.', digit_group_symbol: ',', group_digit_cnt: '3', neg_curr_fmt_type: '(#1.1)', pos_curr_fmt_type: '#1.1' }));
  const fintmpl = add('FINTMPL', { fintmpl_id: '1', fintmpl_name: 'Calendar-month periods', default_flag: 'Y' });

  // ---- calendars
  const cals = [];
  const calAdd = (c) => { cals.push(c); return c; };
  const base5 = calAdd(calModel(nid('CALENDAR', 600), 'Site week 5d x 8h', 'w5x8', { type: 'CA_Base', dflt: true }));
  const nCal = Math.max(need('CALENDAR'), 1);
  const baseKinds = [['Site week 6d x 8h', 'w6x8'], ['Compressed week 4d x 10h', 'w4x10'], ['Rotation 7d x 10h', 'w7x10']];
  const useRsrcCal = hasCode('CALENDAR', 'clndr_type', 'CA_Rsrc'), useProjCal = hasCode('CALENDAR', 'clndr_type', 'CA_Project');
  const rsrcCals = [];
  if (useRsrcCal && cals.length < nCal) rsrcCals.push(calAdd(calModel(nid('CALENDAR', 600), 'Crew roster 5d x 8h', 'w5x8', { type: 'CA_Rsrc', base: base5.id, priv: false })));
  if (useRsrcCal && cals.length < nCal && hasCode('CALENDAR', 'rsrc_private', 'Y')) rsrcCals.push(calAdd(calModel(nid('CALENDAR', 600), 'Personal roster 5d x 8h', 'w5x8', { type: 'CA_Rsrc', base: base5.id, priv: true })));
  const nShapes = (spec.shape && spec.shape.projects && spec.shape.projects.length) || 1;
  const projCalQueue = [];
  if (useProjCal) for (let i = 0, nP = Math.min(nShapes, Math.max(1, nCal - cals.length - baseKinds.length)); i < nP && cals.length < nCal; i++) projCalQueue.push(calAdd(calModel(nid('CALENDAR', 600), '', i === 0 || !(codes('TASK', 'task_type') || []).includes('TT_Task') ? 'w5x8' : R.pick(['w5x8', 'w5x8', 'w6x8', 'w7x10']), { type: 'CA_Project', base: base5.id })));
  for (const [nm, pk] of baseKinds) if (cals.length < nCal) calAdd(calModel(nid('CALENDAR', 600), nm, pk, { type: 'CA_Base' }));
  while (cals.length < nCal) {
    if (useRsrcCal) rsrcCals.push(calAdd(calModel(nid('CALENDAR', 600), 'Crew roster ' + (rsrcCals.length + 1) + ' 5d x 8h', 'w5x8', { type: 'CA_Rsrc', base: base5.id, priv: false })));
    else calAdd(calModel(nid('CALENDAR', 600), 'Site week variant ' + cals.length, 'w5x8', { type: 'CA_Base' }));
  }
  if (!rsrcCals.length) rsrcCals.push(base5);
  const baseCals = cals.filter((c) => c.type === 'CA_Base');

  // ---- projects plan from the spec shape (counts only)
  const shapes = (spec.shape && spec.shape.projects && spec.shape.projects.length) ? spec.shape.projects : [{ acts: F.activities || 10, links: F.links || 9, wbs: F.wbs || 3 }];
  const multi = shapes.length > 1;
  const themeKeys = THEMES.map((t) => t.key);
  const taskTypes = codes('TASK', 'task_type') || ['TT_Task', 'TT_FinMile'];
  const wantRsrc = taskTypes.includes('TT_Rsrc'), wantTask = taskTypes.includes('TT_Task'), wantMile = taskTypes.includes('TT_Mile'), wantWbsSum = taskTypes.includes('TT_WBS');
  const projects = [];
  const base0 = ymd('2026-01-05') + R.int(0, 8) * 7 * DAY;
  shapes.forEach((sh, k) => {
    const theme = THEMES.find((t) => t.key === (multi && spec.slot === 'p6-13' ? themeKeys[k % themeKeys.length] : THEME_OF[spec.slot] || themeKeys[k % themeKeys.length]));
    // calendar: resource-dependent work only on a 5x8 calendar; CA_Project calendars go to projects first
    const rsrcOnly = wantRsrc && !wantTask, mix = wantRsrc && wantTask;
    let cal = projCalQueue.find((c) => !c.proj && (!rsrcOnly || c.pat === 'w5x8'));
    if (cal) cal.proj = true;
    else cal = rsrcOnly ? base5 : R.pick(baseCals);
    const rsrcOK = cal.pat === 'w5x8';
    const start = base0 + (multi ? R.int(0, 26) * 7 * DAY : 0);
    projects.push({ k, sh, theme, cal, rsrcOK, rsrcOnly, mix, start });
  });
  if (wantRsrc && wantTask && !projects.some((p) => p.rsrcOK)) { projects[0].cal = base5; projects[0].rsrcOK = true; }
  for (const c of projCalQueue) if (!c.proj) { c.type = 'CA_Base'; delete c.base; }

  // ---- names
  const projName = (p) => {
    const nm = multi ? p.theme.title + ' - ' + ['Package ', 'Stage ', 'Contract '][p.k % 3] + (Math.floor(p.k / THEMES.length) + 1) + String.fromCharCode(65 + (p.k % 26)) : p.theme.title;
    return nm;
  };
  const prefixOf = (p) => (p.theme.key.slice(0, 2) + p.theme.key.slice(-1)).toUpperCase() + (multi ? pad(p.k + 1) : '');
  for (const p of projects) {
    p.pid = nid('PROJECT', 4200); p.name = projName(p); p.prefix = prefixOf(p);
    p.short = (p.prefix + '-' + p.theme.key.toUpperCase().slice(0, 6) + (multi ? '' : '-' + spec.slot.slice(3))).slice(0, 20);
    if (p.cal.type === 'CA_Project') { p.cal.projId = p.pid; p.cal.name = 'Project calendar ' + p.short; }
  }

  // ---- WBS per project (random tree; signature never equal to one in any spec)
  for (const p of projects) {
    let nW = Math.max(1, p.sh.wbs);
    for (let tries = 0; ; tries++) {
      if (tries && tries % 40 === 0) nW++; // a tree size whose every shape is taken (a one-node WBS) grows by a node
      const nodes = [{ k: 0, parent: null, depth: 0 }];
      for (let i = 1; i < nW; i++) {
        const cands = nodes.filter((n) => n.depth < 3 && (n.depth > 0 || nodes.filter((m) => m.parent === 0).length < Math.max(2, Math.ceil(nW / 3)) || R.chance(0.15)));
        const par = R.pick(cands.length ? cands : nodes);
        nodes.push({ k: i, parent: par.k, depth: par.depth + 1 });
      }
      const sig = wbsShape(nodes.map((n) => ({ id: n.k, parent: n.parent })));
      if (!sig.some((h) => ctx.forbidWbs.has(h))) { p.wbsNodes = nodes; break; }
      if (tries > 400) throw new Error(spec.slot + ': no free WBS shape');
    }
    const phases = p.theme.phases;
    let ph = 0;
    p.wbs = p.wbsNodes.map((n) => {
      const id = nid('PROJWBS', 7100);
      return { ...n, id };
    });
    for (const w of p.wbs) {
      w.parentId = w.parent == null ? null : p.wbs[w.parent].id;
      const kids = p.wbs.filter((x) => x.parent === w.k);
      w.seq = (p.wbs.filter((x) => x.parent === w.parent).indexOf(w) + 1) * 10;
      if (w.depth === 0) { w.name = p.name; w.short = p.short; }
      else if (w.depth === 1) { const P = phases[ph++ % phases.length]; w.phase = P; w.name = P[0] + (ph > phases.length ? ' - ' + R.pick(p.theme.places) : ''); w.short = String(w.seq / 10); }
      else { const par = p.wbs[w.parent]; w.phase = par.phase; w.name = R.pick(p.theme.places) + (kids.length ? ' works' : ''); w.short = String(w.seq / 10); }
    }
    for (const w of p.wbs) { const path = []; for (let x = w; x && x.depth > 0; x = x.parent == null ? null : p.wbs[x.parent]) path.unshift(x.short); w.code = path.join('.'); }
  }

  // ---- activities and logic per project
  const linkTypes = codes('TASKPRED', 'pred_type') || ['PR_FS'];
  const startedShare = F.activities ? (F.activitiesStarted || 0) / F.activities : 0;
  const nCstr = F.constraints || 0, cstrCodes = codes('TASK', 'cstr_type') || [];
  let lagBudget = F.nonZeroLags || 0;
  const totalActs = shapes.reduce((s, x) => s + x.acts, 0);
  const summaryProjects = wantWbsSum ? new Set(projects.filter((p) => p.wbs.length >= 3).slice(0, multi ? Math.min(6, projects.length) : 1).map((p) => p.k)) : new Set();
  if (wantWbsSum && !summaryProjects.size) throw new Error(spec.slot + ': TT_WBS needs a project with 3+ WBS nodes');
  const nameUse = new Map();
  for (const p of projects) {
    const nA = Math.max(3, p.sh.acts);
    const nSum = summaryProjects.has(p.k) ? 1 : 0;
    const n = nA - nSum;
    const leafs = p.wbs.filter((w) => w.depth > 0 && !p.wbs.some((x) => x.parent === w.k));
    const homes = leafs.length ? leafs : [p.wbs[0]];
    for (let tries = 0; ; tries++) {
      const acts = [];
      for (let i = 0; i < n; i++) {
        const home = homes[Math.min(homes.length - 1, Math.floor(i * homes.length / n))];
        let type;
        if (i === 0 && wantMile) type = 'TT_Mile';
        else if (i === n - 1) type = 'TT_FinMile';
        else if (p.rsrcOK && p.rsrcOnly) type = 'TT_Rsrc';
        else if (p.rsrcOK && p.mix) type = R.chance(0.5) ? 'TT_Rsrc' : 'TT_Task';
        else type = wantTask ? 'TT_Task' : 'TT_Rsrc';
        if (type === 'TT_Rsrc' && !p.rsrcOK) type = 'TT_Task';
        const mile = type === 'TT_Mile' || type === 'TT_FinMile';
        acts.push({ i, type, dur: mile ? 0 : (nA > 60 ? R.int(2, 18) : R.int(2, 10)), preds: [], wbs: home, status: 'N', loe: false });
      }
      if (wantTask && acts.filter((a) => a.type === 'TT_Task').length === 0 && n > 2) acts[1].type = 'TT_Task';
      // logic: backbone, every activity a successor, then extra links up to the spec count
      const key = new Set(), linkOf = (p0, s, type = 'PR_FS') => { const kk = p0 + '>' + s; if (p0 === s || key.has(kk)) return false; key.add(kk); acts[s].preds.push({ p: p0, type: type.slice(3), lag: 0 }); return true; };
      for (let i = 1; i < n; i++) linkOf(R.chance(0.55) ? i - 1 : R.int(Math.max(0, i - 6), i - 1), i);
      for (let i = 0; i < n - 1; i++) if (!acts.some((a) => a.preds.some((l) => l.p === i))) linkOf(i, R.int(i + 1, Math.min(n - 1, i + 6)));
      const target = Math.max(p.sh.links - 2 * nSum, 0);
      let total = acts.reduce((s, a) => s + a.preds.length, 0), guard = 0;
      while (total < target && guard++ < 20000) { const i = R.int(0, n - 2), j = R.int(i + 1, Math.min(n - 1, i + 8)); if (linkOf(i, j)) total++; }
      // link types: extras take the non-FS codes the spec uses (never into the finish milestone)
      const extra = linkTypes.filter((c) => c !== 'PR_FS' && c !== 'PR_SF');
      const all = acts.flatMap((a) => a.preds.map((l) => ({ a, l }))).filter((x) => x.a.type !== 'TT_FinMile' && acts[x.l.p].type !== 'TT_Mile');
      if (extra.length && all.length) {
        const pickN = Math.max(extra.length, Math.round(all.length * 0.22));
        R.shuffle(all).slice(0, pickN).forEach((x, j) => { x.l.type = extra[j % extra.length].slice(3); });
      }
      // SF only where it can never drive: from i to a j that already follows i by an FS path (slack >= both durations), so the
      // finish-on-start boundary reading (P6's or the day grid's) cannot change a date
      if (linkTypes.includes('PR_SF')) {
        const fsAfter = (i) => { const seen = new Set(), st = [i]; while (st.length) { const x = st.pop(); for (const a of acts) if (!seen.has(a.i) && a.preds.some((l) => l.p === x && l.type === 'FS')) { seen.add(a.i); st.push(a.i); } } return seen; };
        const cand = [];
        for (const a of acts) if (a.dur > 0 && a.type !== 'TT_Mile') for (const j of fsAfter(a.i)) if (acts[j].dur > 0 && !key.has(a.i + '>' + j)) cand.push([a.i, j]);
        for (const [i, j] of R.shuffle(cand).slice(0, Math.max(1, Math.round(n / 60)))) linkOf(i, j, 'PR_SF');
      }
      const sig = networkWL(acts.map((a) => ({ id: a.i })), acts.flatMap((a) => a.preds.map((l) => ({ from: l.p, to: a.i, type: 'PR_' + l.type }))));
      if (!ctx.forbidNet.has(sig)) { p.acts = acts; break; }
      if (tries > 50) throw new Error(spec.slot + ': no free network shape');
    }
    // lags (whole days) on links that are not into milestones
    const share = Math.round((F.nonZeroLags || 0) * n / Math.max(1, totalActs));
    const lagC = R.shuffle(p.acts.flatMap((a) => a.preds.map((l) => ({ a, l }))).filter((x) => x.a.dur > 0));
    for (const x of lagC.slice(0, Math.min(lagBudget, Math.max(share, F.nonZeroLags ? 1 : 0)))) { x.l.lag = R.int(1, 3); lagBudget--; }
    // WBS summary activity (TT_WBS): SS from the WBS's first activity, FF to its last
    if (nSum) {
      const w = p.wbs.filter((c) => c.depth === 1).find((c) => p.acts.filter((a) => under(p, a.wbs, c)).length >= 2) || p.wbs[0];
      p.sumWbs = w;
      p.acts.push({ i: n, type: 'TT_WBS', dur: 0, preds: [], wbs: w, status: 'N', loe: true });
    }
    // names
    for (const a of p.acts) {
      const ph = a.wbs.phase || p.theme.phases[Math.min(p.theme.phases.length - 1, Math.floor(a.i * p.theme.phases.length / p.acts.length))];
      let nm;
      if (a.type === 'TT_Mile') nm = 'Notice to proceed issued';
      else if (a.type === 'TT_FinMile') nm = (multi ? p.name.split(' - ')[1] + ' ' : '') + 'practical completion achieved';
      else if (a.type === 'TT_WBS') nm = 'Summary - ' + a.wbs.name;
      else { nm = R.pick(ph[1]); const place = a.wbs.depth >= 2 ? a.wbs.name.replace(/ works$/, '') : R.pick(p.theme.places); nm += ' - ' + place; }
      const c = (nameUse.get(p.k + nm) || 0) + 1; nameUse.set(p.k + nm, c);
      a.name = c > 1 ? nm + ' (' + c + ')' : nm;
    }
  }

  // ---- schedule: plan, data date, progress, constraints, final pass
  for (const p of projects) {
    const cal = p.cal, floor = idxAtOrAfter(cal, p.start);
    p.floor = floor;
    const pass0 = cpm(p.acts, floor, floor);
    p.plan = pass0;
    const wantStarted = Math.round(p.acts.length * startedShare);
    const needA = hasCode('TASK', 'status_code', 'TK_Active'), needC = hasCode('TASK', 'status_code', 'TK_Complete');
    const net = p.acts.filter((a) => !a.loe);
    let best = floor, bestScore = Infinity;
    if (wantStarted > 0 && (needA || needC)) {
      for (let d = floor; d <= pass0.PF; d++) {
        let st = 0, ac = 0, co = 0;
        for (const a of net) { if (pass0.ES[a.i] < d) { st++; if (pass0.EF[a.i] <= d) co++; else ac++; } }
        if (needA && !ac) continue; if (needC && !co && wantStarted > 1) continue;
        const sc = Math.abs(st - wantStarted) + (!needC && co ? 1 : 0); if (sc < bestScore) { bestScore = sc; best = d; } // completions only when the spec uses them, or nothing else reaches the started count
      }
    }
    p.DD = best;
    for (const a of net) {
      if (pass0.ES[a.i] < p.DD) {
        a.aS = pass0.ES[a.i];
        if (pass0.EF[a.i] <= p.DD) { a.status = 'C'; a.aF = pass0.EF[a.i]; }
        else { a.status = 'A'; a.rem = pass0.EF[a.i] - p.DD; }
      }
    }
    for (const a of p.acts.filter((x) => x.loe)) {
      const kids = net.filter((x) => under(p, x.wbs, a.wbs));
      const first = kids.reduce((m, x) => (pass0.ES[x.i] < pass0.ES[m.i] ? x : m), kids[0]), last = kids.reduce((m, x) => (pass0.EF[x.i] > pass0.EF[m.i] ? x : m), kids[0]);
      a.preds.push({ p: first.i, type: 'SS', lag: 0 });
      last.preds.push({ p: a.i, type: 'FF', lag: 0 });
      a.kids = kids;
      pass0.ES[a.i] = pass0.ES[first.i]; pass0.EF[a.i] = pass0.EF[last.i];
    }
  }
  // constraints spread over the projects, only on not-started work whose successors are not started either
  let cstrLeft = cstrCodes.length ? Math.max(nCstr, cstrCodes.length) : 0, ci = 0;
  for (const p of R.shuffle(projects)) {
    if (!cstrLeft) break;
    const succOf = (i) => p.acts.filter((a) => a.preds.some((l) => l.p === i));
    const cand = R.shuffle(p.acts.filter((a) => !a.loe && a.status === 'N' && a.dur > 0 && a.preds.length && succOf(a.i).every((s) => s.status === 'N' && !s.loe) && !succOf(a.i).some((s) => s.cstr)));
    const take = Math.min(cand.length, Math.max(1, Math.ceil(cstrLeft / Math.max(1, projects.length - ci))));
    for (const a of cand.slice(0, take)) {
      const code = cstrCodes[(nCstr - cstrLeft) % cstrCodes.length]; if (!code || !cstrLeft) break;
      a.cstr = code === 'CS_ALAP' ? { type: 'ALAP', p6: code, day: 0 } : { type: 'SNET', p6: code, day: p.plan.ES[a.i] + R.int(1, 4) };
      cstrLeft--;
    }
    ci++;
  }
  for (const p of projects) {
    p.fin = cpm(p.acts, p.DD, p.floor);
    p.finishMs = finishMs(p.cal, p.fin.PF);
  }

  // ---- cross-project links (never driving: the predecessor finishes at least a week before the successor starts)
  const xlinks = [];
  if (F.crossProjectLinks && projects.length > 1) {
    let guard = 0;
    while (xlinks.length < F.crossProjectLinks && guard++ < 50000) {
      const A = R.pick(projects), B = R.pick(projects); if (A === B) continue;
      const a = R.pick(A.acts), b = R.pick(B.acts); if (a.loe || b.loe || b.status !== 'N' || b.type === 'TT_Mile') continue;
      const fa = finishMs(A.cal, A.fin.EF[a.i]), sb = startMs(B.cal, B.fin.ES[b.i]);
      if (fa + 7 * DAY > sb) continue;
      if (xlinks.some((x) => x.a === a && x.b === b)) continue;
      xlinks.push({ A, B, a, b });
    }
    if (xlinks.length < F.crossProjectLinks) throw new Error(spec.slot + ': only ' + xlinks.length + ' safe cross-project links');
  }

  // ---- OBS, roles, resources
  const obs = [];
  const nObs = Math.max(need('OBS'), 1);
  for (let i = 0; i < nObs; i++) {
    const o = { obs_id: nid('OBS', 300), parent_obs_id: i === 0 ? '' : obs[i < 4 ? 0 : R.int(1, Math.min(3, i - 1))].obs_id, guid: R.guid(), seq_num: String(i * 10),
      obs_name: i === 0 ? 'Programme board' : ['Delivery director', 'Engineering lead', 'Commercial manager', 'Construction manager', 'Package manager', 'HSE lead', 'Quality lead', 'Planning lead', 'Design manager', 'Procurement lead', 'Operations readiness'][(i - 1) % 11] + (i > 11 ? ' ' + i : ''),
      obs_descr: '<HTML><BODY>Responsible for the work packages assigned to this node.</BODY></HTML>' };
    obs.push(add('OBS', o));
  }
  const allCrafts = [...new Set(projects.flatMap((p) => p.theme.crafts))];
  const roles = [];
  const nRoles = Math.max(need('ROLES'), want('TASKRSRC') && codes('TASKRSRC', 'cost_per_qty_source_type')?.includes('ST_Role') ? 1 : 0, 1);
  for (let i = 0; i < nRoles; i++) {
    const nm = allCrafts[i % allCrafts.length] + (i >= allCrafts.length ? ' grade ' + (Math.floor(i / allCrafts.length) + 1) : '');
    roles.push(add('ROLES', { role_id: nid('ROLES', 900), parent_role_id: i >= allCrafts.length ? roles[i % allCrafts.length].role_id : i > 0 && (i % 4 === 0 || i === nRoles - 1) ? roles[0].role_id : '', role_name: nm,
      role_short_name: nm.split(' ').map((w) => w[0]).join('').toUpperCase() + (i + 1), seq_num: String(i * 10), cost_qty_type: E('ROLES', 'cost_qty_type', i, 'QT_Hour'),
      def_cost_qty_link_flag: E('ROLES', 'def_cost_qty_link_flag', i, 'Y'), role_descr: '<HTML><BODY>' + nm + ' as defined in the project resourcing plan.</BODY></HTML>' }));
  }
  for (let i = 0; i < need('ROLERATE'); i++) { const r = roles[i % roles.length]; add('ROLERATE', { role_rate_id: nid('ROLERATE', 950), role_id: r.role_id, cost_per_qty: String(45 + (i * 7) % 90), max_qty_per_hr: String(1 + (i % 4)), start_date: i < roles.length ? '2025-01-01 00:00' : '2027-01-01 00:00' }); }
  for (let i = 0; i < need('ROLELIMIT'); i++) { const r = roles[i % roles.length]; add('ROLELIMIT', { rolelimit_id: nid('ROLELIMIT', 980), role_id: r.role_id, max_qty_per_hr: String(2 + (i % 5)), start_date: i < roles.length ? '2025-01-01 00:00' : '2027-07-01 00:00' }); }
  const rsrcs = [];
  const nRsrc = Math.max(need('RSRC'), 2);
  for (let i = 0; i < nRsrc; i++) {
    const role = roles[i % roles.length], crew = i % 3 === 0;
    const nm = crew ? role.role_name + ' crew ' + String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '') : person();
    const cal = rsrcCals[i % rsrcCals.length];
    rsrcs.push(add('RSRC', { rsrc_id: nid('RSRC', 1500), parent_rsrc_id: i > 3 && i % 5 === 0 ? rsrcs[i % 3].rsrc_id : '', clndr_id: cal.id, role_id: role.role_id, curr_id: '1', guid: R.guid(),
      rsrc_name: nm, rsrc_short_name: (crew ? 'CRW' : nm.split(' ').map((w) => w.slice(0, 2)).join('').toUpperCase()) + (i + 1), rsrc_title_name: role.role_name, rsrc_seq_num: String(i * 10),
      rsrc_type: E('RSRC', 'rsrc_type', i, 'RT_Labor'), active_flag: E('RSRC', 'active_flag', i, 'Y'), auto_compute_act_flag: E('RSRC', 'auto_compute_act_flag', i, 'N'),
      cost_qty_type: E('RSRC', 'cost_qty_type', i, 'QT_Hour'), def_cost_qty_link_flag: E('RSRC', 'def_cost_qty_link_flag', i, 'Y'), def_qty_per_hr: '1', ot_flag: E('RSRC', 'ot_flag', i, 'N'), ot_factor: '1.5',
      other_phone: '+44 1632 96' + String(1000 + i).slice(-4), user_id: i === 0 ? '501' : '', shift_id: i === 0 ? '41' : '',
      rsrc_notes: '<HTML><BODY>Based at the ' + R.pick(projects[0].theme.places).toLowerCase() + ' compound.</BODY></HTML>' }));
  }
  const rsrcRate = {};
  for (let i = 0; i < Math.max(need('RSRCRATE'), 1); i++) {
    const r = rsrcs[i % rsrcs.length], c = 40 + (i * 13) % 120;
    rsrcRate[r.rsrc_id] = rsrcRate[r.rsrc_id] || c;
    add('RSRCRATE', { rsrc_rate_id: nid('RSRCRATE', 2100), rsrc_id: r.rsrc_id, start_date: i < rsrcs.length ? '2025-01-01 00:00' : '2027-01-01 00:00', cost_per_qty: String(c), cost_per_qty2: String(c * 1.5), cost_per_qty3: String(c * 2), cost_per_qty4: '0', cost_per_qty5: '0', max_qty_per_hr: String(1 + (i % 3)) });
  }
  const rateOf = (r) => rsrcRate[r.rsrc_id] || 60;
  for (let i = 0; i < need('RSRCROLE'); i++) {
    const r = rsrcs[i % rsrcs.length], ro = roles[(i + Math.floor(i / rsrcs.length)) % roles.length];
    add('RSRCROLE', { rsrc_role_id: nid('RSRCROLE', 2300), rsrc_id: r.rsrc_id, role_id: ro.role_id, skill_level: String(1 + (i % 5)), rsrc_name: r.rsrc_name, rsrc_short_name: r.rsrc_short_name, role_name: ro.role_name, role_short_name: ro.role_short_name, rsrc_type: E('RSRCROLE', 'rsrc_type', i, 'RT_Labor') });
  }
  dedupe(tables, 'RSRCROLE', (r) => r.rsrc_id + '|' + r.role_id);
  // resource curves
  const curves = [];
  for (let i = 0; i < need('RSRCCURVDATA'); i++) {
    const shape = [(k) => 100 - k * 4, (k) => 20 + k * 4, (k) => 100 - Math.abs(10 - k) * 9][i % 3];
    const raw = Array.from({ length: 21 }, (_, k) => Math.max(1, shape(k))), sum = raw.reduce((s, v) => s + v, 0);
    const row = { curv_id: nid('RSRCCURVDATA', 60), curv_name: ['Front-loaded ramp', 'Back-loaded ramp', 'Mid-peak bell'][i % 3] + (i >= 3 ? ' ' + i : ''), default_flag: E('RSRCCURVDATA', 'default_flag', i, 'N') };
    raw.forEach((v, k) => { row['pct_usage_' + k] = (v * 100 / sum).toFixed(2); });
    curves.push(add('RSRCCURVDATA', row));
  }

  // ---- code dictionaries
  for (let i = 0; i < need('RCATTYPE'); i++) add('RCATTYPE', { rsrc_catg_type_id: nid('RCATTYPE', 120), rsrc_catg_type: ['Employing company', 'Trade discipline', 'Home depot', 'Security clearance', 'Shift pattern', 'Union agreement', 'Skill band'][i % 7] + (i >= 7 ? ' ' + i : ''), rsrc_catg_short_len: '12', seq_num: String(i * 10) });
  const rcv = [];
  for (let i = 0; i < need('RCATVAL'); i++) { const t = tables.RCATTYPE[i % tables.RCATTYPE.length]; rcv.push(add('RCATVAL', { rsrc_catg_id: nid('RCATVAL', 140), rsrc_catg_type_id: t.rsrc_catg_type_id, rsrc_catg_short_name: 'V' + (i + 1), rsrc_catg_name: t.rsrc_catg_type + ' option ' + (Math.floor(i / tables.RCATTYPE.length) + 1), seq_num: String(i * 10) })); }
  if (want('RSRCRCAT')) { let i = 0; for (const r of rsrcs) for (const t of tables.RCATTYPE || []) { if (i >= need('RSRCRCAT')) break; const vals = rcv.filter((v) => v.rsrc_catg_type_id === t.rsrc_catg_type_id); if (!vals.length) continue; add('RSRCRCAT', { rsrc_id: r.rsrc_id, rsrc_catg_type_id: t.rsrc_catg_type_id, rsrc_catg_id: vals[(rsrcs.indexOf(r) + i) % vals.length].rsrc_catg_id }); i++; } }
  dedupe(tables, 'RSRCRCAT', (r) => r.rsrc_id + '|' + r.rsrc_catg_type_id);
  for (let i = 0; i < need('PCATTYPE'); i++) add('PCATTYPE', { proj_catg_type_id: nid('PCATTYPE', 160), proj_catg_type: ['Business unit', 'Funding route', 'Delivery region', 'Contract form', 'Asset class', 'Strategic theme', 'Risk rating', 'Phase gate', 'Sponsor directorate', 'Procurement route', 'Carbon category', 'Planning consent', 'Reporting cycle', 'Client sector', 'Programme tranche', 'Design authority', 'Portfolio priority', 'Insurance class', 'Audit status', 'Benefits owner'][i % 20] + (i >= 20 ? ' ' + i : ''), proj_catg_short_len: '10', seq_num: String(i * 10) });
  const pcv = [];
  for (let i = 0; i < need('PCATVAL'); i++) { const t = tables.PCATTYPE[i % tables.PCATTYPE.length]; pcv.push(add('PCATVAL', { proj_catg_id: nid('PCATVAL', 180), proj_catg_type_id: t.proj_catg_type_id, proj_catg_short_name: 'C' + (i + 1), proj_catg_name: t.proj_catg_type + ' value ' + (Math.floor(i / tables.PCATTYPE.length) + 1), seq_num: String(i * 10) })); }
  if (want('PROJPCAT')) { let i = 0; for (const p of projects) for (const t of tables.PCATTYPE || []) { if (i >= need('PROJPCAT')) break; const vals = pcv.filter((v) => v.proj_catg_type_id === t.proj_catg_type_id); if (!vals.length) continue; add('PROJPCAT', { proj_id: p.pid, proj_catg_type_id: t.proj_catg_type_id, proj_catg_id: vals[(p.k + i) % vals.length].proj_catg_id }); i++; } }
  // activity codes: global types, then project types
  const atypes = [];
  const nAT = Math.max(need('ACTVTYPE'), 1), scopes = codes('ACTVTYPE', 'actv_code_type_scope') || ['AS_Global'];
  const AT_NAMES = ['Responsible trade', 'Work area', 'Delivery phase', 'Permit type', 'Inspection hold point', 'Shift', 'Procurement package', 'Design discipline', 'Commissioning system', 'Access route'];
  for (let i = 0; i < nAT; i++) {
    const scope = scopes.length > 1 ? (i < Math.ceil(nAT / 3) ? scopes[0] : scopes[1 + (i % (scopes.length - 1))]) : scopes[0];
    const p = scope === 'AS_Project' ? projects[i % projects.length] : null;
    atypes.push(add('ACTVTYPE', { actv_code_type_id: nid('ACTVTYPE', 3000), actv_code_type: AT_NAMES[i % AT_NAMES.length] + (i >= AT_NAMES.length ? ' set ' + Math.floor(i / AT_NAMES.length) : '') + (p ? ' (' + p.prefix + ')' : ''), actv_short_len: '8', seq_num: String(i * 10), actv_code_type_scope: scope, proj_id: p ? p.pid : '', _p: p }));
  }
  const acodes = [];
  for (let i = 0; i < Math.max(need('ACTVCODE'), atypes.length); i++) {
    const t = atypes[i % atypes.length], sib = acodes.filter((c) => c.actv_code_type_id === t.actv_code_type_id);
    acodes.push(add('ACTVCODE', { actv_code_id: nid('ACTVCODE', 3500), actv_code_type_id: t.actv_code_type_id, parent_actv_code_id: sib.length >= 3 && i % 4 === 0 ? sib[0].actv_code_id : '', short_name: 'K' + (sib.length + 1), actv_code_name: t.actv_code_type.replace(/ \(.*\)$/, '') + ' item ' + (sib.length + 1), seq_num: String(sib.length * 10), color: String((i * 2654435761) % 16777215), total_assignments: '0' }));
  }

  // ---- other dictionaries
  for (let i = 0; i < need('ACCOUNT'); i++) add('ACCOUNT', { acct_id: nid('ACCOUNT', 80), acct_short_name: 'CC' + (100 + i * 10), acct_name: ['Preliminaries', 'Direct labour', 'Plant and equipment', 'Subcontract packages', 'Materials and supply', 'Design fees', 'Client contingency', 'Commissioning spares'][i % 8] + (i >= 8 ? ' ' + i : '') + ' ledger', acct_descr: '<HTML><BODY>Cost ledger code for the demo programme.</BODY></HTML>', acct_seq_num: String(i * 10) });
  for (let i = 0; i < need('COSTTYPE'); i++) add('COSTTYPE', { cost_type_id: nid('COSTTYPE', 40), cost_type: ['Hired plant', 'Consumables', 'Permits and fees', 'Freight', 'Specialist testing', 'Temporary works', 'Accommodation', 'Waste disposal', 'Insurances', 'Survey services'][i % 10] + (i >= 10 ? ' ' + i : ''), seq_num: String(i * 10) });
  for (let i = 0; i < need('DOCCATG'); i++) add('DOCCATG', { doc_catg_id: nid('DOCCATG', 20), doc_catg_name: ['Method statement', 'Inspection test plan', 'As-built drawing', 'Permit to work', 'Design calculation', 'Site diary', 'Quality record', 'Commissioning sheet', 'Training record', 'Supplier submittal', 'Meeting minutes', 'Handover certificate'][i % 12] + (i >= 12 ? ' ' + i : ''), seq_num: String(i * 10) });
  for (let i = 0; i < need('DOCSTAT'); i++) add('DOCSTAT', { doc_status_id: nid('DOCSTAT', 10), doc_status_code: ['Awaiting comment', 'Accepted for use', 'Superseded copy'][i % 3] + (i >= 3 ? ' ' + i : ''), seq_num: String(i * 10) });
  const mts = [];
  for (let i = 0; i < Math.max(need('MEMOTYPE'), want('TASKMEMO') || want('WBSMEMO') ? 2 : 0); i++) mts.push(add('MEMOTYPE', { memo_type_id: nid('MEMOTYPE', 30), memo_type: ['Site instructions', 'Scope notes', 'Lessons captured', 'Access arrangements', 'Hold point notes', 'Weather log', 'Client comments', 'Interface notes', 'Design queries', 'Procurement notes', 'Safety briefing', 'Handover notes', 'Risk notes', 'Change notes', 'Progress narrative', 'Quality notes', 'Commercial notes', 'Environmental notes'][i % 18] + (i >= 18 ? ' ' + i : ''),
    seq_num: String(i * 10), eps_flag: E('MEMOTYPE', 'eps_flag', i, 'N'), proj_flag: E('MEMOTYPE', 'proj_flag', i + 1, 'Y'), wbs_flag: i % 2 ? 'Y' : E('MEMOTYPE', 'wbs_flag', i, 'Y'), task_flag: i % 2 ? E('MEMOTYPE', 'task_flag', i, 'Y') : 'Y' }));
  for (let i = 0; i < need('RISKTYPE'); i++) add('RISKTYPE', { risk_type_id: nid('RISKTYPE', 50), parent_risk_type_id: i >= 4 ? tables.RISKTYPE[i % 4].risk_type_id : '', risk_type: ['Ground conditions', 'Supply chain', 'Design maturity', 'Third-party approvals', 'Weather exposure', 'Labour availability', 'Interface with operations', 'Commissioning defects', 'Price escalation', 'Access constraints', 'Utility diversions', 'Contamination finds', 'Regulator review', 'Plant breakdown', 'Software readiness'][i % 15] + (i >= 15 ? ' ' + i : ''), seq_num: String(i * 10) });
  for (let i = 0; i < need('FUNDSRC'); i++) add('FUNDSRC', { fund_id: nid('FUNDSRC', 70), parent_fund_id: i > 0 ? tables.FUNDSRC[0].fund_id : '', fund_name: ['Capital allocation', 'Regional growth grant', 'Operator contribution'][i % 3] + (i >= 3 ? ' ' + i : ''), fund_descr: '<HTML><BODY>Funding line for the demo programme.</BODY></HTML>', seq_num: String(i * 10) });
  const tparms = [];
  const TP = [['Total float below plan', 'TH_Drtn', 'total_float_hr_cnt'], ['Free float below plan', 'TH_Drtn', 'free_float_hr_cnt'], ['Cost variance to budget', 'TH_Money', 'cost_var']];
  for (let i = 0; i < need('THRSPARM'); i++) { const t = TP[i % 3]; tparms.push(add('THRSPARM', { thresh_parm_id: nid('THRSPARM', 15), thresh_parm_name: t[0] + (i >= 3 ? ' ' + i : ''), thresh_parm_type: hasCode('THRSPARM', 'thresh_parm_type', t[1]) ? t[1] : E('THRSPARM', 'thresh_parm_type', i, t[1]), thresh_field_name: t[2], seq_num: String(i * 10), task_flag: E('THRSPARM', 'task_flag', i, 'Y'), wbs_flag: E('THRSPARM', 'wbs_flag', i, 'Y'), rsrc_flag: E('THRSPARM', 'rsrc_flag', i, 'N') })); }
  // UDF types: one per (table, logical type) the spec lists, then more to reach the row count
  const udfWant = [];
  for (const [t, types] of Object.entries(F.udfByTable || {})) for (const ty of types) udfWant.push([t, ty]);
  const udfTypes = [];
  const UDF_LABEL = { FT_TEXT: 'Package reference', FT_INT: 'Crew size', FT_MONEY: 'Approved budget', FT_FLOAT_2_DECIMALS: 'Carbon estimate (t)', FT_STATICTYPE: 'Health indicator', FT_START_DATE: 'Permit start', FT_END_DATE: 'Permit expiry' };
  for (let i = 0; i < Math.max(need('UDFTYPE'), udfWant.length); i++) {
    const [t, ty] = udfWant[i % Math.max(1, udfWant.length)] || ['TASK', 'FT_TEXT'];
    const id = nid('UDFTYPE', 8800);
    udfTypes.push(add('UDFTYPE', { udf_type_id: id, table_name: t, udf_type_name: 'user_field_' + id, udf_type_label: (t === 'PROJECT' ? 'Programme ' : t === 'PROJWBS' ? 'WBS ' : t === 'PROJISSU' ? 'Issue ' : '') + UDF_LABEL[ty].toLowerCase() + (i >= udfWant.length ? ' ' + (Math.floor(i / Math.max(1, udfWant.length)) + 1) : ''), logical_data_type: ty, super_flag: E('UDFTYPE', 'super_flag', i, 'N'),
      indicator_expression: ty === 'FT_STATICTYPE' ? '(0||Indicator()((0||0(Color|Green|Value|1)())(0||1(Color|Red|Value|3)())))' : '', summary_indicator_expression: ty === 'FT_STATICTYPE' ? '(0||SummaryIndicator()((0||0(Rule|Worst)())))' : '' }));
  }

  const minStart = Math.min(...projects.map((p) => p.cal.days[p.floor])), maxDD = Math.max(...projects.map((p) => p.cal.days[p.DD]));

  // ---- project-level tables
  const taskRows = [], wbsRows = [];
  const tid = new Map();
  for (const p of projects) {
    const cal = p.cal, hpd = cal.hpd;
    const ddStamp = startStamp(cal, p.DD);
    add('PROJECT', { proj_id: p.pid, proj_short_name: p.short, clndr_id: cal.id, fintmpl_id: fintmpl.fintmpl_id, last_fin_dates_id: '', acct_id: tables.ACCOUNT ? tables.ACCOUNT[p.k % tables.ACCOUNT.length].acct_id : '', guid: R.guid(),
      plan_start_date: startStamp(cal, p.floor), last_recalc_date: ddStamp, apply_actuals_date: ddStamp, last_tasksum_date: ddStamp, sum_refresh_date: ddStamp, fcst_start_date: ddStamp, scd_end_date: stampAt(cal.days[p.fin.PF - 1], cal.endHH),
      add_by_name: person(), add_date: '2025-12-01 09:00', sum_base_proj_id: F.projectsWithBaseline == null || p.k < F.projectsWithBaseline ? p.pid : '',
      act_pct_link_flag: E('PROJECT', 'act_pct_link_flag', p.k, 'N'), act_this_per_link_flag: E('PROJECT', 'act_this_per_link_flag', p.k, 'Y'), add_act_remain_flag: E('PROJECT', 'add_act_remain_flag', p.k, 'N'),
      allow_complete_flag: E('PROJECT', 'allow_complete_flag', p.k, 'Y'), allow_neg_act_flag: E('PROJECT', 'allow_neg_act_flag', p.k, 'N'), batch_sum_flag: E('PROJECT', 'batch_sum_flag', p.k, 'Y'), checkout_flag: E('PROJECT', 'checkout_flag', p.k, 'N'),
      cost_qty_recalc_flag: E('PROJECT', 'cost_qty_recalc_flag', p.k, 'N'), critical_drtn_hr_cnt: '0', critical_path_type: E('PROJECT', 'critical_path_type', p.k, 'CT_TotFloat'), def_complete_pct_type: E('PROJECT', 'def_complete_pct_type', p.k, 'CP_Drtn'),
      def_cost_per_qty: '0', def_duration_type: E('PROJECT', 'def_duration_type', p.k, 'DT_FixedDUR2'), def_qty_type: E('PROJECT', 'def_qty_type', p.k, 'QT_Hour'), def_rate_type: E('PROJECT', 'def_rate_type', p.k, 'COST_PER_QTY'),
      def_rollup_dates_flag: E('PROJECT', 'def_rollup_dates_flag', p.k, 'Y'), def_task_type: E('PROJECT', 'def_task_type', p.k, 'TT_Task'), export_flag: 'Y', fy_start_month_num: '4', loaded_scope_level: '7', name_sep_char: '.', priority_num: String(10 + p.k),
      project_flag: 'Y', rem_target_link_flag: E('PROJECT', 'rem_target_link_flag', p.k, 'Y'), reset_planned_flag: E('PROJECT', 'reset_planned_flag', p.k, 'N'), rsrc_multi_assign_flag: E('PROJECT', 'rsrc_multi_assign_flag', p.k, 'Y'), rsrc_self_add_flag: E('PROJECT', 'rsrc_self_add_flag', p.k, 'Y'),
      step_complete_flag: E('PROJECT', 'step_complete_flag', p.k, 'Y'), strgy_priority_num: String(100 + p.k * 5), sum_assign_level: E('PROJECT', 'sum_assign_level', p.k, 'SL_Taskrsrc'), task_code_base: '1000', task_code_prefix: p.prefix, task_code_prefix_flag: E('PROJECT', 'task_code_prefix_flag', p.k, 'Y'),
      task_code_step: '10', use_project_baseline_flag: E('PROJECT', 'use_project_baseline_flag', p.k, 'Y'), wbs_max_sum_level: '0', last_checksum: String(100000 + ((p.k * 7919 + 13) % 899999)) });
    if (want('APPLYACTOPTIONS') && (tables.APPLYACTOPTIONS || []).length < Math.max(need('APPLYACTOPTIONS'), 1)) add('APPLYACTOPTIONS', { proj_id: p.pid, respect_duration_type: E('APPLYACTOPTIONS', 'respect_duration_type', p.k, 'N') });
    add('SCHEDOPTIONS', { schedoptions_id: nid('SCHEDOPTIONS', 5000), proj_id: p.pid, LevelPriorityList: 'priority_type,ASC', enable_multiple_longest_path_calc: E('SCHEDOPTIONS', 'enable_multiple_longest_path_calc', p.k, 'N'), level_all_rsrc_flag: E('SCHEDOPTIONS', 'level_all_rsrc_flag', p.k, 'Y'),
      level_float_thrs_cnt: '0', level_keep_sched_date_flag: E('SCHEDOPTIONS', 'level_keep_sched_date_flag', p.k, 'Y'), level_outer_assign_flag: E('SCHEDOPTIONS', 'level_outer_assign_flag', p.k, 'N'), level_outer_assign_priority: '5', level_over_alloc_pct: '25',
      level_within_float_flag: E('SCHEDOPTIONS', 'level_within_float_flag', p.k, 'N'), limit_multiple_longest_path_calc: E('SCHEDOPTIONS', 'limit_multiple_longest_path_calc', p.k, 'Y'), max_multiple_longest_path: '10', sched_calendar_on_relationship_lag: 'rcal_Successor',
      sched_float_type: E('SCHEDOPTIONS', 'sched_float_type', p.k, 'FT_FF'), sched_lag_early_start_flag: E('SCHEDOPTIONS', 'sched_lag_early_start_flag', p.k, 'Y'), sched_open_critical_flag: E('SCHEDOPTIONS', 'sched_open_critical_flag', p.k, 'N'),
      sched_outer_depend_type: E('SCHEDOPTIONS', 'sched_outer_depend_type', p.k, 'SD_Both'), sched_progress_override: E('SCHEDOPTIONS', 'sched_progress_override', p.k, 'N'), sched_retained_logic: 'Y', sched_setplantoforecast: E('SCHEDOPTIONS', 'sched_setplantoforecast', p.k, 'N'),
      sched_use_expect_end_flag: E('SCHEDOPTIONS', 'sched_use_expect_end_flag', p.k, 'Y'), sched_use_project_end_date_for_float: E('SCHEDOPTIONS', 'sched_use_project_end_date_for_float', p.k, 'Y'), use_total_float_multiple_longest_paths: E('SCHEDOPTIONS', 'use_total_float_multiple_longest_paths', p.k, 'Y') });
    const net = p.acts.filter((a) => !a.loe);
    for (const w of p.wbs) {
      const mine = net.filter((a) => a.wbs === w);
      const s0 = mine.length ? Math.min(...mine.map((a) => p.fin.ES[a.i])) : p.floor, e0 = mine.length ? Math.max(...mine.map((a) => p.fin.EF[a.i])) : p.floor + 1;
      const statusC = codes('PROJWBS', 'status_code') || ['WS_Open'];
      wbsRows.push(add('PROJWBS', { wbs_id: w.id, proj_id: p.pid, obs_id: obs[(w.k + p.k) % obs.length].obs_id, parent_wbs_id: w.parentId || '4100', proj_node_flag: w.depth === 0 ? 'Y' : 'N', seq_num: String(w.seq || 0), wbs_short_name: w.depth === 0 ? p.short : w.short, wbs_name: w.name,
        status_code: w.depth > 1 && statusC.length > 1 && w.k === p.wbs.length - 1 && p.k === 0 ? statusC.find((c) => c !== 'WS_Open') : 'WS_Open', sum_data_flag: E('PROJWBS', 'sum_data_flag', w.k, 'Y'), guid: R.guid(), tmpl_guid: w.depth === 1 ? R.guid() : '',
        est_wt: '1', ev_compute_type: E('PROJWBS', 'ev_compute_type', w.k, 'EC_Cmp_pct'), ev_etc_compute_type: E('PROJWBS', 'ev_etc_compute_type', w.k, 'EE_Rem_hr'), ev_etc_user_value: '0.88', ev_user_pct: '6',
        ann_dscnt_rate_pct: '0', dscnt_period_type: 'Month', indep_remain_total_cost: '0', indep_remain_work_qty: '0', orig_cost: '0',
        anticip_start_date: w.depth === 1 ? startStamp(cal, s0) : '', anticip_end_date: w.depth === 1 ? stampAt(cal.days[Math.max(s0, e0 - 1)], cal.endHH) : '' }));
    }
    // tasks
    let code = 1000;
    for (const a of p.acts) {
      a.tid = nid('TASK', 20000); tid.set(a, a.tid);
      a.code = p.prefix + '-' + code; code += 10;
      const S = p.fin.ES[a.i], Ef = p.fin.EF[a.i], mile = a.type === 'TT_Mile' || a.type === 'TT_FinMile';
      const dur = a.loe ? Math.max(0, Ef - S) : a.dur;
      const st = a.loe ? (a.kids.every((x) => x.status === 'C') ? 'C' : a.kids.some((x) => x.status !== 'N') ? 'A' : 'N') : a.status;
      const fin1 = a.type === 'TT_FinMile', sStamp = (i) => (fin1 ? fStamp(i, i) : startStamp(cal, i)), fStamp = (e, s) => (a.type === 'TT_Mile' ? startStamp(cal, s) : a.type === 'TT_FinMile' && st !== 'C' && e <= p.DD ? startStamp(cal, p.DD) : finishStamp(cal, e, s));
      const remain = st === 'C' ? 0 : st === 'A' ? (a.loe ? Math.max(0, Ef - p.DD) : Ef - p.DD) : dur;
      const t0S = p.plan.ES[a.i], t0E = p.plan.EF[a.i];
      const crit = st !== 'C' && p.fin.TF[a.i] <= 0;
      const prim = mile ? null : rsrcs[(a.i + p.k * 3) % rsrcs.length];
      a.prim = prim;
      const row = {
        task_id: a.tid, proj_id: p.pid, wbs_id: a.wbs.id, clndr_id: cal.id, rsrc_id: prim ? prim.rsrc_id : '', task_code: a.code, task_name: a.name, task_type: a.type, status_code: { N: 'TK_NotStart', A: 'TK_Active', C: 'TK_Complete' }[st],
        target_drtn_hr_cnt: String(dur * hpd), remain_drtn_hr_cnt: String(remain * hpd), phys_complete_pct: st === 'C' ? '100' : st === 'A' ? String(Math.round(100 * (dur - remain) / Math.max(1, dur))) : '0',
        target_start_date: sStamp(t0S), target_end_date: fStamp(t0E, t0S),
        early_start_date: st === 'C' ? sStamp(a.aS ?? S) : st === 'A' ? sStamp(p.DD) : sStamp(S), early_end_date: fStamp(Ef, S),
        late_start_date: st === 'C' ? '' : sStamp(st === 'A' ? p.DD : p.fin.LS[a.i]), late_end_date: st === 'C' ? '' : fStamp(p.fin.LF[a.i], p.fin.LS[a.i]),
        restart_date: st === 'C' ? '' : sStamp(st === 'A' ? p.DD : S), reend_date: st === 'C' ? '' : fStamp(Ef, S), rem_late_start_date: st === 'C' ? '' : sStamp(st === 'A' ? p.DD : p.fin.LS[a.i]), rem_late_end_date: st === 'C' ? '' : fStamp(p.fin.LF[a.i], p.fin.LS[a.i]),
        act_start_date: st !== 'N' ? sStamp(a.loe ? S : a.aS) : '', act_end_date: st === 'C' ? fStamp(a.loe ? Ef : a.aF, a.loe ? S : a.aS) : '',
        total_float_hr_cnt: st === 'C' ? '' : String(p.fin.TF[a.i] * hpd), free_float_hr_cnt: st === 'C' ? '' : String(p.fin.FF[a.i] * hpd),
        driving_path_flag: crit ? 'Y' : 'N', float_path: crit ? '1' : '', float_path_order: crit ? String(a.i + 1) : '',
        cstr_type: a.cstr ? a.cstr.p6 : '', cstr_date: a.cstr && a.cstr.type === 'SNET' ? sStamp(a.cstr.day) : '',
        duration_type: E('TASK', 'duration_type', a.i, 'DT_FixedDUR2'), complete_pct_type: E('TASK', 'complete_pct_type', a.i + p.k, 'CP_Drtn'), auto_compute_act_flag: E('TASK', 'auto_compute_act_flag', a.i, 'N'),
        lock_plan_flag: E('TASK', 'lock_plan_flag', a.i, 'N'), priority_type: E('TASK', 'priority_type', a.i * 7, 'PT_Normal'), rev_fdbk_flag: E('TASK', 'rev_fdbk_flag', a.i, 'N'), est_wt: '1',
        target_work_qty: '0', act_work_qty: '0', remain_work_qty: '0', act_this_per_work_qty: '0', target_equip_qty: '0', act_equip_qty: '0', remain_equip_qty: '0', act_this_per_equip_qty: '0',
        guid: R.guid(), tmpl_guid: a.i % 3 === 0 ? R.guid() : '', create_date: '2025-12-01 09:00', create_user: 'planner', update_date: STAMP, update_user: 'planner',
      };
      a.st = st; a.dur2 = dur; a.row = row;
      taskRows.push(add('TASK', row));
    }
  }
  // links
  for (const p of projects) for (const a of p.acts) for (const l of a.preds) {
    const pr = p.acts[l.p];
    add('TASKPRED', { task_pred_id: nid('TASKPRED', 60000), task_id: a.tid, pred_task_id: pr.tid, proj_id: p.pid, pred_proj_id: p.pid, pred_type: 'PR_' + l.type, lag_hr_cnt: String(l.lag * p.cal.hpd),
      aref: a.st === 'C' ? '' : startStamp(p.cal, p.fin.ES[a.i]), arls: a.st === 'C' ? '' : startStamp(p.cal, p.fin.LS[a.i] ?? p.fin.ES[a.i]) });
  }
  for (const x of xlinks) add('TASKPRED', { task_pred_id: nid('TASKPRED', 60000), task_id: x.b.tid, pred_task_id: x.a.tid, proj_id: x.B.pid, pred_proj_id: x.A.pid, pred_type: 'PR_FS', lag_hr_cnt: '0', aref: startStamp(x.B.cal, x.B.fin.ES[x.b.i]), arls: startStamp(x.B.cal, x.B.fin.LS[x.b.i]) });

  // ---- assignments
  const work = projects.flatMap((p) => p.acts.filter((a) => !a.loe && a.dur > 0).map((a) => ({ p, a })));
  const nAsg = Math.max(need('TASKRSRC'), work.length ? 1 : 0);
  const roleShare = F.resourceAssignments ? (F.roleAssignments || 0) / F.resourceAssignments : 0;
  const srcCodes = codes('TASKRSRC', 'cost_per_qty_source_type') || ['ST_Rsrc'];
  let curveLeft = F.assignmentsWithCurve || 0;
  const asgs = [];
  if (want('TASKRSRC')) for (let k = 0; asgs.length < nAsg && k < 50; k++) for (const { p, a } of work) {
    if (asgs.length >= nAsg) break;
    const r = k === 0 && a.prim ? a.prim : rsrcs[(a.i * 7 + p.k + k) % rsrcs.length];
    if (asgs.some((x) => x.a === a && x.r === r)) continue;
    const hpd = p.cal.hpd, u = 1 + ((a.i + k) % 2), hrs = a.dur2 * hpd, rate = rateOf(r);
    const actH = a.st === 'C' ? hrs : a.st === 'A' ? (a.dur2 - (p.fin.EF[a.i] - p.DD)) * hpd : 0, remH = hrs - actH;
    const role = roleShare > 0 && (asgs.length % 1000) < Math.round(roleShare * 1000) ? roles.find((ro) => ro.role_id === r.role_id) || roles[0] : null;
    let src = srcCodes[asgs.length % srcCodes.length]; if (src === 'ST_Role' && !role) src = 'ST_Rsrc';
    const cost = src === 'ST_Custom' ? rate + 5 : rate;
    const curve = curveLeft > 0 && curves.length && a.dur2 >= 3 ? curves[curveLeft-- % curves.length] : null;
    const S = p.fin.ES[a.i], Ef = p.fin.EF[a.i];
    asgs.push({ p, a, r });
    add('TASKRSRC', { taskrsrc_id: nid('TASKRSRC', 90000), task_id: a.tid, proj_id: p.pid, rsrc_id: r.rsrc_id, role_id: role ? role.role_id : '', acct_id: tables.ACCOUNT ? tables.ACCOUNT[(a.i + k) % tables.ACCOUNT.length].acct_id : '', curv_id: curve ? curve.curv_id : '',
      rsrc_type: E('TASKRSRC', 'rsrc_type', k, 'RT_Labor'), cost_per_qty_source_type: src, cost_qty_link_flag: E('TASKRSRC', 'cost_qty_link_flag', asgs.length, 'Y'), rate_type: E('TASKRSRC', 'rate_type', k, 'COST_PER_QTY'), rollup_dates_flag: E('TASKRSRC', 'rollup_dates_flag', asgs.length, 'Y'), ts_pend_act_end_flag: E('TASKRSRC', 'ts_pend_act_end_flag', k, 'N'),
      target_qty_per_hr: String(u), remain_qty_per_hr: String(a.st === 'C' ? 0 : u), target_qty: String(hrs * u), remain_qty: String(remH * u), act_reg_qty: String(actH * u), act_ot_qty: '0', act_this_per_qty: String(actH * u),
      cost_per_qty: String(cost), target_cost: String(hrs * u * cost), remain_cost: String(remH * u * cost), act_reg_cost: String(actH * u * cost), act_ot_cost: '0', act_this_per_cost: String(actH * u * cost),
      target_lag_drtn_hr_cnt: '0', relag_drtn_hr_cnt: '0', ot_factor: '1.5', skill_level: String(1 + (k % 5)),
      target_start_date: a.row.target_start_date, target_end_date: a.row.target_end_date, act_start_date: a.row.act_start_date, act_end_date: a.row.act_end_date,
      restart_date: a.st === 'C' ? '' : startStamp(p.cal, a.st === 'A' ? p.DD : S), reend_date: a.st === 'C' ? '' : finishStamp(p.cal, Ef, S), rem_late_start_date: a.row.rem_late_start_date, rem_late_end_date: a.row.rem_late_end_date,
      target_crv: curve ? curveBlob(curve) : '', remain_crv: curve ? curveBlob(curve) : '', actual_crv: curve && a.st !== 'N' ? curveBlob(curve) : '',
      guid: R.guid(), create_date: '2025-12-01 09:00', create_user: 'planner', _a: a, _p: p, _actH: actH * u, _cost: cost });
  }

  // ---- financial periods: equal periods over the progress window, short enough that the period-actual tables reach the spec rows
  const spanOf = (p, a) => (a.st === 'N' || a.loe ? null : [p.cal.days[a.aS], a.st === 'C' ? p.cal.days[Math.max(a.aS, a.aF - 1)] + DAY : p.cal.days[p.DD]]);
  const asgBy = new Map(); for (const r of tables.TASKRSRC || []) asgBy.set(r._a, (asgBy.get(r._a) || 0) + 1);
  const periods = (len) => { const out = []; for (let s = minStart, i = 0; i < Math.max(need('FINDATES'), 1) || s < maxDD; i++, s += len * DAY) out.push([s, s + len * DAY]); return out; };
  let fins = [];
  for (let len = 31; len >= 1; len--) {
    const ps = periods(len); let tf = 0, rf = 0;
    for (const p of projects) for (const a of p.acts) { const sp = spanOf(p, a); if (!sp) continue; const k = ps.filter(([s, e]) => s < sp[1] && e > sp[0]).length; tf += k; rf += k * (asgBy.get(a) || 0); }
    if ((tf >= need('TASKFIN') && rf >= need('TRSRCFIN')) || len === 1) { fins = ps.map(([s, e], i) => add('FINDATES', { fin_dates_id: nid('FINDATES', 90), fin_dates_name: 'Period ' + pad(i + 1) + ' ending ' + isoDay(e - DAY), fintmpl_id: fintmpl.fintmpl_id, start_date: isoDay(s) + ' 00:00', end_date: isoDay(e - DAY) + ' 23:59', _s: s, _e: e })); break; }
  }
  if (!want('FINDATES')) tables.FINDATES = [];
  for (const p of projects) { const f = fins.filter((x) => x._e <= p.cal.days[p.DD]).pop() || fins[0]; const row = tables.PROJECT.find((r) => r.proj_id === p.pid); if (f) row.last_fin_dates_id = f.fin_dates_id; }

  // ---- per-activity detail tables (row counts from the spec)
  const allTasks = projects.flatMap((p) => p.acts.map((a) => ({ p, a })));
  const nonMile = allTasks.filter((x) => x.a.dur > 0 && !x.a.loe);
  const cyc = (arr, n, fn) => { for (let i = 0; i < n; i++) fn(arr[i % arr.length], i, Math.floor(i / arr.length)); };
  // activity codes: each task takes values of global types and its own project's types, one per type
  if (want('TASKACTV')) {
    const n = need('TASKACTV'); let i = 0;
    const byType = new Map(atypes.map((t) => [t.actv_code_type_id, acodes.filter((c) => c.actv_code_type_id === t.actv_code_type_id)]));
    for (let round = 0; i < n && round < atypes.length; round++) for (const { p, a } of allTasks) {
      if (i >= n) break;
      const usable = atypes.filter((t) => !t._p || t._p === p);
      const t = usable[(round + a.i) % usable.length]; if (!t || round >= usable.length) continue;
      const vals = byType.get(t.actv_code_type_id); if (!vals.length) continue;
      const c = vals[(a.i + p.k) % vals.length];
      add('TASKACTV', { task_id: a.tid, actv_code_type_id: t.actv_code_type_id, actv_code_id: c.actv_code_id, proj_id: p.pid }); i++;
    }
    dedupe(tables, 'TASKACTV', (r) => r.task_id + '|' + r.actv_code_type_id);
    const cnt = {}; for (const r of tables.TASKACTV || []) cnt[r.actv_code_id] = (cnt[r.actv_code_id] || 0) + 1;
    for (const c of acodes) c.total_assignments = String(cnt[c.actv_code_id] || 0);
  }
  const docs = [];
  if (want('DOCUMENT')) cyc(projects, need('DOCUMENT'), (p, i, k) => {
    const cat = tables.DOCCATG ? tables.DOCCATG[i % tables.DOCCATG.length] : null;
    const nm = (cat ? cat.doc_catg_name : 'Project record') + ' - ' + R.pick(p.theme.places) + ' ' + (k + 1);
    docs.push(add('DOCUMENT', { doc_id: nid('DOCUMENT', 40000), proj_id: p.pid, doc_seq_num: String(k * 10), deliv_flag: E('DOCUMENT', 'deliv_flag', i, 'N'), doc_name: nm, parent_doc_id: k > 0 && i % 5 === 0 ? docs.find((d) => d.proj_id === p.pid)?.doc_id || '' : '',
      doc_catg_id: cat ? cat.doc_catg_id : '', doc_status_id: tables.DOCSTAT ? tables.DOCSTAT[i % tables.DOCSTAT.length].doc_status_id : '', version_name: 'Rev ' + String.fromCharCode(65 + (i % 5)), guid: R.guid(), doc_mgmt_type: E('DOCUMENT', 'doc_mgmt_type', i, 'DM_Local'),
      author_name: person(), doc_date: isoDay(p.cal.days[p.floor] + (i % 40) * DAY) + ' 00:00', doc_short_name: p.prefix + '-DOC-' + pad(k + 1), public_loc: 'https://records.example.org/' + p.prefix.toLowerCase() + '/' + (k + 1), private_loc: 'D:\\ProjectRecords\\' + p.prefix + '\\' + (k + 1),
      doc_content: '<HTML><BODY>Controlled copy held by document control for ' + p.prefix + '.</BODY></HTML>' }));
  });
  if (want('TASKDOC')) { const seen = new Set(); let i = 0; for (let k = 0; i < need('TASKDOC') && k < 40; k++) for (const { p, a } of allTasks) { if (i >= need('TASKDOC')) break; const pd = docs.filter((d) => d.proj_id === p.pid); if (!pd.length) continue; const d = pd[(a.i + k * 3) % pd.length]; const key = a.tid + '|' + d.doc_id; if (seen.has(key)) continue; seen.add(key); add('TASKDOC', { taskdoc_id: nid('TASKDOC', 42000), doc_id: d.doc_id, proj_id: p.pid, wbs_id: a.wbs.id, task_id: a.tid, wp_flag: E('TASKDOC', 'wp_flag', i, 'N') }); i++; } }
  const memoBody = (p, a) => '<HTML><BODY><P>' + R.pick(['Confirm access with the', 'Coordinate isolation with the', 'Agree the inspection slot with the', 'Brief the night shift on the', 'Check lifting plan against the']) + ' ' + R.pick(p.theme.crafts).toLowerCase() + ' before ' + a.name.toLowerCase() + '.</P></BODY></HTML>';
  if (want('TASKMEMO')) cyc(allTasks, need('TASKMEMO'), ({ p, a }, i, k) => add('TASKMEMO', { memo_id: nid('TASKMEMO', 45000), task_id: a.tid, memo_type_id: mts[(i + k) % mts.length].memo_type_id, proj_id: p.pid, task_memo: memoBody(p, a) }));
  dedupe(tables, 'TASKMEMO', (r) => r.task_id + '|' + r.memo_type_id);
  if (want('WBSMEMO')) { const ws = projects.flatMap((p) => p.wbs.map((w) => ({ p, w }))); cyc(ws, need('WBSMEMO'), ({ p, w }, i, k) => add('WBSMEMO', { wbs_memo_id: nid('WBSMEMO', 46000), proj_id: p.pid, wbs_id: w.id, memo_type_id: mts[(i + k) % mts.length].memo_type_id, wbs_memo: '<HTML><BODY>Scope of ' + w.name.toLowerCase() + ' agreed at the stage review.</BODY></HTML>' })); dedupe(tables, 'WBSMEMO', (r) => r.wbs_id + '|' + r.memo_type_id); }
  if (want('TASKPROC')) cyc(nonMile, need('TASKPROC'), ({ p, a }, i, k) => {
    const steps = ['Prepare', 'Inspect', 'Execute', 'Test', 'Record'];
    const done = a.st === 'C' || (a.st === 'A' && k === 0);
    add('TASKPROC', { proc_id: nid('TASKPROC', 47000), task_id: a.tid, proj_id: p.pid, seq_num: String(k * 10), complete_flag: done ? 'Y' : 'N', proc_name: steps[k % 5] + ' - ' + a.name.split(' - ')[0].toLowerCase() + (k >= 5 ? ' ' + k : ''), proc_descr: '<HTML><BODY>Step ' + (k + 1) + ' of the work method.</BODY></HTML>', proc_wt: String(1 + (k % 3)), complete_pct: done ? '100' : '0' });
  });
  if (want('TASKNOTE')) for (const { p, a } of allTasks.slice(0, Math.max(need('TASKNOTE'), 0))) add('TASKNOTE', { task_id: a.tid, proj_id: p.pid, task_notes: '<HTML><BODY>Owner: ' + person() + '. Hold point before close-out.</BODY></HTML>' });
  if (want('TASKFDBK')) for (const { p, a } of allTasks.slice(0, Math.max(need('TASKFDBK'), 0))) add('TASKFDBK', { task_id: a.tid, proj_id: p.pid, task_fdbk: '<HTML><BODY>Crew reports ' + R.pick(['good progress', 'access delays at shift start', 'materials on site', 'awaiting inspection', 'rework on one bay']) + '.</BODY></HTML>' });
  // period actuals: one row per (started task / assignment, period with actual work)
  if (want('TASKFIN') || want('TRSRCFIN')) {
    const per = (p, a) => { const sp = spanOf(p, a); return sp ? fins.filter((f) => f._s < sp[1] && f._e > sp[0]) : []; };
    const tf = []; for (const { p, a } of allTasks) for (const f of per(p, a)) tf.push({ p, a, f });
    if (want('TASKFIN')) for (const { p, a, f } of tf) add('TASKFIN', { fin_dates_id: f.fin_dates_id, task_id: a.tid, proj_id: p.pid, act_work_qty: String(a.dur2 * p.cal.hpd), act_equip_qty: '0', act_work_cost: String(a.dur2 * p.cal.hpd * 60), act_equip_cost: '0', act_mat_cost: '0', act_expense_cost: '0', bcwp: String(a.dur2 * 480), bcws: String(a.dur2 * 480), perfm_work_qty: String(a.dur2 * p.cal.hpd), sched_work_qty: String(a.dur2 * p.cal.hpd) });
    if (want('TRSRCFIN')) for (const r of tables.TASKRSRC || []) for (const f of per(r._p, r._a)) add('TRSRCFIN', { fin_dates_id: f.fin_dates_id, taskrsrc_id: r.taskrsrc_id, task_id: r.task_id, proj_id: r.proj_id, act_qty: String(r._actH), act_cost: String(r._actH * r._cost) });
  }
  if (want('PROJCOST')) cyc(nonMile, need('PROJCOST'), ({ p, a }, i, k) => {
    const ct = tables.COSTTYPE ? tables.COSTTYPE[i % tables.COSTTYPE.length] : null, q = 1 + (i % 6), price = 150 + (i * 37) % 900, tc = q * price, ac = a.st === 'C' ? tc : a.st === 'A' ? Math.round(tc / 2) : 0;
    add('PROJCOST', { cost_item_id: nid('PROJCOST', 48000), proj_id: p.pid, task_id: a.tid, cost_type_id: ct ? ct.cost_type_id : '', acct_id: tables.ACCOUNT ? tables.ACCOUNT[i % tables.ACCOUNT.length].acct_id : '', cost_name: (ct ? ct.cost_type : 'Expense') + ' for ' + a.name.split(' - ')[0].toLowerCase() + (k ? ' ' + (k + 1) : ''), cost_descr: '<HTML><BODY>Quoted by ' + R.pick(VENDORS) + '.</BODY></HTML>',
      cost_load_type: E('PROJCOST', 'cost_load_type', i, 'CL_Uniform'), auto_compute_act_flag: E('PROJCOST', 'auto_compute_act_flag', i, 'Y'), target_qty: String(q), cost_per_qty: String(price), target_cost: String(tc), act_cost: String(ac), remain_cost: String(tc - ac), vendor_name: R.pick(VENDORS), qty_name: R.pick(['each', 'day', 'tonne', 'm3', 'lot']) });
  });
  if (want('WBSBUDG')) { const ws = projects.flatMap((p) => p.wbs.map((w) => ({ p, w }))); cyc(ws, need('WBSBUDG'), ({ p, w }, i, k) => add('WBSBUDG', { wbs_budg_id: nid('WBSBUDG', 49000), wbs_id: w.id, proj_id: p.pid, start_date: isoDay(p.cal.days[p.floor] + k * 30 * DAY) + ' 00:00', spend_cost: String(25000 + (i * 1337) % 250000), benefit_cost: String((i * 911) % 50000) })); }
  if (want('WBSSTEP')) { const ws = projects.flatMap((p) => p.wbs.filter((w) => w.depth > 0).map((w) => ({ p, w }))); cyc(ws.length ? ws : projects.map((p) => ({ p, w: p.wbs[0] })), need('WBSSTEP'), ({ p, w }, i, k) => add('WBSSTEP', { wbs_step_id: nid('WBSSTEP', 49500), proj_id: p.pid, wbs_id: w.id, seq_num: String(k * 10), step_name: ['Design freeze', 'Materials on site', 'Works complete', 'Inspection passed', 'Records filed'][k % 5] + (k >= 5 ? ' ' + k : ''), step_wt: String(1 + (k % 4)), complete_flag: E('WBSSTEP', 'complete_flag', i, 'N') })); }
  if (want('WBSRSRC_QTY')) { const n = need('WBSRSRC_QTY'); for (let i = 0; i < n; i++) { const wk = minStart + (i % 26) * 7 * DAY; add('WBSRSRC_QTY', { wbsrsrc_id: String(52000 + Math.floor(i / 26)), week_start: isoDay(wk) + ' 00:00', month_start: isoDay(Date.UTC(new Date(wk).getUTCFullYear(), new Date(wk).getUTCMonth(), 1)) + ' 00:00', qty: String(8 * (1 + (i % 5))) }); } }
  if (want('PROJFUND')) cyc(projects, need('PROJFUND'), (p, i) => add('PROJFUND', { proj_fund_id: nid('PROJFUND', 53000), proj_id: p.pid, fund_id: tables.FUNDSRC ? tables.FUNDSRC[i % tables.FUNDSRC.length].fund_id : '', fund_cost: String(1500000 + i * 250000), fund_wt: String(50) }));
  if (want('BUDGCHNG')) cyc(projects, need('BUDGCHNG'), (p, i) => add('BUDGCHNG', { budg_chng_id: nid('BUDGCHNG', 53500), proj_id: p.pid, wbs_id: p.wbs[Math.min(1, p.wbs.length - 1)].id, chng_short_name: 'BC-' + pad(i + 1), chng_date: startStamp(p.cal, p.DD), chng_by_name: person(), chng_descr: '<HTML><BODY>Scope transfer agreed at the change board.</BODY></HTML>', chng_cost: String(12000 + i * 4500), status_code: E('BUDGCHNG', 'status_code', i, 'BC_Pending') }));
  const thrs = [];
  if (want('PROJTHRS')) cyc(projects, need('PROJTHRS'), (p, i) => { const tp = tparms[i % Math.max(1, tparms.length)]; thrs.push(add('PROJTHRS', { thresh_id: nid('PROJTHRS', 54000), proj_id: p.pid, wbs_id: p.wbs[0].id, obs_id: obs[0].obs_id, thresh_parm_id: tp ? tp.thresh_parm_id : '', thresh_type: (codes('PROJTHRS', 'thresh_type') || ['TM_Task'])[i % (codes('PROJTHRS', 'thresh_type') || ['TM_Task']).length], status_code: E('PROJTHRS', 'status_code', i, 'TS_Enable'), priority_type: E('PROJTHRS', 'priority_type', i, 'PT_Normal'), lo_parm_value: '-40', hi_parm_value: '0', window_start: startStamp(p.cal, p.floor), window_end: stampAt(p.cal.days[p.fin.PF - 1], p.cal.endHH), _p: p, _tp: tp })); });
  if (want('PROJISSU')) cyc(allTasks.filter((x) => x.a.dur > 0), need('PROJISSU'), ({ p, a }, i) => {
    const th = thrs.find((t) => t._p === p) || null;
    add('PROJISSU', { issue_id: nid('PROJISSU', 55000), proj_id: p.pid, wbs_id: a.wbs.id, obs_id: obs[i % obs.length].obs_id, task_id: a.tid, rsrc_id: a.prim ? a.prim.rsrc_id : '', thresh_id: th && i % 2 === 0 ? th.thresh_id : '', thresh_parm_id: th && i % 2 === 0 && th._tp ? th._tp.thresh_parm_id : '',
      issue_name: R.pick(['Late delivery of', 'Access refused for', 'Design query on', 'Resource clash on', 'Inspection failed for']) + ' ' + a.name.split(' - ')[0].toLowerCase(), issue_notes: '<HTML><BODY>Raised at the weekly progress meeting.</BODY></HTML>',
      priority_type: E('PROJISSU', 'priority_type', i, 'PT_Normal'), status_code: E('PROJISSU', 'status_code', i, 'IS_Open'), add_by_name: person(), add_date: startStamp(p.cal, p.DD), resolv_date: i % 3 === 0 ? startStamp(p.cal, p.DD + 5) : '', issue_value: String(-8 * (1 + (i % 5))), lo_parm_value: '-40', hi_parm_value: '0' });
  });
  const risks = [];
  if (want('PROJRISK')) cyc(projects, need('PROJRISK'), (p, i, k) => {
    const rt = tables.RISKTYPE ? tables.RISKTYPE[i % tables.RISKTYPE.length] : null;
    risks.push(add('PROJRISK', { risk_id: nid('PROJRISK', 56000), proj_id: p.pid, risk_type_id: rt ? rt.risk_type_id : '', rsrc_id: rsrcs[i % rsrcs.length].rsrc_id, risk_code: p.prefix + '-R' + pad(k + 1), risk_name: (rt ? rt.risk_type : 'Delivery') + ' affecting ' + R.pick(p.theme.places).toLowerCase(),
      risk_desc: '<HTML><BODY>Could delay the follow-on trades by up to two weeks.</BODY></HTML>', risk_cause: '<HTML><BODY>Limited information at tender stage.</BODY></HTML>', risk_effect: '<HTML><BODY>Programme and cost growth.</BODY></HTML>', notes: '<HTML><BODY>Reviewed monthly by the risk owner.</BODY></HTML>',
      status_code: E('PROJRISK', 'status_code', i, 'RS_Open'), risk_to_type: E('PROJRISK', 'risk_to_type', i, 'RT_Threat'), response_type: E('PROJRISK', 'response_type', i, 'RP_Reduce'), response_text: '<HTML><BODY>Early survey and a second supplier.</BODY></HTML>',
      pre_rsp_prblty: String(2 + (i % 3)), pre_rsp_schd_prblty: String(2 + (i % 3)), pre_rsp_cost_prblty: String(1 + (i % 4)), post_rsp_prblty: String(1 + (i % 2)), post_rsp_schd_prblty: String(1 + (i % 2)), post_rsp_cost_prblty: String(1 + (i % 2)), _p: p }));
  });
  if (want('TASKRISK')) { const seen = new Set(); let i = 0; for (let k = 0; i < need('TASKRISK') && k < 60; k++) for (const r of risks) { if (i >= need('TASKRISK')) break; const ts = r._p.acts.filter((a) => a.dur > 0); const a = ts[(k * 5 + i) % ts.length]; const key = r.risk_id + '|' + a.tid; if (seen.has(key)) continue; seen.add(key); add('TASKRISK', { risk_id: r.risk_id, task_id: a.tid, proj_id: r._p.pid }); i++; } }
  // UDF values: one per (row, udf type) of the type's table
  if (want('UDFVALUE')) {
    const n = need('UDFVALUE'), seen = new Set(); let i = 0;
    const rowsOf = (t) => t === 'PROJECT' ? projects.map((p) => [p.pid, p.pid]) : t === 'PROJWBS' ? wbsRows.map((w) => [w.wbs_id, w.proj_id]) : t === 'TASK' ? taskRows.map((r) => [r.task_id, r.proj_id]) : t === 'PROJISSU' ? (tables.PROJISSU || []).map((r) => [r.issue_id, r.proj_id]) : [];
    for (let k = 0; i < n && k < 200; k++) for (const u of udfTypes) {
      if (i >= n) break;
      const rs = rowsOf(u.table_name); if (!rs.length) continue;
      const [fk, pid] = rs[(k * 3 + udfTypes.indexOf(u)) % rs.length], key = u.udf_type_id + '|' + fk; if (seen.has(key)) continue; seen.add(key);
      const ty = u.logical_data_type, row = { udf_type_id: u.udf_type_id, fk_id: fk, proj_id: pid, udf_date: '', udf_number: '', udf_text: '' };
      if (ty === 'FT_TEXT') row.udf_text = 'PKG-' + (100 + i); else if (ty === 'FT_STATICTYPE') row.udf_text = ['Green', 'Blue', 'Red'][i % 3]; else if (ty === 'FT_START_DATE' || ty === 'FT_END_DATE') row.udf_date = isoDay(minStart + (i % 300) * DAY) + ' 00:00'; else row.udf_number = ty === 'FT_INT' ? String(4 + (i % 12)) : (1234.5 + i * 17.25).toFixed(2);
      add('UDFVALUE', row); i++;
    }
  }

  // ---- calendar rows
  for (const c of cals) add('CALENDAR', { clndr_id: c.id, clndr_name: c.name, clndr_type: c.type, proj_id: c.projId || '', base_clndr_id: c.base && c.base !== c.id ? c.base : '', default_flag: c.dflt ? 'Y' : 'N', rsrc_private: c.priv ? 'Y' : 'N',
    day_hr_cnt: String(c.hpd), week_hr_cnt: String(c.hpd * c.week.filter((w) => w.length).length), month_hr_cnt: String(Math.round(c.hpd * c.week.filter((w) => w.length).length * 52 / 12)), year_hr_cnt: String(c.hpd * c.week.filter((w) => w.length).length * 52), last_chng_date: '2025-12-01 09:00', clndr_data: clndrData(c) });

  // ---- assemble: the spec's tables, the spec's fields (only real P6 columns), coverage of the enum codes
  const px = { header: { raw: ['ERMHDR', spec.slot === 'p6-13' ? '25.12' : '24.12', '2026-11-15', 'Project', 'solvarium-demo', 'solvarium-demo', 'Solvarium Demo Library', 'Project Management', 'USD'].join('\t') }, tables: {} };
  for (const t of TABLE_ORDER) {
    if (!ST[t]) continue;
    const rows = tables[t] || [];
    const extraCols = (ESSENTIAL[t] || []).filter((f) => !ST[t].fields.includes(f) && ctx.union[t] && ctx.union[t].has(f) && rows.some((r) => has(r[f])));
    const fields = orderFields(t, [...ST[t].fields, ...extraCols].filter((f) => ctx.union[t] && ctx.union[t].has(f)));
    cover(spec, t, rows);
    px.tables[t] = { fields, rows: rows.map((r) => { const o = {}; for (const f of fields) o[f] = r[f] == null ? '' : String(r[f]); return o; }) };
  }
  for (const t of Object.keys(ST)) if (!px.tables[t]) throw new Error(spec.slot + ': table ' + t + ' has no builder');
  const scrubbed = scrub(px, ctx.forbidStrings);
  const model = projects.map((p) => ({ pid: p.pid, short: p.short, cal: p.cal.id, DD: startStamp(p.cal, p.DD), acts: p.acts.map((a) => ({ code: a.code, type: a.type, ES: p.fin.ES[a.i], EF: p.fin.EF[a.i], start: a.row.early_start_date, finish: a.row.early_end_date })) }));
  return { text: writeXER(px), px, model, scrubbed };
}

// target_crv / remain_crv / actual_crv: ASSUMED layout (no vendor sample read); 21 points of the curve, calendar-blob grammar
function curveBlob(c) { return '(0||Curve()(' + Array.from({ length: 21 }, (_, k) => '(0||' + k + '(PctUsage|' + c['pct_usage_' + k] + ')())').join('') + '))'; }
function under(p, w, top) { for (let x = w; x; x = x.parent == null ? null : p.wbs[x.parent]) if (x === top) return true; return false; }
function dedupe(tables, t, key) { if (!tables[t]) return; const s = new Set(); tables[t] = tables[t].filter((r) => { const k = key(r); if (s.has(k)) return false; s.add(k); return true; }); }

// progress and constraint columns written even when the slot's original left them empty (our progress can differ from it)
const ESSENTIAL = { TASK: ['act_start_date', 'act_end_date', 'restart_date', 'reend_date', 'remain_drtn_hr_cnt', 'phys_complete_pct', 'cstr_type', 'cstr_date'], TASKRSRC: ['act_start_date', 'act_end_date', 'act_reg_qty', 'act_reg_cost', 'remain_qty', 'remain_cost'] };
// P6 export order (parents before children)
export const TABLE_ORDER = ['CURRTYPE', 'FINTMPL', 'FINDATES', 'FUNDSRC', 'OBS', 'DOCCATG', 'DOCSTAT', 'MEMOTYPE', 'COSTTYPE', 'RISKTYPE', 'THRSPARM', 'RSRCCURVDATA', 'PCATTYPE', 'RCATTYPE', 'ROLES', 'UDFTYPE', 'ACCOUNT',
  'PCATVAL', 'ROLERATE', 'ROLELIMIT', 'RCATVAL', 'PROJECT', 'CALENDAR', 'APPLYACTOPTIONS', 'PROJPCAT', 'SCHEDOPTIONS', 'PROJWBS', 'PROJFUND', 'BUDGCHNG', 'WBSBUDG', 'WBSMEMO', 'WBSSTEP', 'PROJTHRS',
  'RSRC', 'RSRCRATE', 'RSRCRCAT', 'RSRCROLE', 'ACTVTYPE', 'ACTVCODE', 'TASK', 'DOCUMENT', 'PROJRISK', 'PROJISSU', 'TASKPRED', 'TASKRSRC', 'TASKACTV', 'TASKMEMO', 'TASKPROC', 'TASKDOC', 'TASKNOTE',
  'TASKFDBK', 'TASKFIN', 'TRSRCFIN', 'TASKRISK', 'PROJCOST', 'WBSRSRC_QTY', 'UDFVALUE'];
const PK = { TASK: 'task_id', PROJECT: 'proj_id', PROJWBS: 'wbs_id', CALENDAR: 'clndr_id', RSRC: 'rsrc_id', TASKPRED: 'task_pred_id', TASKRSRC: 'taskrsrc_id' };
function orderFields(t, fields) { const pk = PK[t] || fields.find((f) => f.endsWith('_id')); return pk && fields.includes(pk) ? [pk, ...fields.filter((f) => f !== pk)] : fields; }

// enum fields whose codes carry scheduling meaning: never re-coded by the coverage pass (the builder must already use every code)
const SEMANTIC = new Set(['TASK.task_type', 'TASK.status_code', 'TASK.cstr_type', 'TASK.driving_path_flag', 'TASKPRED.pred_type', 'CALENDAR.clndr_type', 'CALENDAR.default_flag', 'CALENDAR.rsrc_private', 'PROJWBS.proj_node_flag',
  'ACTVTYPE.actv_code_type_scope', 'UDFTYPE.logical_data_type', 'TASKRSRC.cost_per_qty_source_type', 'PROJTHRS.thresh_type', 'THRSPARM.thresh_parm_type', 'PROJECT.export_flag', 'PROJECT.project_flag', 'SCHEDOPTIONS.sched_retained_logic']);
function cover(spec, t, rows) {
  const en = (spec.tables[t] && spec.tables[t].enums) || {};
  for (const [f, list] of Object.entries(en)) {
    const present = new Set(rows.map((r) => r[f]).filter(has));
    const missing = list.filter((c) => !present.has(c));
    if (!missing.length) continue;
    if (SEMANTIC.has(t + '.' + f)) throw new Error(spec.slot + ': ' + t + '.' + f + ' never uses ' + missing.join(', '));
    // re-code rows that hold the most frequent code, keeping one row of every code already used
    for (const c of missing) {
      const cnt = {}; for (const r of rows) if (has(r[f])) cnt[r[f]] = (cnt[r[f]] || 0) + 1;
      const top = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      const r = rows.filter((x) => has(x[f]) && !list.includes(x[f])).pop() || (top != null && cnt[top] > 1 ? rows.filter((x) => x[f] === top).pop() : rows.find((x) => !has(x[f])));
      if (!r) throw new Error(spec.slot + ': ' + t + '.' + f + ' has no row left for ' + c);
      r[f] = c;
    }
  }
}
// T4: a text cell whose normalised hash is a vendor string gets a deterministic qualifier (by field kind); the same text always gets
// the same replacement. Hashes on demos/spec-allow.json (generic strings the app itself writes) are not forbidden.
const QUAL = { wbs_name: [' works', ' package', ' scope'], role_name: [' (site team)', ' (contract)', ' - senior'], rsrc_title_name: [' (site team)', ' (contract)', ' - senior'], '': [' (alt)', ' - variant', ' (local)', ' - rev 2'] };
function scrub(px, forbid) {
  const maps = new Map(); let n = 0;
  const bad = (s) => { const v = normaliseString(s); return v.length >= 6 && !/^[\d\s.,:;+\-/]*$/.test(v) && forbid.has(sha256(v)); };
  const fix = (s, field) => {
    const q = QUAL[field] || QUAL[''], m = maps.get(q) || maps.set(q, new Map()).get(q);
    if (m.has(s)) return m.get(s);
    let out = s; for (let k = 0; bad(out) && k < 50; k++) out = s + q[k % q.length] + (k >= q.length ? ' ' + k : '');
    m.set(s, out); return out;
  };
  const texts = new Set(xerFile(px).strings.map(String)); // which cells count as text: the same rule the fingerprint uses
  for (const t of Object.values(px.tables)) for (const r of t.rows) for (const k of t.fields) { const v = r[k]; if (v && texts.has(v) && bad(v)) { r[k] = fix(v, k); n++; } }
  return n;
}

// ------------------------------------------------------------------ T3: coverage of a generated file against its slot spec
export function checkCoverage(spec, px) {
  const gaps = [];
  for (const [t, s] of Object.entries(spec.tables)) {
    const g = px.tables[t];
    if (!g) { gaps.push(t + ': table missing'); continue; }
    if (g.rows.length < s.rows) gaps.push(t + ': ' + g.rows.length + ' rows < ' + s.rows);
    for (const f of s.fields) if (!g.rows.some((r) => has(r[f]))) gaps.push(t + '.' + f + ': no value');
    for (const [f, list] of Object.entries(s.enums || {})) { const got = new Set(g.rows.map((r) => r[f])); for (const c of list) if (!got.has(c)) gaps.push(t + '.' + f + ': code ' + c + ' unused'); }
  }
  return gaps;
}

