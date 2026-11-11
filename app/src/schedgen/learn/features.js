// SchedGen features: one project (any format the app reads, as an engine project) -> the counts and samples the pattern library learns from.
// Pure; the engine solves the project once (CPM) for the network metrics. Names leave this module only as classifier training pairs; a features
// record holds types, numbers and Spider vocabulary (table, field and command names), never activity, resource or project names.
//
// Contract
//   roleOf(name)                                -> knowledge.js ROLES id of a resource name, or 'OTH'
//   spiderPatterns(json)                        -> { tables: { key: rows }, cols: { key: [field] }, layoutCols: { code: n }, layoutTags: { tag: n },
//                                                    scriptCmds: { CMD: n }, scripts, triggers, formulas, byFormula, userFieldTypes: { Type: n }, filters, reports }
//   extractFeatures({ project, spider, industry, cls, siblings: { opt, pes, exp }, versions: [project] })
//     -> { industry, acts: [{ type, conf, dur, vol, unit, crew: { ROLE: n }, cost }], names: [[name, type]], succ: [[typeA, typeB, linkType, lag]],
//          net: { n, linksPerAct, fsShare, lagShare, critShare, floatRatio, smooth, wbsDepth }, cal: '6x10', tp: [[type, o/ml, p/ml]],
//          progress: { ratio: [actual/planned], slip: [wd], curve: [[time fraction, done fraction]] }, spider: spiderPatterns | null }
import { solveCPM } from '../../engine/engine.js';
import { ROLES, industryOf } from '../knowledge.js';
import { classify, tokens } from './classify.js';

const SYN = { grader: 'GRD', bulldozer: 'DOZ', bulldoser: 'DOZ', dozer: 'DOZ', scraper: 'DOZ', excavator: 'EXC', digger: 'EXC', truck: 'TRK', tipper: 'TRK', roller: 'ROL', compactor: 'ROL',
  paver: 'PAV', distributor: 'PAV', crane: 'CRN', worker: 'LAB', labourer: 'LAB', laborer: 'LAB', helper: 'LAB', machinist: 'OPR', operator: 'OPR', driver: 'DRV', welder: 'WEL',
  electrician: 'ELE', fitter: 'MEC', mechanic: 'MEC', carpenter: 'CAR', mason: 'MAS', bricklayer: 'MAS', painter: 'PAI', engineer: 'ENG', supervisor: 'SUP', foreman: 'SUP',
  surveyor: 'SUR', scaffolder: 'SCA', rigger: 'RIG', inspector: 'QAI', pump: 'PMP', loader: 'LHD', pipefitter: 'PFT', plumber: 'PFT', concreter: 'CON', steelfixer: 'STF', diver: 'DIV',
  vessel: 'HLV', barge: 'BAR', planner: 'PLN', technician: 'TEC', insulator: 'INS', sideboom: 'SBM', drill: 'DRL', telehandler: 'TLH' };
const ROLE_TOK = (() => { const m = new Map(Object.entries(SYN)); for (const [id, [name]] of Object.entries(ROLES)) for (const t of tokens(name)) if (!m.has(t)) m.set(t, id); return m; })();
export function roleOf(name) {
  for (const t of tokens(name)) { if (ROLE_TOK.has(t)) return ROLE_TOK.get(t); const s = t.replace(/(er|or)$/, ''); for (const [k, v] of ROLE_TOK) if (k.startsWith(s) && s.length > 4) return v; }
  return 'OTH';
}

const num = (v) => { const x = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(x) ? x : null; };
const inc = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; return o; };

