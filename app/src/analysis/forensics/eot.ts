// F18 · Contract / EoT register. One row per contract milestone with its claims.
// Contract dates are typed from the contract, never computed from the schedule.
// LD date = contract date + EoT awarded; time-barred or non-compliant claims are excluded.
// Read-only to schedule calculations: nothing here changes a project.
//
// register = { milestones: [{ id, name, act (schedule activity id | ''), contract ('YYYY-MM-DD'), ld ('sectional LD' …), rfd?, location?, wellhead?, loadout? ('YYYY-MM-DD'; the scenario book),
//   claims: [{ ev, claimed (wd), awarded (wd | null = pending), notice, noticeDays?, limitDays?, status? }] }] }

import { appStore } from '../../projects/appStore.ts';
import { isoOfMs } from '../../util/dates.ts'; // CODE-17
import { wasmForensicsEotAddWdBatch, wasmForensicsEotTotals, wasmForensicsEotWdBetweenBatch } from '../../engine/analysisWasmBridge.ts';

const DAY: any = 86400000;
// Contract working calendar: { week: [7 bools, Mon..Sun], off: ['YYYY-MM-DD' holidays], on: [working exceptions] }.
// Default Mon-Fri; a register carries its own (reg.calendar) or takes the project's default calendar (contractCalendar).
const MON_FRI: Record<string, any> = { week: [true, true, true, true, true, false, false], off: [] as any[], on: [] as any[] };
const worker: any = (cal: any = undefined) => {
  const c: any = cal && cal.week && (cal.week.some(Boolean) || (cal.on || []).length) ? cal : MON_FRI, off = new Set(c.off || []), on = new Set(c.on || []);
  return (t: any = undefined) => { const iso: any = isoOfMs(t); return off.has(iso) ? false : on.has(iso) ? true : !!c.week[(new Date(t).getUTCDay() + 6) % 7]; };
};
export const calOf: any = (reg: any = undefined) => (reg && reg.calendar) || MON_FRI;

// the project's default calendar as a contract calendar: weekly pattern plus its exception days (day index → date from startDate)
export function contractCalendar(project: any = undefined, startDate: any = undefined) {
  const cal: any = project && project.calendars && project.calendars[project.defaultCal];
  if (!cal || !cal.week || !startDate) return MON_FRI;
  const at: any = (t: any = undefined) => isoOfMs(Date.parse(startDate + 'T00:00:00Z') + t * DAY);
  return { week: cal.week.map(Boolean), off: (cal.exceptions || []).map(at), on: (cal.workExceptions || []).map(at), source: 'project', name: cal.name || project.defaultCal };
}
// register with the project calendar filled in unless it carries its own; the derived one is never saved (see saveRegisterResult)
export const withCalendar: any = (reg: any = undefined, project: any = undefined, startDate: any = undefined) => (reg && !reg.calendar && project ? { ...reg, calendar: contractCalendar(project, startDate) } : reg);

const packCal = (cal: any) => {
  const c: any = cal && cal.week && (cal.week.some(Boolean) || (cal.on || []).length) ? cal : MON_FRI;
  let mask = 0;
  for (let i = 0; i < 7; i++) if (c.week[i]) mask |= 1 << i;
  const toDays = (arr: any[]) => Int32Array.from((arr || []).map((iso: string) => Math.round(Date.parse(iso + 'T00:00:00Z') / DAY)));
  return { mask, off: toDays(c.off), on: toDays(c.on) };
};

export function addWd(iso: any = undefined, n: any = undefined, cal: any = undefined) {
  const d0 = Math.round(Date.parse(iso + 'T00:00:00Z') / DAY);
  const pc = packCal(cal);
  const raw = wasmForensicsEotAddWdBatch(Int32Array.of(d0), Int32Array.of(n | 0), pc.mask, pc.off, pc.on);
  if (raw) return isoOfMs(raw[0] * DAY);
  const work: any = worker(cal);
  let t: any = Date.parse(iso + 'T00:00:00Z'), k = Math.abs(n | 0);
  const step: any = n < 0 ? -DAY : DAY;
  while (k > 0) { t += step; if (work(t)) k--; }
  return isoOfMs(t);
}

export function wdBetweenIso(a: any = undefined, b: any = undefined, cal: any = undefined) {
  const da = Math.round(Date.parse(a + 'T00:00:00Z') / DAY);
  const db = Math.round(Date.parse(b + 'T00:00:00Z') / DAY);
  const pc = packCal(cal);
  const raw = wasmForensicsEotWdBetweenBatch(Int32Array.of(da), Int32Array.of(db), pc.mask, pc.off, pc.on);
  if (raw) return raw[0];
  const work: any = worker(cal), s = a <= b ? 1 : -1; let n: any = 0;
  for (let t: any = Date.parse((s > 0 ? a : b) + 'T00:00:00Z'), e = Date.parse((s > 0 ? b : a) + 'T00:00:00Z'); t < e;) { t += DAY; if (work(t)) n++; }
  return s * n;
}

