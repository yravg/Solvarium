// F15 Links: one row per link with its full attribute set, link edits, the driving flag from the CPM on screen, cycle refusal with the path,
// broken dependencies of progressed work. Pure.
//
// A link lives on its successor: a.preds (scheduled) or a.predsOff (Use in scheduling = No: kept, shown dotted, skipped by CPM and levelling).
// Attributes (Spider names in brackets; on a Spider project the source row is the record, on a day-grid project the pred object):
//   type FS | SS | FF | SF [TypeSF]; lagType Time | Volume [LagType]; lagVal [Lag] in lagUnit Hour | Day | % of volume | Unit of volume [LagUnit];
//   lagCal [Calen] (default: the predecessor's calendar); kind Mandatory | Discretionary | External | Temporary [f_LinkKind]; strict [f_Strict];
//   double { lagType, lagVal, lagUnit, cal } [f_Double, f_LagType2, f_Lag2, f_LagUnit2, f_Calen2] - a second relationship of the same type whose
//   lag refers to the SUCCESSOR; on the Spider profile it merges with the first into ONE constraint (successor start >= predecessor anchor + lag 1 - lag 2, analysis/parity/network.js); the day-grid path keeps the later-date-wins max rule.
// Lag hours: Hour as is; Day x mean work day of the lag calendar; % of volume x duration of the reference activity; Unit of volume / (volume /
// duration) of the reference activity. Reference activity: the predecessor for FS and SS, the successor for FF and SF (the rule the minute CPM
// uses and the 1 km road export verifies 17 / 17; the PRD table names the successor for FS: recorded as an open question, not followed).
// The day grid holds round(max(lag hours, second lag hours) / mean work day of the lag calendar) working days (the Spider importer's rule).
import { actRowOf, cloneSrc, hpdOf, TYPE_TO_SPIDER, SPIDER_TO_TYPE } from './c02common.ts';
import { hpdFor } from './activityTypes.ts';
import { interrupterLinkError } from './interruptions.js';

