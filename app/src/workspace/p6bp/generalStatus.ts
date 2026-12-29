// General and Status edits (P6BP-020..040). Each edit returns a copy of the project for one api.commit.
// Duration type, expected finish, suspend / resume and the % complete type are stored only (D6).
import { editActivity } from '../logic/inspector.ts';
import { isoOfDay, dayOfIso } from '../logic/projectEdit.ts';
import { wbsCodes, wbsPaths } from '../logic/wbsCodes.ts';
import { ACTIVITY_TYPES, DUR_TYPES, PCT_TYPES } from '../../io/p6TaskFields.ts';
import { applyP6Aliases } from '../../io/p6Alias.ts';

// Same nine codes as CSTR_ENGINE in io/xer.js. test-p6bp-2 fails when the two maps differ.
export const CSTR_P6 = {
  CS_MSO: 'SO', CS_MEO: 'FO', CS_MSOA: 'SNET', CS_MEOA: 'FNET', CS_MSOB: 'SNLT', CS_MEOB: 'FNLT',
  CS_ALAP: 'ALAP', CS_MANDSTART: 'MSO', CS_MANDFIN: 'MFO',
};
// Panel order (P6 Status). Date stays grey for None and As Late As Possible.
export const CSTR_CHOICES = ['', 'CS_MSO', 'CS_MSOB', 'CS_MSOA', 'CS_MEO', 'CS_MEOB', 'CS_MEOA', 'CS_ALAP', 'CS_MANDSTART', 'CS_MANDFIN'];
export const CSTR_LABEL = {
  '': 'c_none', CS_MSO: 'c_so', CS_MSOB: 'c_snlt', CS_MSOA: 'c_snet', CS_MEO: 'c_fo', CS_MEOB: 'c_fnlt',
  CS_MEOA: 'c_fnet', CS_ALAP: 'c_alap', CS_MANDSTART: 'c_mso', CS_MANDFIN: 'c_mfo',
};
export const dateGrey = (p6?: any) => !p6 || p6 === 'CS_ALAP';

export const UNIT_COST = [
  { id: 'laborUnits', bucket: 'labor', cost: false, key: 'units_labor' },
  { id: 'nonlaborUnits', bucket: 'nonlabor', cost: false, key: 'units_nonlabor' },
  { id: 'laborCost', bucket: 'labor', cost: true, key: 'cost_labor' },
  { id: 'nonlaborCost', bucket: 'nonlabor', cost: true, key: 'cost_nonlabor' },
  { id: 'materialCost', bucket: 'material', cost: true, key: 'cost_material' },
];
export const unitCostKind = (stored?: any) => (UNIT_COST.some((x?: any) => x.id === stored) ? stored : 'laborUnits');

const MILE = { TT_Mile: 'start', TT_FinMile: 'finish' };
const find = (project?: any, id?: any) => project && project.activities.find((a?: any) => a.id === id);
const swap = (project?: any, id?: any, fn?: any) => ({ ...project, activities: project.activities.map((a?: any) => (a.id === id ? fn(a) : a)) });
const intOf = (raw?: any) => { const s = String(raw == null ? '' : raw).trim(); return /^-?\d+$/.test(s) ? parseInt(s, 10) : null; };

export function activityTypeOf(a?: any) {
  if (!a) return '';
  if (a.p6Type) return a.p6Type;
  if (a.msKind === 'finish') return 'TT_FinMile';
  if (a.msKind === 'start' || isMilestone(a)) return 'TT_Mile';
  if (a.kind === 'LOE') return 'TT_LOE';
  return 'TT_Task';
}

export function isMilestone(a?: any) {
  if (!a) return false;
  if (a.p6Type === 'TT_Mile' || a.p6Type === 'TT_FinMile' || a.msKind === 'start' || a.msKind === 'finish') return true;
  if (a.p6Type === 'TT_LOE' || a.p6Type === 'TT_WBS' || a.kind === 'LOE') return false;
  return (a.dur || 0) === 0;
}
export const isStarted = (a?: any) => !!(a && (a.actStart != null || a.status === 'Active' || a.status === 'Complete'));
export const isFinished = (a?: any) => !!(a && (a.status === 'Complete' || a.actFinish != null));

export function selectedActivity(project?: any, ids?: any) {
  if (!project || !ids || ids.length !== 1) return null;
  return project.activities.find((a?: any) => a.id === ids[0]) || null;
}
/** Viewer, a WBS band, or anything that is not one activity. Matches the W1 header lock, plus the viewer role. */
export function panelLocked(project?: any, ids?: any, role?: any) {
  return role === 'viewer' || !selectedActivity(project, ids);
}