export function claimStatus(c: any = undefined) {
  if (c.status === 'non-compliant') return 'non-compliant';
  if (c.status === 'time-barred' || (c.noticeDays != null && c.limitDays != null && c.noticeDays > c.limitDays)) return 'time-barred';
  return 'in time';
}
export const counts: any = (c: any = undefined) => claimStatus(c) === 'in time' && c.awarded != null && c.awarded > 0;

// → { iso, awarded (wd), counted: [claims], excluded: [claims], pending: [claims] }
export function ldDate(ms: any = undefined, cal: any = undefined) {
  const claims: any = ms.claims || [];
  const counted: any = claims.filter(counts), excluded = claims.filter((c: any) => claimStatus(c) !== 'in time'), pending = claims.filter((c: any) => claimStatus(c) === 'in time' && c.awarded == null);
  const awarded: any = counted.reduce((s: any = undefined, c: any = undefined) => s + c.awarded, 0);
  return { iso: ms.contract ? addWd(ms.contract, awarded, cal) : null, awarded, counted, excluded, pending };
}

// register totals header (T-36-01): milestones, EoT claimed and awarded (in-time awards only, as the LD date counts
// them), claims pending an award and claims excluded (time-barred / non-compliant)
export function registerTotals(reg: any = undefined) {
  const ms: any = (reg && reg.milestones) || [], claims = ms.flatMap((m: any) => m.claims || []);
  if (ms.length > 0) {
    const msOffsets = new Uint32Array(ms.length + 1);
    const claimedA = new Float64Array(claims.length);
    const awardedA = new Float64Array(claims.length);
    const statusA = new Uint8Array(claims.length);
    const noticeA = new Float64Array(claims.length);
    const limitA = new Float64Array(claims.length);
    let idx = 0;
    for (let i = 0; i < ms.length; i++) {
      for (const c of ms[i].claims || []) {
        claimedA[idx] = Number(c.claimed) || 0;
        awardedA[idx] = c.awarded == null ? NaN : Number(c.awarded);
        statusA[idx] = c.status === 'non-compliant' ? 2 : c.status === 'time-barred' ? 1 : 0;
        noticeA[idx] = c.noticeDays == null ? NaN : Number(c.noticeDays);
        limitA[idx] = c.limitDays == null ? NaN : Number(c.limitDays);
        idx++;
      }
      msOffsets[i + 1] = idx;
    }
    const raw = wasmForensicsEotTotals(msOffsets, claimedA, awardedA, statusA, noticeA, limitA);
    if (raw) {
      return { milestones: raw[0], claims: raw[1], claimed: raw[2], awarded: raw[3], pending: raw[4], excluded: raw[5] };
    }
  }
  return {
    milestones: ms.length, claims: claims.length,
    claimed: claims.reduce((s: any = undefined, c: any = undefined) => s + (Number(c.claimed) || 0), 0),
    awarded: ms.reduce((s: any = undefined, m: any = undefined) => s + ldDate(m, calOf(reg)).awarded, 0),
    pending: ms.reduce((s: any = undefined, m: any = undefined) => s + ldDate(m, calOf(reg)).pending.length, 0),
    excluded: ms.reduce((s: any = undefined, m: any = undefined) => s + ldDate(m, calOf(reg)).excluded.length, 0),
  };
}

