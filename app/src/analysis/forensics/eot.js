// F18 · Contract / EoT register. One row per contract milestone with its claims.
// Contract dates are typed from the contract, never computed from the schedule.
// LD date = contract date + EoT awarded; time-barred or non-compliant claims are excluded.
// Read-only to schedule calculations: nothing here changes a project.
//
// register = { milestones: [{ id, name, act (schedule activity id | ''), contract ('YYYY-MM-DD'), ld ('sectional LD' …), rfd?, location?, wellhead?, loadout? ('YYYY-MM-DD'; the scenario book),
//   claims: [{ ev, claimed (wd), awarded (wd | null = pending), notice, noticeDays?, limitDays?, status? }] }] }

import { createStore } from '../../projects/store.js';

const DAY = 86400000;
// Contract working calendar: { week: [7 bools, Mon..Sun], off: ['YYYY-MM-DD' holidays], on: [working exceptions] }.
// Default Mon-Fri; a register carries its own (reg.calendar) or takes the project's default calendar (contractCalendar).
const MON_FRI = { week: [true, true, true, true, true, false, false], off: [], on: [] };
const isoOfMs = (t) => new Date(t).toISOString().slice(0, 10);
const worker = (cal) => {
  const c = cal && cal.week && (cal.week.some(Boolean) || (cal.on || []).length) ? cal : MON_FRI, off = new Set(c.off || []), on = new Set(c.on || []);
  return (t) => { const iso = isoOfMs(t); return off.has(iso) ? false : on.has(iso) ? true : !!c.week[(new Date(t).getUTCDay() + 6) % 7]; };
};
export const calOf = (reg) => (reg && reg.calendar) || MON_FRI;

// the project's default calendar as a contract calendar: weekly pattern plus its exception days (day index → date from startDate)
export function contractCalendar(project, startDate) {
  const cal = project && project.calendars && project.calendars[project.defaultCal];
  if (!cal || !cal.week || !startDate) return MON_FRI;
  const at = (t) => isoOfMs(Date.parse(startDate + 'T00:00:00Z') + t * DAY);
  return { week: cal.week.map(Boolean), off: (cal.exceptions || []).map(at), on: (cal.workExceptions || []).map(at), source: 'project', name: cal.name || project.defaultCal };
}
// register with the project calendar filled in unless it carries its own; the derived one is never saved (see saveRegisterResult)
export const withCalendar = (reg, project, startDate) => (reg && !reg.calendar && project ? { ...reg, calendar: contractCalendar(project, startDate) } : reg);

export function addWd(iso, n, cal) {
  const work = worker(cal);
  let t = Date.parse(iso + 'T00:00:00Z'), k = Math.abs(n | 0);
  const step = n < 0 ? -DAY : DAY;
  while (k > 0) { t += step; if (work(t)) k--; }
  return isoOfMs(t);
}

// signed contract working days from a to b (same ceiling as addWd)
export function wdBetweenIso(a, b, cal) {
  const work = worker(cal), s = a <= b ? 1 : -1; let n = 0;
  for (let t = Date.parse((s > 0 ? a : b) + 'T00:00:00Z'), e = Date.parse((s > 0 ? b : a) + 'T00:00:00Z'); t < e;) { t += DAY; if (work(t)) n++; }
  return s * n;
}

export function claimStatus(c) {
  if (c.status === 'non-compliant') return 'non-compliant';
  if (c.status === 'time-barred' || (c.noticeDays != null && c.limitDays != null && c.noticeDays > c.limitDays)) return 'time-barred';
  return 'in time';
}
export const counts = (c) => claimStatus(c) === 'in time' && c.awarded != null && c.awarded > 0;

// → { iso, awarded (wd), counted: [claims], excluded: [claims], pending: [claims] }
export function ldDate(ms, cal) {
  const claims = ms.claims || [];
  const counted = claims.filter(counts), excluded = claims.filter(c => claimStatus(c) !== 'in time'), pending = claims.filter(c => claimStatus(c) === 'in time' && c.awarded == null);
  const awarded = counted.reduce((s, c) => s + c.awarded, 0);
  return { iso: ms.contract ? addWd(ms.contract, awarded, cal) : null, awarded, counted, excluded, pending };
}

// register totals header (T-36-01): milestones, EoT claimed and awarded (in-time awards only, as the LD date counts
// them), claims pending an award and claims excluded (time-barred / non-compliant)
export function registerTotals(reg) {
  const ms = (reg && reg.milestones) || [], claims = ms.flatMap(m => m.claims || []);
  return {
    milestones: ms.length, claims: claims.length,
    claimed: claims.reduce((s, c) => s + (Number(c.claimed) || 0), 0),
    awarded: ms.reduce((s, m) => s + ldDate(m, calOf(reg)).awarded, 0),
    pending: ms.reduce((s, m) => s + ldDate(m, calOf(reg)).pending.length, 0),
    excluded: ms.reduce((s, m) => s + ldDate(m, calOf(reg)).excluded.length, 0),
  };
}