export function setActivityType(project?: any, id?: any, code?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (!ACTIVITY_TYPES.some((t?: any) => t[0] === code)) return { ok: false, error: 'ws.p6bp2.err_type' };
  const next = { ...a, p6Type: code };
  if ((MILE as Record<string, any>)[code]) {
    next.dur = 0;
    next.msKind = (MILE as Record<string, any>)[code];
    delete next.kind;
    delete next.primary;
  } else {
    delete next.msKind;
    if (code === 'TT_LOE' || code === 'TT_WBS') next.kind = 'LOE';
    else delete next.kind;
    if ((a.dur || 0) === 0) next.dur = 1;
  }
  const same = a.p6Type === code && a.dur === next.dur && a.msKind === next.msKind && a.kind === next.kind && (a.primary || '') === (next.primary || '');
  return { ok: true, same, project: swap(project, id, () => next), label: 'ws.p6bp2.did_type' };
}

export function setDurType(project?: any, id?: any, code?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (isMilestone(a)) return { ok: false, error: 'ws.p6bp2.err_mile' };
  if (!DUR_TYPES.some((t?: any) => t[0] === code)) return { ok: false, error: 'ws.p6bp2.err_type' };
  if (a.durType === code) return { ok: true, same: true };
  return { ok: true, project: swap(project, id, (x?: any) => ({ ...x, durType: code })), label: 'ws.p6bp2.did_dur_type' };
}

export function setPctType(project?: any, id?: any, code?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (!PCT_TYPES.some((t?: any) => t[0] === code)) return { ok: false, error: 'ws.p6bp2.err_type' };
  if ((a.pctType || 'CP_Phys') === code) return { ok: true, same: true };
  return { ok: true, project: swap(project, id, (x?: any) => ({ ...x, pctType: code })), label: 'ws.p6bp2.did_pct_type' };
}

export function setCalendar(project?: any, id?: any, cal?: any) {
  const r = editActivity(project, id, 'cal', cal);
  if (!r.ok) return { ok: false, error: 'ws.p6bp2.err_type' };
  return { ok: true, same: r.same, project: r.project, label: 'ws.p6bp2.did_cal' };
}

export function calendarChoices(project?: any) {
  return (Object.values((project && project.calendars) || {}) as any[]).map((c?: any) => ({ id: c.id, name: c.name || c.id }));
}

export function wbsChoices(project?: any) {
  const names = (project && project.wbsNames) || {};
  const paths = project ? wbsPaths(project) : [];
  for (const p of Object.keys(names)) if (p && !paths.includes(p)) paths.push(p);
  return paths.map((path?: any) => ({ path, name: names[path] || path.split(' / ').pop(), depth: path.split(' / ').length - 1 }));
}

export function setWbs(project?: any, id?: any, path?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if ((a.wbs || '') === (path || '')) return { ok: true, same: true };
  return { ok: true, project: swap(project, id, (x?: any) => ({ ...x, wbs: path || '' })), label: 'ws.p6bp2.did_wbs' };
}

/** OBS name kept for the WBS node, otherwise the F21 phase manager. */
export function responsibleManager(project?: any, a?: any) {
  if (!a) return '';
  if (a.obsName) return String(a.obsName);
  const fromWbs = project && project.wbsObs && a.wbs && project.wbsObs[a.wbs];
  if (fromWbs) return String(fromWbs);
  if (!a.wbs || !project) return '';
  const code = (wbsCodes(project) as Record<string, any>)[a.wbs];
  const attrs = ((((project.ext || {}).F21 || {}).attrs || {}).struct_main || {});
  const at = (code && attrs[code]) || attrs[a.wbs];
  return (at && at.manager) || '';
}

export function resourceChoices(project?: any, a?: any) {
  if (!a || isMilestone(a)) return [];
  return Object.keys(a.req || {}).filter((id?: any) => a.req[id] > 0).map((id?: any) => {
    const r = ((project && project.resources) || []).find((x?: any) => x.id === id);
    return { id, name: (r && r.name) || id };
  });
}

export function setPrimary(project?: any, id?: any, rid?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (isMilestone(a)) return { ok: false, error: 'ws.p6bp2.err_mile' };
  const primary = rid || '';
  if (primary && !(a.req && a.req[primary] > 0)) return { ok: false, error: 'ws.p6bp2.err_res' };
  if ((a.primary || '') === primary) return { ok: true, same: true };
  return { ok: true, label: 'ws.p6bp2.did_primary', project: swap(project, id, (x?: any) => {
    const next = { ...x };
    if (primary) next.primary = primary; else delete next.primary;
    if (Array.isArray(x.assignments)) next.assignments = x.assignments.map((row?: any) => ({ ...row, primary: (row.resource || row.id) === primary }));
    return next;
  }) };
}

