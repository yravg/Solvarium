// F46 free plan rules: 2 active projects, archive frees a slot at most twice per calendar week
// (reset Monday 00:00 local time). Pure functions; the projects store enforces them in one
// synchronous read-check-write, so two imports racing for one slot create exactly one project.
export const FREE_PLAN = { tier: 'free', activeLimit: 2, archivesPerWeek: 2 };

const pad = (n) => String(n).padStart(2, '0');
export const fmtDmy = (ms) => { const d = new Date(ms); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
export const fmtDmyHm = (ms) => { const d = new Date(ms); return fmtDmy(ms) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };

// Monday 00:00 (local) of the calendar week holding `ms`.
export function weekStart(ms) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}
export const nextReset = (ms) => { const d = new Date(weekStart(ms)); d.setDate(d.getDate() + 7); return d.getTime(); };

// A project is one schedule identity: short name + source database. Revisions never use a slot.
export const identityKey = (idn) => (idn && idn.short ? String(idn.short).trim().toUpperCase() + '|' + String(idn.db || 'local').trim().toLowerCase() : null);
export const identityOf = (p) => p.identity || { short: p.code, db: 'local' };

// Status of an account: projects = store rows (non-catalog), archives = ISO timestamps of archive actions.
export function planStatus(projects, archives, now, plan = FREE_PLAN) {
  const rows = projects.filter(p => p.kind !== 'catalog');
  const active = rows.filter(p => !p.archived_at).sort((a, b) => a.id - b.id);
  const archived = rows.filter(p => p.archived_at);
  const ws = weekStart(now);
  const used = (archives || []).filter(t => Date.parse(t) >= ws).length;
  return {
    plan, active, archived,
    used: active.length, limit: plan.activeLimit, free: Math.max(0, plan.activeLimit - active.length),
    archivesUsed: used, archivesLeft: Math.max(0, plan.archivesPerWeek - used),
    weekOf: ws, resetsAt: nextReset(now),
    // after a downgrade: active projects beyond the limit are read-only, never deleted
    readOnlyIds: active.slice(plan.activeLimit).map(p => p.id),
  };
}

// One decision: { allow, message, revisionOf? }. action = 'import' | 'archive' | 'unarchive'.
export function decide(action, { projects, archives, now, plan = FREE_PLAN, identity, projectId }) {
  const s = planStatus(projects, archives, now, plan);
  const left = s.archivesLeft + ' archive' + (s.archivesLeft === 1 ? '' : 's') + ' left this week';
  if (action === 'import') {
    const key = identityKey(identity);
    const same = key && projects.find(p => p.kind !== 'catalog' && identityKey(identityOf(p)) === key);
    if (same && same.archived_at) return { allow: false, message: same.name + ' is archived and read-only. Un-archive it to import a new revision.' };
    if (same) return { allow: true, revisionOf: same.id, message: 'New revision of ' + same.name + ' · no slot used' };
    if (s.free > 0) return { allow: true, message: 'slot ' + (s.used + 1) + ' of ' + s.limit };
    return { allow: false, message: `Free plan: ${s.limit} active projects. Archive one (${left}) or upgrade.` };
  }
  const p = projects.find(x => x.id === projectId);
  if (!p) return { allow: false, message: 'Project not found' };
  if (action === 'archive') {
    if (p.archived_at) return { allow: false, message: p.name + ' is already archived' };
    if (s.archivesLeft <= 0) return { allow: false, message: `Archive limit: ${plan.archivesPerWeek} per calendar week. Resets Mon ${fmtDmy(s.resetsAt)} 00:00.` };
    return { allow: true, message: (s.archivesUsed + 1) + ' of ' + plan.archivesPerWeek + ' this week' };
  }
  if (action === 'unarchive') {
    if (!p.archived_at) return { allow: false, message: p.name + ' is not archived' };
    if (s.free <= 0) return { allow: false, message: 'no free slot' };
    return { allow: true, message: 'slot ' + (s.used + 1) + ' of ' + s.limit };
  }
  return { allow: false, message: 'Unknown action ' + action };
}
