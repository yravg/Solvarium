// F46 plan rules: 20 active projects online on every plan (owner D8 amended 2026-11-08; the local build, plan null, is unlimited). Free: archive frees a slot at most twice per calendar week
// (reset Monday 00:00 in the account time zone). A 3rd archive in the week is allowed but frees no slot until the reset
// (PRD US-EN01). Pure functions; the projects store enforces them in one
// synchronous read-check-write, so two imports racing for one slot create exactly one project.
export const FREE_PLAN: Record<string, any> = { tier: 'free', activeLimit: 20, archivesPerWeek: 2 };

const pad = (n: any = undefined) => String(n).padStart(2, '0');

// Wall-clock parts of an instant in an IANA time zone (Intl), so the Monday 00:00 reset follows the account's
// zone, not the machine's. An unknown zone falls back to UTC (D8).
const dtf = new Map();
const validZone = (tz: any = undefined) => { try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return true; } catch { return false; } };
const zoneOf = (tz: any = undefined) => (tz && validZone(tz) ? tz : 'UTC');
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function wall(ms: any = undefined, tz: any = undefined) {
  let f = dtf.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }); dtf.set(tz, f); }
  const o: Record<string, any> = {};
  for (const x of f.formatToParts(new Date(ms))) o[x.type] = x.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second, dow: DOW.indexOf(o.weekday) };
}
// The instant at which the wall clock of `tz` reads y-mo-d 00:00 (two passes settle a DST shift).
function midnightIn(y: any = undefined, mo: any = undefined, d: any = undefined, tz: any = undefined) {
  const target = Date.UTC(y, mo - 1, d);
  let t = target;
  for (let i = 0; i < 3; i++) {
    const w = wall(t, tz), n = target - (Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - t);
    if (n === t) break;
    t = n;
  }
  return t;
}
export const fmtDmy = (ms: any = undefined, tz: any = undefined) => {
  if (tz) { const w = wall(ms, zoneOf(tz)); return pad(w.d) + '/' + pad(w.mo) + '/' + w.y; }
  const d = new Date(ms); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
};
export const fmtDmyHm = (ms: any = undefined, tz: any = undefined) => {
  if (tz) { const w = wall(ms, zoneOf(tz)); return fmtDmy(ms, tz) + ' ' + pad(w.h) + ':' + pad(w.mi); }
  const d = new Date(ms); return fmtDmy(ms) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
};

// Monday 00:00 of the calendar week holding `ms`: in the account time zone `tz` (Intl; unknown zone = UTC),
// or in the machine's local time when no zone is given (the local-only store).
export function weekStart(ms: any = undefined, tz: any = undefined): any {
  if (!tz) {
    const d = new Date(ms);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d.getTime();
  }
  const z = zoneOf(tz), w = wall(ms, z), mon = new Date(Date.UTC(w.y, w.mo - 1, w.d - ((w.dow + 6) % 7)));
  return midnightIn(mon.getUTCFullYear(), mon.getUTCMonth() + 1, mon.getUTCDate(), z);
}
export function nextReset(ms: any = undefined, tz: any = undefined): any {
  if (!tz) { const d = new Date(weekStart(ms)); d.setDate(d.getDate() + 7); return d.getTime(); }
  const z = zoneOf(tz), w = wall(ms, z), mon = new Date(Date.UTC(w.y, w.mo - 1, w.d - ((w.dow + 6) % 7) + 7));
  return midnightIn(mon.getUTCFullYear(), mon.getUTCMonth() + 1, mon.getUTCDate(), z);
}

// A project is one schedule identity: short name + source database. Revisions never use a slot.
export const identityKey = (idn: any = undefined) => (idn && idn.short ? String(idn.short).trim().toUpperCase() + '|' + String(idn.db || 'local').trim().toLowerCase() : null);
export const identityOf = (p: any = undefined) => p.identity || { short: p.code, db: 'local' };