// register form validation (T-36-02): one entry per problem, { m: milestone index, c: claim index | null, field, code }.
// Codes: id_required, id_duplicate, name_required, contract_required, contract_invalid, negative, awarded_over_claimed, ev_required, ev_duplicate.
export function validateRegister(reg: any = undefined) {
  const out: any = [], ms = (reg && reg.milestones) || [];
  const seen: any = new Map();
  ms.forEach((m: any = undefined, i: any = undefined) => {
    const id: any = String(m.id || '').trim();
    if (!id) out.push({ m: i, c: null, field: 'id', code: 'id_required' });
    else if (seen.has(id)) out.push({ m: i, c: null, field: 'id', code: 'id_duplicate' });
    else seen.set(id, i);
    if (!String(m.name || '').trim()) out.push({ m: i, c: null, field: 'name', code: 'name_required' });
    if (!m.contract) out.push({ m: i, c: null, field: 'contract', code: 'contract_required' });
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(m.contract) || isNaN(Date.parse(m.contract + 'T00:00:00Z'))) out.push({ m: i, c: null, field: 'contract', code: 'contract_invalid' });
    const evs: any = new Set();
    (m.claims || []).forEach((c: any = undefined, j: any = undefined) => {
      const ev: any = String(c.ev || '').trim();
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
export const contractDates: any = (reg: any = undefined) => ((withNoticeDefault(reg) || {}).milestones || []).map((ms: any) => ({ id: ms.id, act: ms.act, name: ms.name, contract: ms.contract, ld: ldDate(ms, calOf(reg)).iso }));

// Read-only contract-dates selector for other screens. The governing milestone is reg.governing (a milestone id)
// when set, else the milestone linked to the schedule's finish activity; nothing is guessed from the schedule.
// → frozen { milestone, ldDate (LD exposure), cpliDate (CPLI contract date), deadline (time–cost), all } — nulls when not set.
export function contractSelector(reg: any = undefined, finishId: any = undefined) {
  const all: any = contractDates(reg).filter((m: any) => m.contract).map((m: any) => Object.freeze(m));
  const g: any = (reg && reg.governing && all.find((m: any) => m.id === reg.governing)) || (finishId && all.find((m: any) => m.act === finishId)) || null;
  return Object.freeze({ milestone: g, ldDate: g ? g.ld : null, cpliDate: g ? g.contract : null, deadline: g ? g.ld : null, all: Object.freeze(all) });
}

// T-36-05 · Storage. The register is kept per Projects-store version as records, carried into every saved version
// (the earlier version keeps its own copy):
//   kind 'contract-milestone'  one row per milestone, row id = milestone id, ord = register position
//   kind 'contract-register'   one row { id: 'settings', noticeLimitDays?, governing? }; its presence means the version has a register
// A project key ('p' + project id) that matches the store session reads and writes the session version; any other key
// (no store, private window, tests) and a version without a register yet fall back to the legacy per-project
// localStorage copy, which the first save moves into the store.
export const MILESTONE_KIND: any = 'contract-milestone', REGISTER_KIND = 'contract-register';
const KEY: any = 'schedmate.forensics.eot.v1:';
const legacyLoad: any = (key: any = undefined) => { try { const v: any = localStorage.getItem(KEY + key); return v ? JSON.parse(v) : null; } catch { return null; } };
function sessionVersion(key: any = undefined) {
  try { const s: any = appStore(), ss = s.session(); return ss && ss.cutoff_id != null && 'p' + ss.project_id === key ? { store: s, cid: ss.cutoff_id } : null; } catch { return null; }
}
// T-36-06 · list / create / update / delete of the milestones of one version (store = Projects store, sync record calls)
export const listMilestones: any = (store: any = undefined, cid: any = undefined) => store.loadRecords(cid, MILESTONE_KIND)
  .map((m: any = undefined, i: any = undefined) => ({ m, k: m.ord ?? 1e9 + i })).sort((a: any = undefined, b: any = undefined) => a.k - b.k).map(({ m: { ord, ...m } }: any) => m); // eslint-disable-line no-unused-vars
export function createMilestone(store: any = undefined, cid: any = undefined, ms: any = undefined) {
  if (!ms || !ms.id) throw new Error('Milestone ID is required');
  if (listMilestones(store, cid).some((m: any) => m.id === ms.id)) throw new Error('Milestone ' + ms.id + ' already exists');
  return store.saveRecord(cid, MILESTONE_KIND, { claims: [] as any[], ...ms, ord: store.loadRecords(cid, MILESTONE_KIND).reduce((n: any = undefined, m: any = undefined) => Math.max(n, (m.ord ?? -1) + 1), 0) }, { carry: true });
}
export function updateMilestone(store: any = undefined, cid: any = undefined, ms: any = undefined) {
  const i: any = listMilestones(store, cid).findIndex((m: any) => m.id === ms.id);
  if (i < 0) throw new Error('Milestone ' + ms.id + ' not found');
  return store.saveRecord(cid, MILESTONE_KIND, { ...ms, ord: i }, { carry: true });
}
export const deleteMilestone: any = (store: any = undefined, cid: any = undefined, id: any = undefined) => store.deleteRecord(cid, MILESTONE_KIND, id);
// whole register of one version → { noticeLimitDays?, governing?, milestones } | null (no register saved yet)
export function readRegister(store: any = undefined, cid: any = undefined) {
  const set: any = store.loadRecords(cid, REGISTER_KIND).find((r: any) => r.id === 'settings');
  if (!set) return null;
  const { id, ...rest } = set;
  return { ...rest, milestones: listMilestones(store, cid) };
}
// replace the register of one version (deleted milestones removed, the rest upserted in order); throws on full storage
export function writeRegister(store: any = undefined, cid: any = undefined, reg: any = undefined) {
  const { milestones = [], ...rest } = reg || {};
  const keep: any = new Set(milestones.map((m: any) => m.id));
  milestones.forEach((m: any = undefined, ord: any = undefined) => store.saveRecord(cid, MILESTONE_KIND, { ...m, ord }, { carry: true })); // upserts first: a full store loses nothing
  for (const m of listMilestones(store, cid)) if (!keep.has(m.id)) deleteMilestone(store, cid, m.id);
  store.saveRecord(cid, REGISTER_KIND, { ...rest, id: 'settings' }, { carry: true });
}
// project + startDate (optional): a register without its own calendar takes the project's default calendar and holidays
export function loadRegister(key: any = undefined, project: any = undefined, startDate: any = undefined) {
  const v: any = sessionVersion(key);
  if (v) { try { const r: any = readRegister(v.store, v.cid); if (r) return withCalendar(r, project, startDate); } catch { /* unreadable: legacy copy */ } }
  return withCalendar(legacyLoad(key), project, startDate);
}
// → { ok, error } (error = the storage message, e.g. 'Storage is full: …')
export function saveRegisterResult(key: any = undefined, reg: any = undefined) {
  if (reg && reg.calendar && reg.calendar.source === 'project') { const { calendar, ...rest } = reg; reg = rest; } // eslint-disable-line no-unused-vars
  try {
    const v: any = sessionVersion(key);
    if (v) writeRegister(v.store, v.cid, reg); else localStorage.setItem(KEY + key, JSON.stringify(reg));
    return { ok: true, error: null };
  } catch (e: any) { return { ok: false, error: (e && e.message) || String(e) }; }
}
export const saveRegister: any = (key: any = undefined, reg: any = undefined) => saveRegisterResult(key, reg).ok;
export const blankRegister: any = () => ({ milestones: [] as any[] });

// Method tag on every EoT output (US-FC03: "every forensic output labelled with its MIP"). The register holds the days a
// windowed time impact analysis proves and the days awarded; the EoT pack is the MIP 3.7 reference case. Schedule-proven
// days and commercial valuation stay separate: nothing in the register is computed from the schedule.
export const MIP_EOT: any = 'MIP 3.7';
export function eotRows(reg: any = undefined) {
  reg = withNoticeDefault(reg);
  const rows: any = [['Milestone', 'Activity', 'Contract date', 'Event', 'EoT claimed (wd)', 'EoT awarded (wd)', 'Notice ref', 'Time-bar', 'LD date', 'Method']];
  for (const ms of reg.milestones) {
    rows.push([ms.id + ' ' + ms.name, ms.act || '', ms.contract || '', '', '', '', '', ms.ld || '', ldDate(ms, calOf(reg)).iso || '', MIP_EOT]);
    for (const c of ms.claims || []) rows.push(['', '', '', c.ev, c.claimed ?? '', c.awarded == null ? 'pending' : c.awarded, c.notice || '', claimStatus(c), '', MIP_EOT]);
  }
  return rows;
}

// Register-wide notice period (reg.noticeLimitDays, wd): fills limitDays on claims that have none. Read-only copy.
export const withNoticeDefault: any = (reg: any = undefined) => (!reg || reg.noticeLimitDays == null ? reg : { ...reg, milestones: (reg.milestones || []).map((m: any) => ({ ...m, claims: (m.claims || []).map((c: any) => (c.limitDays == null ? { ...c, limitDays: reg.noticeLimitDays } : c)) })) });

// Notice deadlines still open: claims with no notice served yet (no noticeDays) whose event has a date.
// due = event date + limit (wd); left = wd from today to due (negative = overdue). Only those with left <= warn, soonest first.
export function noticeDeadlines(reg: any = undefined, events: any = undefined, today: any = undefined, warn: any = 5) {
  const date: any = new Map((events || []).map((e: any) => [e.id, e.date]));
  const out: any[] = [];
  for (const m of (withNoticeDefault(reg) || { milestones: [] as any[] }).milestones) for (const c of m.claims || []) {
    const d: any = date.get(c.ev);
    if (c.noticeDays != null || c.limitDays == null || !d || claimStatus(c) !== "in time") continue;
    const cal: any = calOf(reg), due = addWd(d, c.limitDays, cal), left = wdBetweenIso(today, due, cal);
    if (left <= warn) out.push({ ms: m.id, ev: c.ev, due, left });
  }
  return out.sort((a: any = undefined, b: any = undefined) => a.left - b.left);
}