export function durationBox(a?: any, dataDate?: any) {
  if (!a || isMilestone(a)) return { original: 0, actual: 0, remaining: 0, atComplete: 0 };
  const original = a.dur || 0;
  if (!isStarted(a)) return { original, actual: 0, remaining: original, atComplete: original };
  if (isFinished(a)) {
    const actual = a.actFinish != null && a.actStart != null ? Math.max(0, a.actFinish - a.actStart) : original;
    return { original, actual, remaining: 0, atComplete: actual };
  }
  const remaining = a.remain != null ? a.remain : Math.max(0, original - (a.actStart != null && dataDate != null ? Math.max(0, dataDate - a.actStart) : 0));
  const actual = a.actStart != null && dataDate != null ? Math.max(0, dataDate - a.actStart) : Math.max(0, original - remaining);
  return { original, actual, remaining, atComplete: actual + remaining };
}

export function setOriginal(project?: any, id?: any, raw?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (isMilestone(a)) return { ok: false, error: 'ws.p6bp2.err_mile' };
  const r = editActivity(project, id, 'dur', raw);
  if (!r.ok) return { ok: false, error: 'ws.p6bp2.err_dur' };
  return { ok: true, same: r.same, project: r.project, label: 'ws.p6bp2.did_original' };
}

export function setRemaining(project?: any, id?: any, raw?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (isMilestone(a)) return { ok: false, error: 'ws.p6bp2.err_mile' };
  if (!isStarted(a) || isFinished(a)) return { ok: false, error: 'ws.p6bp2.err_remain' };
  const n = intOf(raw);
  if (n == null || n < 0 || n > 9999) return { ok: false, error: 'ws.p6bp2.err_dur' };
  if (n === a.remain) return { ok: true, same: true };
  return { ok: true, project: swap(project, id, (x?: any) => ({ ...x, remain: n })), label: 'ws.p6bp2.did_remain' };
}

export function floatCells(milestone?: any, tf?: any, ff?: any) {
  if (milestone) return { tf: '', ff: '' };
  return { tf: tf == null ? '' : String(tf), ff: ff == null ? '' : String(ff) };
}

export function setStarted(project?: any, id?: any, on?: any, day?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (!on) {
    return { ok: true, label: 'ws.p6bp2.did_started', project: swap(project, id, (x?: any) => {
      const n = { ...x };
      delete n.actStart; delete n.actFinish; delete n.status;
      return n;
    }) };
  }
  if (day == null || day < 0) return { ok: false, error: 'ws.p6bp2.err_date' };
  if (a.actFinish != null && day > a.actFinish) return { ok: false, error: 'ws.p6bp2.finish_before_start' };
  if (a.actStart === day && isStarted(a)) return { ok: true, same: true };
  return { ok: true, label: 'ws.p6bp2.did_started', project: swap(project, id, (x?: any) => ({ ...x, actStart: day, status: x.status === 'Complete' ? 'Complete' : 'Active' })) };
}

export function setFinished(project?: any, id?: any, on?: any, day?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if (!on) {
    return { ok: true, label: 'ws.p6bp2.did_finished', project: swap(project, id, (x?: any) => {
      const n = { ...x };
      delete n.actFinish;
      if (n.actStart != null) n.status = 'Active'; else delete n.status;
      return n;
    }) };
  }
  if (day == null || day < 0) return { ok: false, error: 'ws.p6bp2.err_date' };
  if (a.actStart != null && day < a.actStart) return { ok: false, error: 'ws.p6bp2.finish_before_start' };
  const start = a.actStart != null ? a.actStart : day;
  return { ok: true, label: 'ws.p6bp2.did_finished', project: swap(project, id, (x?: any) => ({ ...x, actStart: start, actFinish: day, status: 'Complete', remain: 0 })) };
}

export function setStoredDay(project?: any, id?: any, key?: any, day?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  if ((key === 'suspendDay' || key === 'resumeDay') && !isStarted(a)) return { ok: false, error: 'ws.p6bp2.err_suspend' };
  if (day != null && (day < 0 || !Number.isFinite(day))) return { ok: false, error: 'ws.p6bp2.err_date' };
  if (a[key] === day || (day == null && a[key] == null)) return { ok: true, same: true };
  const label = key === 'expFinish' ? 'ws.p6bp2.did_exp' : key === 'suspendDay' ? 'ws.p6bp2.did_suspend' : 'ws.p6bp2.did_resume';
  const next = swap(project, id, (x?: any) => {
    const n = { ...x };
    if (day == null) delete n[key]; else n[key] = day;
    return n;
  });
  return { ok: true, label, project: key === 'expFinish' ? applyP6Aliases(next) : next }; // P6BP-220: the remaining duration follows the expected finish
}

