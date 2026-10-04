// Rule-based alerts (ALR-015, ALR-016): compare the live plan's CPM with a saved snapshot and raise one alert per finding.
// Rules: critical path changed, resource over-allocation, milestone slip over a per-project threshold. Routing = which roles see which rule.
// Pure: the engine module is passed in. The snapshot is what the rules compare against; take a new one to accept the current plan as "known".

export const RULES = ['critical_path', 'resource_conflict', 'milestone_risk'];
export const DEFAULT_SETTINGS = { milestoneSlipDays: 5, rules: { critical_path: true, resource_conflict: true, milestone_risk: true },
  routing: { critical_path: ['planner', 'admin'], resource_conflict: ['planner', 'admin'], milestone_risk: ['admin', 'viewer', 'planner'] } };

/** merge user settings over the defaults; the threshold is a non-negative number, a role list never contains an empty entry */
export function normalizeSettings(s = {}) {
  const th = Number.isFinite(+s.milestoneSlipDays) && +s.milestoneSlipDays >= 0 ? +s.milestoneSlipDays : DEFAULT_SETTINGS.milestoneSlipDays;
  const routing = {}, rules = {};
  for (const r of RULES) {
    routing[r] = Array.isArray(s.routing && s.routing[r]) ? s.routing[r].filter(Boolean) : DEFAULT_SETTINGS.routing[r];
    rules[r] = s.rules && r in s.rules ? !!s.rules[r] : true;
  }
  return { milestoneSlipDays: th, rules, routing };
}

/** { critical, milestones: {id: finish day}, overloads: n } of the plan as it stands */
export function snapshotOf(E, project) {
  const c = E.solveCPM(project);
  if (!c.ok) throw new Error(c.error || 'cpm failed');
  const ms = {};
  for (const a of project.activities) if (a.dur === 0 && c.F[a.id] != null) ms[a.id] = c.F[a.id];
  return { critical: [...c.critical].sort(), milestones: ms, overloads: c.overloads.length, makespan: c.makespan };
}

/** findings against a snapshot: [{ rule, key, title, detail, ids, roles }] ; the key is stable so a repeat is recognised */
export function evaluateRules(E, project, snap, settings = {}) {
  const cfg = normalizeSettings(settings), c = E.solveCPM(project), out = [];
  if (!c.ok) return out;
  const name = new Map(project.activities.map(a => [a.id, a.name]));
  const push = (rule, key, title, detail, ids) => { if (cfg.rules[rule]) out.push({ rule, key: rule + ':' + key, title, detail, ids, roles: cfg.routing[rule] }); };
  if (snap) {
    const was = new Set(snap.critical), now = [...c.critical].sort();
    const added = now.filter(id => !was.has(id)), dropped = snap.critical.filter(id => !c.critical.has(id));
    if (added.length || dropped.length) push('critical_path', added.concat(dropped).sort().join(','), 'Critical path changed',
      (added.length ? 'Now critical: ' + added.map(i => name.get(i) || i).join(', ') + '. ' : '') + (dropped.length ? 'No longer critical: ' + dropped.map(i => name.get(i) || i).join(', ') + '.' : ''), added.concat(dropped));
    for (const [id, was0] of Object.entries(snap.milestones)) {
      const slip = c.F[id] - was0;
      if (slip > cfg.milestoneSlipDays) push('milestone_risk', id, 'Milestone at risk: ' + (name.get(id) || id), 'Slipped ' + slip + ' d, limit ' + cfg.milestoneSlipDays + ' d.', [id]);
    }
  }
  for (const o of c.overloads) push('resource_conflict', o.res + '@' + o.from, 'Resource over-allocated: ' + o.res,
    o.res + ' peaks at ' + o.peak + ' from day ' + o.from + ' to day ' + o.to + '.', project.activities.filter(a => (a.req || {})[o.res] && c.S[a.id] < o.to && c.F[a.id] > o.from).map(a => a.id));
  return out;
}

/** findings the viewer's role may see (role-based routing, ALR-016); an empty role list means everyone */
export const routedTo = (findings, role) => findings.filter(f => !f.roles.length || f.roles.includes(role));