// Status of an account: projects = store rows (non-catalog), archives = ISO timestamps of archive actions, tz = account time zone.
// The archive allowance (archivesPerWeek per calendar week) decides when an archive frees its slot: an archive beyond it
// is allowed, but the project is archived and read-only while its slot stays held (pending) until the Monday 00:00 reset.
export function planStatus(projects: any = undefined, archives: any = undefined, now: any = undefined, plan: any = FREE_PLAN, tz: any = undefined): any {
  const rows = projects.filter((p: any = undefined) => p.kind !== 'catalog');
  const active = rows.filter((p: any = undefined) => !p.archived_at).sort((a: any, b: any) => a.id - b.id);
  const archived = rows.filter((p: any = undefined) => p.archived_at);
  const ws = weekStart(now, tz), reset = nextReset(now, tz);
  // archive events: ISO strings, or { at, id } when the project is known (the server's archive_events, the store's own log)
  const events = (archives || []).map((e: any = undefined) => (typeof e === 'string' ? { at: e } : { at: e.at, id: e.id ?? e.projectId ?? null })).filter((e: any = undefined) => Date.parse(e.at) >= ws)
    .sort((a: any, b: any) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
  const used = events.length;
  // archives beyond the allowance (the 3rd and later of the week) free no slot until the reset: their project stays pending
  const taken = new Set(), pending = [];
  for (const e of events.slice(plan.archivesPerWeek)) {
    const p = archived.find((x: any = undefined) => !taken.has(x.id) && x.archived_at === e.at && (e.id == null || e.id === x.id));
    if (p) { taken.add(p.id); pending.push(p); }
  }
  pending.sort((a: any, b: any) => a.id - b.id);
  return {
    plan, active, archived, tz: tz || null,
    used: active.length, limit: plan.activeLimit, free: Math.max(0, plan.activeLimit - active.length - pending.length),
    archivesUsed: used, archivesLeft: Math.max(0, plan.archivesPerWeek - used),
    weekOf: ws, resetsAt: reset,
    pending: pending.length, pendingIds: pending.map((p: any = undefined) => p.id), pendingUntil: pending.length ? reset : null,
    // after a downgrade: active projects beyond the limit are read-only, never deleted
    readOnlyIds: active.slice(plan.activeLimit).map((p: any = undefined) => p.id),
  };
}

// One decision: { allow, message, code?, revisionOf?, pending? }. action = 'import' | 'archive' | 'unarchive'.
// code names a refusal: limit | project_archived | not_found | already_archived | not_archived | no_slot | unknown_action.
export function decide(action: any = undefined, { projects, archives, now, plan = FREE_PLAN, identity, projectId, tz }: any) {
  const s = planStatus(projects, archives, now, plan, tz);
  const left = s.archivesLeft + ' archive' + (s.archivesLeft === 1 ? '' : 's') + ' left this week';
  const resetTxt = 'Mon ' + fmtDmy(s.resetsAt, tz) + ' 00:00';
  if (action === 'import') {
    const key = identityKey(identity);
    const same = key && projects.find((p: any = undefined) => p.kind !== 'catalog' && identityKey(identityOf(p)) === key);
    if (same && same.archived_at) return { allow: false, code: 'project_archived', message: same.name + ' is archived and read-only. Un-archive it to import a new revision.' };
    if (same) return { allow: true, revisionOf: same.id, message: 'New revision of ' + same.name + ' · no slot used' };
    if (s.free > 0) return { allow: true, message: 'slot ' + (s.used + s.pending + 1) + ' of ' + s.limit };
    return { allow: false, code: 'limit', message: `${plan.tier === 'plus' ? 'Plus' : plan.tier === 'pro' ? 'Pro' : 'Free'} plan: ${s.limit} active projects. Archive one (${left}) or upgrade.` + (s.pending ? ` ${s.pending} archived project${s.pending === 1 ? '' : 's'} hold${s.pending === 1 ? 's' : ''} a slot until ${resetTxt}.` : '') };
  }
  const p = projects.find((x: any = undefined) => x.id === projectId);
  if (!p) return { allow: false, code: 'not_found', message: 'Project not found' };
  if (action === 'archive') {
    if (p.archived_at) return { allow: false, code: 'already_archived', message: p.name + ' is already archived' };
    if (s.archivesLeft <= 0) return { allow: true, pending: true, message: `Archived, but the allowance of ${plan.archivesPerWeek} archives per calendar week is used: its slot is held until ${resetTxt}.` };
    return { allow: true, message: (s.archivesUsed + 1) + ' of ' + plan.archivesPerWeek + ' this week' };
  }
  if (action === 'unarchive') {
    if (!p.archived_at) return { allow: false, code: 'not_archived', message: p.name + ' is not archived' };
    if (s.pendingIds.includes(p.id)) return { allow: true, message: 'slot kept: it was held until ' + resetTxt }; // it never gave its slot up
    if (s.free <= 0) return { allow: false, code: 'no_slot', message: 'no free slot' };
    return { allow: true, message: 'slot ' + (s.used + s.pending + 1) + ' of ' + s.limit };
  }
  return { allow: false, code: 'unknown_action', message: 'Unknown action ' + action };
}