export function setPhys(project?: any, id?: any, raw?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 100) return { ok: false, error: 'ws.p6bp2.err_dur' };
  const v = Math.round(n);
  if (a.phys === v) return { ok: true, same: true };
  return { ok: true, label: 'ws.p6bp2.did_phys', project: swap(project, id, (x?: any) => ({ ...x, phys: v })) };
}

export function setConstraint(project?: any, id?: any, which?: any, p6?: any, day?: any) {
  const a = find(project, id);
  if (!a) return { ok: false, error: 'ws.p6bp2.err_act' };
  const key = which === 2 ? 'cstr2' : 'cstr';
  if (which === 2 && !a.cstr) return { ok: false, error: 'ws.p6bp2.err_cstr2' };
  if (!p6) {
    if (!a[key]) return { ok: true, same: true };
    return { ok: true, label: key === 'cstr2' ? 'ws.p6bp2.did_cstr2' : 'ws.p6bp2.did_cstr', project: swap(project, id, (x?: any) => { const n = { ...x }; delete n[key]; return n; }) };
  }
  const type = (CSTR_P6 as Record<string, any>)[p6];
  if (!type) return { ok: false, error: 'ws.p6bp2.err_cstr' };
  if (type !== 'ALAP' && (day == null || day < 0)) return { ok: false, error: 'ws.p6bp2.err_date' };
  const c = { type, day: type === 'ALAP' ? 0 : day, p6 };
  const cur = a[key];
  if (cur && cur.type === c.type && cur.day === c.day && cur.p6 === c.p6) return { ok: true, same: true };
  return { ok: true, label: key === 'cstr2' ? 'ws.p6bp2.did_cstr2' : 'ws.p6bp2.did_cstr', project: swap(project, id, (x?: any) => ({ ...x, [key]: c })) };
}

const bucketOf = (type?: any) => (type === 'RT_Mat' || type === 'Material' ? 'material' : type === 'RT_Equip' || type === 'Nonlabor' || type === 'RT_Nonlabor' ? 'nonlabor' : 'labor');

/** Budgeted = units/time x duration (x rate for a cost). Actual comes from a.actQty when an import stored it. */
export function unitsBox(project?: any, a?: any, kind?: any) {
  const spec = UNIT_COST.find((x?: any) => x.id === kind) || UNIT_COST[0];
  if (!a || isMilestone(a)) return { budget: 0, actual: 0, remain: 0, atComplete: 0 };
  let budget = 0, actual = 0;
  const dur = a.dur || 0;
  for (const [rid, q] of (Object.entries(a.req || {}) as [string, any][])) {
    if (!(q > 0)) continue;
    const r = ((project && project.resources) || []).find((x?: any) => x.id === rid);
    if (bucketOf(r && r.type) !== spec.bucket) continue;
    const units = q * dur;
    const act = a.actQty && a.actQty[rid] != null ? +a.actQty[rid] : 0;
    const rate = spec.cost ? ((r && r.rate) || 0) : 1;
    budget += units * rate;
    actual += act * rate;
  }
  const remain = Math.max(0, budget - actual);
  return { budget, actual, remain, atComplete: actual + remain };
}

const PCT_KEY = { CP_Phys: 'pct_phys', CP_Drtn: 'pct_dur', CP_Units: 'pct_units', CP_Scope: 'pct_scope' };

export function shownPct(project?: any, a?: any) {
  const code = (a && a.pctType) || 'CP_Phys';
  if (!a) return { code, key: (PCT_KEY as Record<string, any>)[code] || 'pct_phys', value: '', editable: false };
  if (code === 'CP_Drtn') {
    const b = durationBox(a, project && project.dataDate);
    const base = b.atComplete || b.original;
    return { code, key: 'pct_dur', value: base > 0 ? Math.round((b.actual / base) * 100) : 0, editable: false };
  }
  if (code === 'CP_Units') {
    const u = unitsBox(project, a, 'laborUnits');
    return { code, key: 'pct_units', value: u.atComplete > 0 ? Math.round((u.actual / u.atComplete) * 100) : 0, editable: false };
  }
  return { code, key: (PCT_KEY as Record<string, any>)[code] || 'pct_phys', value: a.phys != null ? a.phys : '', editable: true };
}

export const dayText = (day?: any, day0?: any) => (day == null || day0 == null ? '' : isoOfDay(day, day0));
export const dayFromText = (text?: any, day0?: any) => (day0 == null ? null : dayOfIso(text, day0));
