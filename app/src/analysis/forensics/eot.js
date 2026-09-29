// F18 · Contract / EoT register. One row per contract milestone with its claims.
// Contract dates are typed from the contract, never computed from the schedule.
// LD date = contract date + EoT awarded; time-barred or non-compliant claims are excluded.
// Read-only to schedule calculations: nothing here changes a project.
//
// register = { milestones: [{ id, name, act (schedule activity id | ''), contract ('YYYY-MM-DD'), ld ('sectional LD' …),
//   claims: [{ ev, claimed (wd), awarded (wd | null = pending), notice, noticeDays?, limitDays?, status? }] }] }

const DAY = 86400000;
// ponytail: contract working days are Mon–Fri with no holiday list; add a contract calendar if a contract needs one
export function addWd(iso, n) {
  let t = Date.parse(iso + 'T00:00:00Z'), k = Math.abs(n | 0);
  const step = n < 0 ? -DAY : DAY;
  while (k > 0) { t += step; const d = new Date(t).getUTCDay(); if (d !== 0 && d !== 6) k--; }
  return new Date(t).toISOString().slice(0, 10);
}

// signed Mon–Fri working days from a to b (same ceiling as addWd)
export function wdBetweenIso(a, b) {
  const s = a <= b ? 1 : -1; let n = 0;
  for (let t = Date.parse((s > 0 ? a : b) + 'T00:00:00Z'), e = Date.parse((s > 0 ? b : a) + 'T00:00:00Z'); t < e;) { t += DAY; const d = new Date(t).getUTCDay(); if (d !== 0 && d !== 6) n++; }
  return s * n;
}

export function claimStatus(c) {
  if (c.status === 'non-compliant') return 'non-compliant';
  if (c.status === 'time-barred' || (c.noticeDays != null && c.limitDays != null && c.noticeDays > c.limitDays)) return 'time-barred';
  return 'in time';
}
export const counts = (c) => claimStatus(c) === 'in time' && c.awarded != null && c.awarded > 0;

// → { iso, awarded (wd), counted: [claims], excluded: [claims], pending: [claims] }
export function ldDate(ms) {
  const claims = ms.claims || [];
  const counted = claims.filter(counts), excluded = claims.filter(c => claimStatus(c) !== 'in time'), pending = claims.filter(c => claimStatus(c) === 'in time' && c.awarded == null);
  const awarded = counted.reduce((s, c) => s + c.awarded, 0);
  return { iso: ms.contract ? addWd(ms.contract, awarded) : null, awarded, counted, excluded, pending };
}

// contract-date view for other screens (CPLI, LD exposure, time–cost): read-only copies
export const contractDates = (reg) => ((withNoticeDefault(reg) || {}).milestones || []).map(ms => ({ id: ms.id, act: ms.act, name: ms.name, contract: ms.contract, ld: ldDate(ms).iso }));

// Read-only contract-dates selector for other screens. The governing milestone is reg.governing (a milestone id)
// when set, else the milestone linked to the schedule's finish activity; nothing is guessed from the schedule.
// → frozen { milestone, ldDate (LD exposure), cpliDate (CPLI contract date), deadline (time–cost), all } — nulls when not set.
export function contractSelector(reg, finishId) {
  const all = contractDates(reg).filter(m => m.contract).map(m => Object.freeze(m));
  const g = (reg && reg.governing && all.find(m => m.id === reg.governing)) || (finishId && all.find(m => m.act === finishId)) || null;
  return Object.freeze({ milestone: g, ldDate: g ? g.ld : null, cpliDate: g ? g.contract : null, deadline: g ? g.ld : null, all: Object.freeze(all) });
}

const KEY = 'schedmate.forensics.eot.v1:';
export function loadRegister(key) {
  try { const v = localStorage.getItem(KEY + key); return v ? JSON.parse(v) : null; } catch { return null; }
}
export function saveRegister(key, reg) {
  try { localStorage.setItem(KEY + key, JSON.stringify(reg)); return true; } catch { return false; }
}
export const blankRegister = () => ({ milestones: [] });

export function eotRows(reg) {
  reg = withNoticeDefault(reg);
  const rows = [['Milestone', 'Activity', 'Contract date', 'Event', 'EoT claimed (wd)', 'EoT awarded (wd)', 'Notice ref', 'Time-bar', 'LD date']];
  for (const ms of reg.milestones) {
    rows.push([ms.id + ' ' + ms.name, ms.act || '', ms.contract || '', '', '', '', '', ms.ld || '', ldDate(ms).iso || '']);
    for (const c of ms.claims || []) rows.push(['', '', '', c.ev, c.claimed ?? '', c.awarded == null ? 'pending' : c.awarded, c.notice || '', claimStatus(c), '']);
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
    const due = addWd(d, c.limitDays), left = wdBetweenIso(today, due);
    if (left <= warn) out.push({ ms: m.id, ev: c.ev, due, left });
  }
  return out.sort((a, b) => a.left - b.left);
}