export const KINDS = ['Mandatory', 'Discretionary', 'External', 'Temporary'];
export const keyOf = (pred?: any, succ?: any, type?: any) => pred + '>' + succ + ':' + (type || 'FS');
const n = (v?: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r6 = (x?: any) => String(+(+x).toFixed(6));
const byId = (project?: any) => new Map(project.activities.map((a?: any) => [a.id, a]));

function srcRow(src?: any, pred?: any, succ?: any, type?: any) {
  return (src.links || []).find((l?: any) => String(l.PredCode) === pred && String(l.SuccCode) === succ && (SPIDER_TO_TYPE[String(l.TypeSF)] || 'FS') === (type || 'FS') && String(l.f_ResourLink) !== 'Yes') || null;
}
// the attribute set of one link
function attrsOf(project?: any, p?: any, succ?: any, use?: any) {
  const src = project.spiderSource, map = byId(project), pa = map.get(p.id);
  const row = src ? srcRow(src, p.id, succ.id, p.type) : null;
  if (row) {
    const unit = String(row.LagUnit || 'Hour'), lagType = String(row.LagType || 'Time');
    return {
      lagType: /volume/i.test(unit) ? 'Volume' : lagType, lagVal: n(row.Lag), lagUnit: unit, lagCal: String(row.Calen || ''), kind: String(row.f_LinkKind || 'Mandatory'),
      strict: String(row.f_Strict) === 'Yes', notes: String(row.Notes || ''), resource: String(row.f_ResourLink) === 'Yes',
      double: String(row.f_Double) === 'Yes' ? { lagType: String(row.f_LagType2 || 'Time'), lagVal: n(row.f_Lag2), lagUnit: String(row.f_LagUnit2 || 'Hour'), cal: String(row.f_Calen2 || '') } : null,
    };
  }
  const sp = p.spider || {};
  return {
    lagType: p.lagType || (sp.lagType === 'Volume' ? 'Volume' : 'Time'), lagVal: p.lagVal != null ? p.lagVal : sp.lagUnit && sp.lag != null ? sp.lag : (p.lag || 0),
    lagUnit: p.lagUnit || (sp.lagUnit || 'Day'), lagCal: p.lagCal || (pa && (pa as any).cal) || project.defaultCal, kind: p.kind || 'Mandatory', strict: !!p.strict, notes: p.notes || '', resource: false,
    double: p.double || null,
  };
}
// hours of a lag (value, unit, type) on the link `pred -> succ` of `type`
export function lagHours(project: any, { lagType, lagVal, lagUnit, lagCal }: any, predId?: any, succId?: any, type?: any, { second = false }: any = {}) {
  const map = byId(project), v = n(lagVal);
  if (!v) return 0;
  const vol = lagType === 'Volume' || /volume/i.test(lagUnit || '');
  if (!vol) return /^day$/i.test(lagUnit || '') ? v * hpdLag(project, lagCal || ((map.get(predId) || {}) as any).cal) : v;
  const ref = map.get(second || type === 'FF' || type === 'SF' ? succId : predId);
  if (!ref) return 0;
  const row = project.spiderSource ? actRowOf(project.spiderSource, (ref as any).id) : null;
  const hours = refHours(project, ref), volume = row ? n(row.VolPlan) : (ref as any).vol && n((ref as any).vol.plan) > 0 ? n((ref as any).vol.plan) : hours; // a day-grid activity without a volume: its hours
  if (/^%/.test(lagUnit || '')) return hours * v / 100;
  return volume > 0 && hours > 0 ? v / (volume / hours) : 0;
}
// a reference activity's duration in hours (the Spider DurPlan when there is one: the exact, fractional value)
function refHours(project?: any, a?: any) {
  const row = project.spiderSource ? actRowOf(project.spiderSource, a.id) : null;
  if (row && n(row.DurPlan) > 0) return n(row.DurPlan);
  return a.durH > 0 ? a.durH : a.dur * hpdFor(project, a.cal);
}
const hpdLag = (project?: any, cal?: any) => (project.spiderSource ? hpdOf(project.spiderSource, cal || project.defaultCal) : hpdFor(project, cal));
export function dayLag(project?: any, attrs?: any, predId?: any, succId?: any, type?: any) {
  const h1 = lagHours(project, attrs, predId, succId, type), h2 = attrs.double ? lagHours(project, { ...attrs.double, lagCal: attrs.double.cal || attrs.lagCal }, predId, succId, type, { second: true }) : -Infinity;
  const map = byId(project), pa = map.get(predId);
  const vol = attrs.lagType === 'Volume' || /volume/i.test(attrs.lagUnit || '');
  const cal = attrs.lagCal || (vol ? ((map.get(type === 'FF' || type === 'SF' ? succId : predId) || {}) as any).cal : pa && (pa as any).cal);
  return Math.round(Math.max(h1, h2) / hpdLag(project, cal));
}

// every link of the project: [{ key, pred, succ, type, lag (day grid), use, lagType, lagVal, lagUnit, lagCal, kind, strict, double, resource, hours, hours2 }]
export function linkList(project?: any) {
  const out: any[] = [];
  for (const a of project.activities) {
    for (const [list, use] of [[a.preds || [], true], [a.predsOff || [], false]]) {
      for (const p of list) {
        const at = attrsOf(project, p, a, use);
        out.push({ key: keyOf(p.id, a.id, p.type), pred: p.id, succ: a.id, type: p.type || 'FS', lag: p.lag || 0, use, ...at,
          hours: lagHours(project, at, p.id, a.id, p.type || 'FS'), hours2: at.double ? lagHours(project, { ...at.double, lagCal: at.double.cal || at.lagCal }, p.id, a.id, p.type || 'FS', { second: true }) : null });
      }
    }
  }
  return out;
}

// F15 Columns chooser and CSV: the column keys of the links table in order, and the table as { cols: [label], rows: [[cell]] } for a chosen subset
export const LINK_COLS = ['n', 'pred', 'succ', 'type', 'lag', 'unit', 'lt', 'h', 'cal', 'strict', 'use', 'kind', 'drv', 'dbl', 'start', 'broken', 'notes', 'index', 'primary', 'resdep', 'switch', 'ident', 'lt2', 'lag2', 'unit2', 'cal2'];
const yn = (b?: any) => (b ? 'Yes' : 'No');
const CELL = { n: (r?: any) => r.n, pred: (r?: any) => r.pred, succ: (r?: any) => r.succ, type: (r?: any) => r.type, lag: (r?: any) => r.lagVal, unit: (r?: any) => r.lagUnit, lt: (r?: any) => r.lagType, h: (r?: any) => r.hours, cal: (r?: any) => r.lagCal || '',
  strict: (r?: any) => yn(r.strict), use: (r?: any) => yn(r.use), kind: (r?: any) => r.kind, drv: (r?: any) => (r.use ? yn(r.driving) : ''), dbl: (r?: any) => yn(!!r.double), start: (r?: any) => (r.start == null ? '' : r.start), broken: (r?: any) => r.broken || '', notes: (r?: any) => r.notes || '', index: (r?: any) => (r.extra || {}).index ?? '', primary: (r?: any) => yn(!!(r.extra || {}).primary), resdep: (r?: any) => yn(!!(r.extra || {}).resDep), switch: (r?: any) => (r.extra || {}).switchState || '', ident: (r?: any) => (r.extra || {}).ident ?? '',
  lt2: (r?: any) => (r.double ? r.double.lagType || '' : ''), lag2: (r?: any) => (r.double ? r.double.lagVal : ''), unit2: (r?: any) => (r.double ? r.double.lagUnit : ''), cal2: (r?: any) => (r.double ? r.double.cal || '' : '') };
export function linkTable(rows?: any, keys?: any, labelOf?: any) {
  const order = keys.filter((k?: any) => (CELL as Record<string, any>)[k]);
  return { cols: order.map(labelOf), rows: rows.map((r?: any) => order.map((k?: any) => (CELL as Record<string, any>)[k](r))) };
}

// a path from -> ... -> to over the scheduled links (null when none): adding pred -> succ closes a cycle when succ already reaches pred
export function pathBetween(project?: any, from?: any, to?: any) {
  const succ = new Map<any, any[]>(project.activities.map((a?: any) => [a.id, []]));
  for (const a of project.activities) for (const p of a.preds || []) if (succ.has(p.id)) (succ as any).get(p.id).push(a.id);
  const prev = new Map([[from, null]]), q = [from];
  while (q.length) {
    const x = q.shift();
    if (x === to) { const path: any[] = []; for (let y = to; y != null; y = prev.get(y)) path.unshift(y); return path; }
    for (const y of succ.get(x) || []) if (!prev.has(y)) { prev.set(y, x); q.push(y); }
  }
  return null;
}
export function cycleError(project?: any, pred?: any, succ?: any) {
  if (pred === succ) return `Self link refused. ${pred} -> ${succ}: an activity cannot depend on itself.`;
  const path = pathBetween(project, succ, pred);
  return path ? `Link refused: it closes a cycle ${[pred, ...path].join(' -> ')}.` : null;
}

// ---------------------------------------------------------------- edits (project -> { project } | { error })
function locate(project?: any, key?: any) {
  for (const a of project.activities) {
    for (const [field, use] of [['preds', true], ['predsOff', false]]) {
      const i = (a[(field as any)] || []).findIndex((p?: any) => keyOf(p.id, a.id, p.type) === key);
      if (i >= 0) return { a, field, i, p: a[(field as any)][i], use };
    }
  }
  return null;
}
const normUnit = (u?: any) => ({ hour: 'Hour', h: 'Hour', day: 'Day', d: 'Day', '%': '% of volume', '% of volume': '% of volume', unit: 'Unit of volume', 'unit of volume': 'Unit of volume' }[String(u || '').toLowerCase()] || 'Hour');
function writeLink(project?: any, a?: any, p?: any, attrs?: any, use?: any, oldType?: any) {
  const type = p.type || 'FS';
  const lag = dayLag(project, attrs, p.id, a.id, type);
  const np = { id: p.id, type, lag, lagType: attrs.lagType, lagVal: n(attrs.lagVal), lagUnit: attrs.lagUnit, ...(attrs.lagCal ? { lagCal: attrs.lagCal } : {}), kind: attrs.kind || 'Mandatory', ...(attrs.strict ? { strict: true } : {}), ...(attrs.notes ? { notes: String(attrs.notes) } : {}), ...(attrs.double ? { double: { ...attrs.double } } : {}),
    ...(p.soft ? { soft: true } : {}), ...(p.run ? { run: p.run } : {}),
    spider: { lagType: attrs.lagType, lagUnit: attrs.lagUnit, lag: n(attrs.lagVal) } };
  const without = (list?: any) => (list || []).filter((x?: any) => !(x.id === p.id && (x.type || 'FS') === (oldType || type)));
  const acts = project.activities.map((x?: any) => {
    if (x.id !== a.id) return x;
    const preds = without(x.preds), off = without(x.predsOff);
    if (use) preds.push(np); else off.push(np);
    const o = { ...x, preds }; if (off.length) o.predsOff = off; else delete o.predsOff;
    return o;
  });
  let out = { ...project, activities: acts };
  if (project.spiderSource) {
    const src = cloneSrc(project.spiderSource);
    let row = srcRow(src, p.id, a.id, oldType || type);
    if (!row) { row = { PredCode: p.id, SuccCode: a.id, Main: 'Yes', f_ResourLink: 'No' }; (src.links = src.links || []).push(row); }
    Object.assign(row, { TypeSF: TYPE_TO_SPIDER[type], LagType: attrs.lagType === 'Volume' ? 'Volume' : 'Time', LagUnit: attrs.lagUnit, f_UseInSched: use ? 'Yes' : 'No', f_LinkKind: attrs.kind || 'Mandatory', f_Strict: attrs.strict ? 'Yes' : 'No' });
    if (attrs.notes) row.Notes = String(attrs.notes); else delete row.Notes;
    if (n(attrs.lagVal)) row.Lag = r6(attrs.lagVal); else delete row.Lag;
    if (attrs.lagCal) row.Calen = attrs.lagCal;
    if (attrs.double) Object.assign(row, { f_Double: 'Yes', f_LagType2: attrs.double.lagType === 'Volume' || /volume/i.test(attrs.double.lagUnit) ? 'Volume' : 'Time', f_Lag2: r6(attrs.double.lagVal || 0), f_LagUnit2: attrs.double.lagUnit, ...(attrs.double.cal ? { f_Calen2: attrs.double.cal } : {}) });
    else { row.f_Double = 'No'; for (const k of ['f_LagType2', 'f_Lag2', 'f_LagUnit2', 'f_Calen2']) delete row[k]; }
    out = { ...out, spiderSource: src };
  }
  return out;
}
export function updateLink(project?: any, key?: any, patch?: any) {
  const L = locate(project, key); if (!L) return { error: 'no link ' + key };
  const cur = attrsOf(project, L.p, L.a, L.use);
  const type = patch.type || L.p.type || 'FS';
  if (type !== (L.p.type || 'FS') && [...(L.a.preds || []), ...(L.a.predsOff || [])].some((x?: any) => x.id === L.p.id && (x.type || 'FS') === type)) return { error: `${L.p.id} -> ${L.a.id} already has a ${type} link` };
  const use = patch.use != null ? !!patch.use : L.use;
  if (use && !L.use) { const e = cycleError(project, L.p.id, L.a.id); if (e) return { error: e }; }
  const attrs = { ...cur, ...patch };
  delete attrs.type; delete attrs.use;
  attrs.lagUnit = normUnit(attrs.lagUnit);
  attrs.lagType = /volume/i.test(attrs.lagUnit) ? 'Volume' : 'Time';
  if (attrs.double) { attrs.double = { lagType: 'Time', lagVal: 0, lagUnit: 'Hour', cal: '', ...attrs.double }; attrs.double.lagUnit = normUnit(attrs.double.lagUnit); attrs.double.lagType = /volume/i.test(attrs.double.lagUnit) ? 'Volume' : 'Time'; }
  if (attrs.lagType === 'Volume' && attrs.lagUnit === '% of volume' && !(n(attrs.lagVal) >= -100 && n(attrs.lagVal) <= 1000)) return { error: 'a % of volume lag is between -100 and 1000' };
  return { project: writeLink(project, L.a, { ...L.p, type }, attrs, use, L.p.type || 'FS') };
}
export function addLink(project: any, { pred, succ, type = 'FS', lagVal = 0, lagUnit = 'Day', lagCal, kind = 'Mandatory', run }: any) {
  const map = byId(project);
  if (!map.has(pred) || !map.has(succ)) return { error: 'unknown activity' };
  const e = cycleError(project, pred, succ); if (e) return { error: e };
  const s = map.get(succ);
  if ([...((s as any).preds || []), ...((s as any).predsOff || [])].some((x?: any) => x.id === pred && (x.type || 'FS') === type)) return { error: `${pred} -> ${succ} already has a ${type} link` };
  const unit = normUnit(lagUnit);
  const out = { project: writeLink(project, s, { id: pred, type }, { lagType: /volume/i.test(unit) ? 'Volume' : 'Time', lagVal, lagUnit: unit, lagCal: lagCal || ((map as any).get(pred).cal || project.defaultCal), kind, strict: false, double: null }, true, null) };
  const refused = run ? interrupterLinkError(project, out.project, run) : null; // SCH-011 (F69)
  return refused ? { error: refused } : out;
}
export function removeLink(project?: any, key?: any) {
  const L = locate(project, key); if (!L) return { error: 'no link ' + key };
  const acts = project.activities.map((x?: any) => (x.id !== L.a.id ? x : { ...x, [L.field as string]: x[(L.field as any)].filter((_?: any, i?: any) => i !== L.i) }));
  let out = { ...project, activities: acts };
  if (project.spiderSource) {
    const src = cloneSrc(project.spiderSource), row = srcRow(src, L.p.id, L.a.id, L.p.type || 'FS');
    if (row) src.links = src.links.filter((r?: any) => r !== row);
    out = { ...out, spiderSource: src };
  }
  return { project: out };
}
// volume lags follow their reference activity: the day-grid lag is re-derived from the current durations (the minute CPM does it itself)
export function refreshVolumeLags(project?: any) {
  let changed = false;
  const acts = project.activities.map((a?: any) => {
    let hit = false;
    const preds = (a.preds || []).map((p?: any) => {
      const at = attrsOf(project, p, a, true);
      if (at.lagType !== 'Volume' && !(at.double && at.double.lagType === 'Volume')) return p;
      const lag = dayLag(project, at, p.id, a.id, p.type || 'FS');
      if (lag === (p.lag || 0)) return p;
      hit = true; return { ...p, lag };
    });
    if (!hit) return a; changed = true; return { ...a, preds };
  });
  return changed ? { ...project, activities: acts } : project;
}

// ---------------------------------------------------------------- driving links from the CPM on screen
// day grid: the implied date equals the successor's early start (impliedStart of engine.js, rebuilt from its exported calendar helpers);
// Spider: the lag-shifted anchor in working time equals the successor's (w_ES), as solveSpiderCpm takes the maximum.
export function drivingKeys(project?: any, solved?: any, E?: any) {
  const out = new Set<any>();
  if (!solved || !solved.ok) return out;
  if (solved.kind === 'spider') {
    const { net, res } = solved.analysis, o = net.options;
    for (const l of net.links) {
      const t = net.tasks[l.to], f = net.tasks[l.from];
      if (t.type === 'hammock' || f.type === 'hammock' || res.ES[l.to] == null) continue;
      const c = net.cals[t.cal], lc = (l.cal && net.cals[l.cal]) || net.cals[o.projCal] || net.cals[f.cal];
      const anchor = l.type === 'FS' || l.type === 'FF' ? res.EF[l.from] : res.ES[l.from];
      const at = l.lag ? lc.add(anchor, l.lag, false) : anchor;
      const d = t.dur;
      const w = c.idx(at) - (l.type === 'FF' || l.type === 'SF' ? d : 0);
      if (w >= c.idx(res.ES[l.to])) out.add(keyOf(f.code, t.code, l.type));
    }
    return out;
  }
  const c = solved.cpm, map = byId(project), cal = (a?: any) => project.calendars[a.cal || project.defaultCal];
  for (const a of project.activities) {
    if (a.kind === 'LOE' || c.ES[a.id] == null) continue;
    for (const p of a.preds || []) {
      const pa = map.get(p.id); if (!pa || (pa as any).kind === 'LOE' || c.ES[p.id] == null) continue;
      const cp = cal(pa), cs = cal(a), lag = p.lag || 0, d = a.dur;
      const v = p.type === 'SS' ? E.advanceWork(cp, c.ES[p.id], lag) : p.type === 'FF' ? E.minStartForFinish(cs, E.advanceWork(cp, c.EF[p.id], lag), d)
        : p.type === 'SF' ? E.minStartForFinish(cs, E.advanceWork(cp, c.ES[p.id], lag), d) : E.advanceWork(cp, c.EF[p.id], lag);
      if (v >= c.ES[a.id]) out.add(keyOf(p.id, a.id, p.type));
    }
  }
  return out;
}

// ---------------------------------------------------------------- broken dependencies of progressed work (SP-06-15)
// broken: the successor started (or finished) before the link allowed it and the predecessor is not done yet; was broken: same, both now finished
export function brokenState(project?: any, link?: any) {
  const map = byId(project), p = map.get(link.pred), s = map.get(link.succ);
  if (!p || !s || !(s as any).status || (s as any).status === 'NotStart' || (s as any).actStart == null) return 'intact';
  const pDone = (p as any).status === 'Complete', pStart = (p as any).actStart, pFin = (p as any).actFinish;
  const t = link.type;
  let violated = false;
  if (t === 'FS') violated = !pDone || (pFin != null && (s as any).actStart < pFin);
  else if (t === 'SS') violated = pStart == null || (s as any).actStart < pStart;
  else if (t === 'FF') violated = (s as any).status === 'Complete' && (!pDone || (pFin != null && (s as any).actFinish < pFin));
  else violated = (s as any).status === 'Complete' && (pStart == null || (s as any).actFinish < pStart);
  if (!violated) return 'intact';
  return pDone && (s as any).status === 'Complete' ? 'was_broken' : 'broken';
}
// the four restore options collapse to the two the day-grid engine schedules: broken links into in-progress work either keep their logic
// (retained) or not (progress override); a not-started successor has no broken link and a finished one keeps its actual dates
export const RESTORE = { all: 'retained', active_only: 'retained', except_active: 'progressOverride', none: 'progressOverride' };