// register form validation (T-36-02): one entry per problem, { m: milestone index, c: claim index | null, field, code }.
// Codes: id_required, id_duplicate, name_required, contract_required, contract_invalid, negative, awarded_over_claimed, ev_required, ev_duplicate.
export function validateRegister(reg) {
  const out = [], ms = (reg && reg.milestones) || [];
  const seen = new Map();
  ms.forEach((m, i) => {
    const id = String(m.id || '').trim();
    if (!id) out.push({ m: i, c: null, field: 'id', code: 'id_required' });
    else if (seen.has(id)) out.push({ m: i, c: null, field: 'id', code: 'id_duplicate' });
    else seen.set(id, i);
    if (!String(m.name || '').trim()) out.push({ m: i, c: null, field: 'name', code: 'name_required' });
    if (!m.contract) out.push({ m: i, c: null, field: 'contract', code: 'contract_required' });
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(m.contract) || isNaN(Date.parse(m.contract + 'T00:00:00Z'))) out.push({ m: i, c: null, field: 'contract', code: 'contract_invalid' });
    const evs = new Set();
    (m.claims || []).forEach((c, j) => {
      const ev = String(c.ev || '').trim();
      if (!ev) out.push({ m: i, c: j, field: 'ev', code: 'ev_required' });
      else if (evs.has(ev)) out.push({ m: i, c: j, field: 'ev', code: 'ev_duplicate' });
      evs.add(ev);
      for (const f of ['claimed', 'awarded', 'noticeDays', 'limitDays']) if (c[f] != null && (!Number.isFinite(Number(c[f])) || Number(c[f]) < 0)) out.push({ m: i, c: j, field: f, code: 'negative' });
      if (c.awarded != null && c.claimed != null && Number(c.awarded) > Number(c.claimed)) out.push({ m: i, c: j, field: 'awarded', code: 'awarded_over_claimed' });
    });
  });
  return out;
}

// contract-date view for other screens (CPLI, LD exposure, time–cost): read-only copies
export const contractDates = (reg) => ((withNoticeDefault(reg) || {}).milestones || []).map(ms => ({ id: ms.id, act: ms.act, name: ms.name, contract: ms.contract, ld: ldDate(ms, calOf(reg)).iso }));

// Read-only contract-dates selector for other screens. The governing milestone is reg.governing (a milestone id)
// when set, else the milestone linked to the schedule's finish activity; nothing is guessed from the schedule.
// → frozen { milestone, ldDate (LD exposure), cpliDate (CPLI contract date), deadline (time–cost), all } — nulls when not set.
export function contractSelector(reg, finishId) {
  const all = contractDates(reg).filter(m => m.contract).map(m => Object.freeze(m));
  const g = (reg && reg.governing && all.find(m => m.id === reg.governing)) || (finishId && all.find(m => m.act === finishId)) || null;
  return Object.freeze({ milestone: g, ldDate: g ? g.ld : null, cpliDate: g ? g.contract : null, deadline: g ? g.ld : null, all: Object.freeze(all) });
}

// T-36-05 · Storage. The register is kept per Projects-store version as records, carried into every saved version
// (the earlier version keeps its own copy):
//   kind 'contract-milestone'  one row per milestone, row id = milestone id, ord = register position
//   kind 'contract-register'   one row { id: 'settings', noticeLimitDays?, governing? }; its presence means the version has a register
// A project key ('p' + project id) that matches the store session reads and writes the session version; any other key
// (no store, private window, tests) and a version without a register yet fall back to the legacy per-project
// localStorage copy, which the first save moves into the store.
export const MILESTONE_KIND = 'contract-milestone', REGISTER_KIND = 'contract-register';
const KEY = 'schedmate.forensics.eot.v1:';
const legacyLoad = (key) => { try { const v = localStorage.getItem(KEY + key); return v ? JSON.parse(v) : null; } catch { return null; } };
function sessionVersion(key) {
  try { const s = createStore({ E: null }), ss = s.session(); return ss && ss.cutoff_id != null && 'p' + ss.project_id === key ? { store: s, cid: ss.cutoff_id } : null; } catch { return null; }
}
// T-36-06 · list / create / update / delete of the milestones of one version (store = Projects store, sync record calls)
export const listMilestones = (store, cid) => store.loadRecords(cid, MILESTONE_KIND)
  .map((m, i) => ({ m, k: m.ord ?? 1e9 + i })).sort((a, b) => a.k - b.k).map(({ m: { ord, ...m } }) => m); // eslint-disable-line no-unused-vars
