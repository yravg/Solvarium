// What the alert board shows beside the numbers (canvas boards S05, S19): pure reads of the stored alerts. No new data: severity comes from the days an alert adds.
const median = (xs) => { const s = [...xs].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const DAY = 86400000;

/** high from 10 days on the finish, medium from 3, else low; null while the alert has no score */
export const severity = (a) => { const d = a && a.vsBaseline ? a.vsBaseline.days : null; return d == null ? null : d >= 10 ? 'high' : d >= 3 ? 'medium' : 'low'; };

/** needs input: the biggest WBS groups, offered as answers (the agent never guesses the scope; the planner picks) */
export function suggestScopes(project, n = 3) {
  const count = new Map();
  for (const a of project.activities || []) if (a.wbs) count.set(a.wbs, (count.get(a.wbs) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, n).map(([w]) => w);
}

/** what keeps coming back: alerts per disruption kind, most frequent first */
export function causes(alerts) {
  const count = new Map();
  for (const a of alerts) if (a.spec) count.set(a.spec.kind, (count.get(a.spec.kind) || 0) + 1);
  return [...count].map(([kind, n]) => ({ kind, n })).sort((a, b) => b.n - a.n);
}

/** days from the alert to its first resolve or dismiss; null with no decision yet */
export function medianDecisionDays(alerts) {
  const days = alerts.flatMap(a => { const h = (a.history || []).find(x => x.action === 'resolve' || x.action === 'dismiss'); return h ? [(h.at - a.createdAt) / DAY] : []; });
  const m = median(days);
  return m == null ? null : Math.round(m * 10) / 10;
}

/** open alerts with who read them, and the whole days the others wait for an answer */
export const ackRows = (alerts, now) => alerts.filter(a => ['open', 'needs_input', 'acknowledged'].includes(a.status))
  .map(a => ({ id: a.id, title: a.title, by: a.acknowledgedBy || '', waiting: a.acknowledgedBy ? 0 : Math.floor((now - a.createdAt) / DAY) }));

/** the Strategies table: candidates with their ranks, best tier first */
export const strategyRows = (recs) => recs.filter(r => r.ranks && r.tier)
  .map(r => ({ id: r.id, name: r.name, cost: r.ranks.cost, days: r.ranks.makespan, change: r.ranks.timing_changes, tier: r.tier }))
  .sort((a, b) => a.tier - b.tier || a.cost - b.cost);
