// F29 operator usage counters (SP-19-15): the four counters of the board (API calls, saves, schedule runs, agent requests). The numbers come from the server's recorder
// (server/usage.mjs, GET /api/ops/usage, operators only) when it answers, else from what this browser stores itself. Pure; the window does the fetch.
export const KINDS = ['api-call', 'project-save', 'schedule-run', 'agent-request']; // = USAGE_KINDS of server/usage.mjs

/** the toggle is the owner's: only an admin may switch the counters on or off */
export const canToggle = (role) => role === 'admin';

/** the totals of a usage summary (server/usage.mjs summary()): the four kinds added over the tenants, plus active users, the period and the tenant count; null when it is not a summary */
export function serverTotals(summary) {
  if (!summary || !Array.isArray(summary.tenants)) return null;
  const out = Object.fromEntries(KINDS.map(k => [k, summary.tenants.reduce((s, t) => s + (+t[k] || 0), 0)]));
  return { ...out, activeUsers: summary.tenants.reduce((s, t) => s + (+t.activeUsers || 0), 0), from: summary.from, to: summary.to, tenants: summary.tenants.length };
}

/** counts of what this browser holds: versions in the projects store, schedule runs (Level and Optimize) in the updates feed, the user's messages in the saved chats; API calls: none without a server */
export function localCounts({ updates = [], projects = null, sessions = [] } = {}) {
  const feed = Array.isArray(updates) ? updates : [], list = projects && Array.isArray(projects.projects) ? projects.projects : [];
  return {
    'api-call': null,
    'project-save': list.reduce((s, p) => s + ((p.cutoffs || []).length), 0),
    'schedule-run': feed.filter(u => u && (u.kind === 'level' || u.kind === 'optimize')).length,
    'agent-request': (Array.isArray(sessions) ? sessions : []).reduce((s, x) => s + ((x.turns || []).filter(t => t && t.role === 'user').length), 0),
  };
}