export function createMilestone(store, cid, ms) {
  if (!ms || !ms.id) throw new Error('Milestone ID is required');
  if (listMilestones(store, cid).some(m => m.id === ms.id)) throw new Error('Milestone ' + ms.id + ' already exists');
  return store.saveRecord(cid, MILESTONE_KIND, { claims: [], ...ms, ord: store.loadRecords(cid, MILESTONE_KIND).reduce((n, m) => Math.max(n, (m.ord ?? -1) + 1), 0) }, { carry: true });
}
export function updateMilestone(store, cid, ms) {
  const i = listMilestones(store, cid).findIndex(m => m.id === ms.id);
  if (i < 0) throw new Error('Milestone ' + ms.id + ' not found');
  return store.saveRecord(cid, MILESTONE_KIND, { ...ms, ord: i }, { carry: true });
}
export const deleteMilestone = (store, cid, id) => store.deleteRecord(cid, MILESTONE_KIND, id);
// whole register of one version → { noticeLimitDays?, governing?, milestones } | null (no register saved yet)
export function readRegister(store, cid) {
  const set = store.loadRecords(cid, REGISTER_KIND).find(r => r.id === 'settings');
  if (!set) return null;
  const { id, ...rest } = set;
  return { ...rest, milestones: listMilestones(store, cid) };
}
// replace the register of one version (deleted milestones removed, the rest upserted in order); throws on full storage
export function writeRegister(store, cid, reg) {
  const { milestones = [], ...rest } = reg || {};
  const keep = new Set(milestones.map(m => m.id));
  milestones.forEach((m, ord) => store.saveRecord(cid, MILESTONE_KIND, { ...m, ord }, { carry: true })); // upserts first: a full store loses nothing
  for (const m of listMilestones(store, cid)) if (!keep.has(m.id)) deleteMilestone(store, cid, m.id);
  store.saveRecord(cid, REGISTER_KIND, { ...rest, id: 'settings' }, { carry: true });
}
// project + startDate (optional): a register without its own calendar takes the project's default calendar and holidays
export function loadRegister(key, project, startDate) {
  const v = sessionVersion(key);
  if (v) { try { const r = readRegister(v.store, v.cid); if (r) return withCalendar(r, project, startDate); } catch { /* unreadable: legacy copy */ } }
  return withCalendar(legacyLoad(key), project, startDate);
}
// → { ok, error } (error = the storage message, e.g. 'Storage is full: …')
export function saveRegisterResult(key, reg) {
  if (reg && reg.calendar && reg.calendar.source === 'project') { const { calendar, ...rest } = reg; reg = rest; } // eslint-disable-line no-unused-vars
  try {
    const v = sessionVersion(key);
    if (v) writeRegister(v.store, v.cid, reg); else localStorage.setItem(KEY + key, JSON.stringify(reg));
    return { ok: true, error: null };
  } catch (e) { return { ok: false, error: (e && e.message) || String(e) }; }
}
export const saveRegister = (key, reg) => saveRegisterResult(key, reg).ok;
export const blankRegister = () => ({ milestones: [] });

// Method tag on every EoT output (US-FC03: "every forensic output labelled with its MIP"). The register holds the days a
// windowed time impact analysis proves and the days awarded; the EoT pack is the MIP 3.7 reference case. Schedule-proven
// days and commercial valuation stay separate: nothing in the register is computed from the schedule.
export const MIP_EOT = 'MIP 3.7';
export function eotRows(reg) {
  reg = withNoticeDefault(reg);
  const rows = [['Milestone', 'Activity', 'Contract date', 'Event', 'EoT claimed (wd)', 'EoT awarded (wd)', 'Notice ref', 'Time-bar', 'LD date', 'Method']];
  for (const ms of reg.milestones) {
    rows.push([ms.id + ' ' + ms.name, ms.act || '', ms.contract || '', '', '', '', '', ms.ld || '', ldDate(ms, calOf(reg)).iso || '', MIP_EOT]);
    for (const c of ms.claims || []) rows.push(['', '', '', c.ev, c.claimed ?? '', c.awarded == null ? 'pending' : c.awarded, c.notice || '', claimStatus(c), '', MIP_EOT]);
  }
  return rows;
}

// Register-wide notice period (reg.noticeLimitDays, wd): fills limitDays on claims that have none. Read-only copy.
export const withNoticeDefault = (reg) => (!reg || reg.noticeLimitDays == null ? reg : { ...reg, milestones: (reg.milestones || []).map(m => ({ ...m, claims: (m.claims || []).map(c => (c.limitDays == null ? { ...c, limitDays: reg.noticeLimitDays } : c)) })) });

// Notice deadlines still open: claims with no notice served yet (no noticeDays) whose event has a date.
// due = event date + limit (wd); left = wd from today to due (negative = overdue). Only those with left <= warn, soonest first.
export function noticeDeadlines(reg, events, today, warn = 5) {
  const date = new Map((events || []).map(e => [e.id, e.date]));
  const out = [];
  for (const m of (withNoticeDefault(reg) || { milestones: [] }).milestones) for (const c of m.claims || []) {
    const d = date.get(c.ev);
    if (c.noticeDays != null || c.limitDays == null || !d || claimStatus(c) !== "in time") continue;
    const cal = calOf(reg), due = addWd(d, c.limitDays, cal), left = wdBetweenIso(today, due, cal);
    if (left <= warn) out.push({ ms: m.id, ev: c.ev, due, left });
  }
  return out.sort((a, b) => a.left - b.left);
}