export function spiderPatterns(json) {
  if (!json || typeof json !== 'object') return null;
  const tables = {}, cols = {};
  for (const [k, v] of Object.entries(json)) if (Array.isArray(v) && !/^structure_|^actionsLog$/.test(k)) { tables[k] = v.length; if (v.length) cols[k] = [...new Set(v.flatMap(r => (r && typeof r === 'object' ? Object.keys(r) : [])))].sort(); }
  const layoutCols = {}, layoutTags = {}, scriptCmds = {}, userFieldTypes = {};
  for (const l of json.layouts || []) {
    const src = String(l.Source || '');
    const c2 = /<Columns2>([\s\S]*?)<\/Columns2>/.exec(src);
    if (c2) for (const m of c2[1].matchAll(/([A-Za-z_][\w]*)\s+-?\d+\s+-?\d+/g)) inc(layoutCols, m[1]);
    for (const m of src.matchAll(/<([A-Za-z][\w]*)>/g)) inc(layoutTags, m[1]);
  }
  let triggers = 0;
  for (const s of json.scripts || []) {
    for (const m of String(s.Script || '').matchAll(/\b([A-Z][a-z]+(?:[A-Z][a-z0-9]*)+)\s*\(/g)) inc(scriptCmds, m[1].toUpperCase()); // Spider commands are CamelCase (ProjCalcSched)
    for (const [k, v] of Object.entries(s)) if (/^f_(Exec|Calc|Apply)/.test(k) && v === 'Yes') triggers++;
  }
  for (const u of json.userFields || []) inc(userFieldTypes, String(u.Type || 'Text').slice(0, 20));
  const byFormula = [...(json.costs || []), ...(json.userFields || [])].filter(r => r.ByFormula === 'Yes').length;
  return { tables, cols, layoutCols, layoutTags, scriptCmds, scripts: (json.scripts || []).length, triggers, formulas: (json.formulas || []).length + (json.userFieldsCalc || []).length,
    byFormula, userFieldTypes, filters: (json.filters || []).length, reports: (json.reports || []).length };
}

const wdOf = (cal, s, f) => (cal && cal.idxBefore ? cal.idxBefore[Math.max(0, Math.min(f, cal.horizon + 1))] - cal.idxBefore[Math.max(0, Math.min(s, cal.horizon + 1))] : f - s);
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export function extractFeatures({ project: p, spider = null, industry = null, cls, siblings = {}, versions = [] }) {
  const acts = (p.activities || []).filter(a => a.kind !== 'WBS');
  const roles = new Map((p.resources || []).map(r => [r.id, roleOf(r.name || r.id)]));
  const rate = new Map((p.resources || []).map(r => [r.id, num(r.rate) || 0]));
  const sAct = new Map(((spider && spider.activities) || []).map(r => [String(r.Code), r]));
  const typeOf = new Map(), out = [], names = [];
  for (const a of acts) {
    const c = classify(cls, a.name, a.dur);
    typeOf.set(a.id, c.type || 'UNK');
    const sp = sAct.get(a.id) || {}, vol = num(sp.VolPlan) ?? num(sp.VolSum) ?? num(sp.VolFact) ?? num(a.spider && a.spider.volPlan) ?? num(a.qty);
    const crew = {}; let cost = 0;
    for (const [rid, n] of Object.entries(a.req || {})) if (n > 0) { inc(crew, roles.get(rid) || 'OTH', n); cost += n * (rate.get(rid) || 0) * a.dur; }
    out.push({ type: c.type || 'UNK', conf: c.conf, dur: a.dur, vol: vol > 0 ? vol : null, unit: sp.Unit || (a.spider && a.spider.unit) || null, crew, cost: num(sp.CostPlan) ?? num(sp.CostTotal) ?? (cost || null) });
    if (a.name && c.type && c.type !== 'MS' && c.conf >= 0.6) names.push([a.name, c.type]);
  }
  const succ = [], ids = new Set(acts.map(a => a.id));
  let links = 0, fs = 0, lag = 0;
  for (const a of acts) for (const l of a.preds || []) {
    if (!ids.has(l.id)) continue;
    links++; if ((l.type || 'FS') === 'FS') fs++; if (l.lag) lag++;
    succ.push([typeOf.get(l.id), typeOf.get(a.id), l.type || 'FS', l.lag || 0]);
  }
  const cpm = (() => { try { const r = solveCPM(p); return r && r.ok !== false ? r : null; } catch { return null; } })();
  const real = acts.filter(a => a.dur > 0);
  const tf = cpm && cpm.TF ? real.map(a => cpm.TF[a.id]).filter(Number.isFinite) : [];
  const crit = cpm ? new Set(cpm.critical || []) : new Set();
  const cal = (p.calendars || {})[p.defaultCal] || Object.values(p.calendars || {})[0];
  const week = cal && cal.week ? cal.week.filter(Boolean).length : 7;
  const hours = Math.round(num((p.calendars || {})[p.defaultCal] && (p.calendars[p.defaultCal].hoursPerDay)) || (spider && num(((spider.calendars || [])[0] || {}).MeanWorkDay)) || 8);
  // resource smoothness: mean absolute day-to-day change of the total CPM demand, over the mean demand
  let smooth = null;
  if (cpm && cpm.ES && cpm.makespan > 1) {
    const d = new Float64Array(cpm.makespan + 1);
    for (const a of real) { const n = Object.values(a.req || {}).reduce((s, x) => s + (x > 0 ? x : 0), 0); if (!n) continue; for (let t = cpm.ES[a.id]; t < (cpm.EF ? cpm.EF[a.id] : cpm.ES[a.id] + a.dur) && t <= cpm.makespan; t++) d[t] += n; }
    let ch = 0, tot = 0; for (let t = 1; t < d.length; t++) { ch += Math.abs(d[t] - d[t - 1]); tot += d[t]; }
    smooth = tot > 0 ? ch / (tot / d.length) / d.length : null;
  }
  const depth = acts.length ? Math.max(...acts.map(a => String(a.wbs || '').split(/\s*\/\s*|\./).filter(Boolean).length)) : 0;
  // three-point spreads from scenario siblings (same activity ids)
  const tp = [];
  if (siblings.opt || siblings.pes) {
    const by = (q) => new Map(((q && q.activities) || []).map(a => [a.id, a.dur]));
    const o = by(siblings.opt), pe = by(siblings.pes), e = siblings.exp ? by(siblings.exp) : null;
    for (const a of real) { const ml = e && e.get(a.id) > 0 ? e.get(a.id) : a.dur; if (o.has(a.id) && pe.has(a.id) && ml > 0) tp.push([typeOf.get(a.id), o.get(a.id) / ml, pe.get(a.id) / ml]); }
  }
  // progress: actual vs planned working days of finished work, start slip against a baseline, and the done curve across versions
  const ratio = [], slip = [], curve = [];
  for (const v of [p, ...versions]) {
    const vc = (v.calendars || {})[v.defaultCal] || cal;
    for (const a of v.activities || []) {
      if (a.status === 'Complete' && a.actStart != null && a.actFinish != null && a.dur > 0) { const w = wdOf(vc, a.actStart, a.actFinish); if (w > 0) ratio.push(w / a.dur); }
      if (a.actStart != null && a.blStart != null) slip.push(wdOf(vc, Math.min(a.blStart, a.actStart), Math.max(a.blStart, a.actStart)) * (a.actStart >= a.blStart ? 1 : -1));
    }
  }
  const span = cpm ? cpm.makespan : 0;
  for (const v of versions) if (span > 0 && v.dataDate > 0) { const w = (v.activities || []).filter(a => a.dur > 0); if (w.length) curve.push([Math.min(2, v.dataDate / span), w.filter(a => a.status === 'Complete').length / w.length]); }
  return {
    industry: industry || industryOf((p.name || '') + ' ' + acts.slice(0, 60).map(a => a.name).join(' ')),
    acts: out, names, succ,
    net: { n: acts.length, linksPerAct: acts.length ? links / acts.length : 0, fsShare: links ? fs / links : 1, lagShare: links ? lag / links : 0, critShare: real.length && cpm ? real.filter(a => crit.has(a.id)).length / real.length : null,
      floatRatio: tf.length && span ? median(tf) / span : null, smooth, wbsDepth: depth },
    cal: week + 'x' + hours, tp, progress: { ratio, slip, curve }, spider: spiderPatterns(spider),
  };
}
