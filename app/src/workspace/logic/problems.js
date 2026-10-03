// Problems (U05 SP-UX-05-04): what the schedule calculation and the integrity checks already report, as one list.
//   errors:   the calculation aborted (a precedence cycle) or a mandatory date the logic cannot meet (MSO / MFO violation)
//   warnings: resource overloads of the plan on screen and every health check (agent/dcma.js runHealth) that warns or fails
// Pure: the adapter (shell/problemsFeed.js) feeds the engine results, the panel renders the rows, node tests check the rows.
export const SEV_RANK = { error: 0, warn: 1, info: 2 };

// overloads: [{ res, from, to, peak }] windows of the plan (engine findOverloads). resources: project.resources (cap, name).
export function overloadRows(overloads, resources) {
  const byRes = new Map();
  for (const o of overloads || []) {
    const g = byRes.get(o.res) || { res: o.res, days: 0, windows: 0, peak: 0, from: o.from };
    g.days += Math.max(0, (o.to | 0) - (o.from | 0)); g.windows++; g.peak = Math.max(g.peak, o.peak | 0); g.from = Math.min(g.from, o.from);
    byRes.set(o.res, g);
  }
  return [...byRes.values()].map(g => {
    const r = (resources || []).find(x => x.id === g.res) || { id: g.res, name: g.res, cap: 0 };
    return { id: 'over:' + g.res, sev: 'warn', source: 'resource', title: r.name || g.res, code: g.res,
      message: g.days + ' resource-days over capacity (peak ' + g.peak + ' against ' + r.cap + ') in ' + g.windows + (g.windows === 1 ? ' window' : ' windows'),
      ids: [], count: g.days, goto: { kind: 'resource', res: g.res, from: g.from } };
  });
}

// findings: runHealth() rows { id, code, title, status, message, ids }; status 'pass' is not a problem.
export function healthRows(findings) {
  return (findings || []).filter(f => f.status === 'warn' || f.status === 'fail').map(f => ({
    id: 'dcma:' + f.id, sev: 'warn', source: 'dcma', title: f.title, code: f.code || '', status: f.status,
    message: f.message || '', ids: f.ids || [], count: (f.ids || []).length, goto: { kind: 'acts', label: f.title },
  }));
}

export function calcRows(cpm) {
  const out = [];
  if (cpm && cpm.ok === false) out.push({ id: 'calc:abort', sev: 'error', source: 'calc', title: 'Calculation aborted', code: '', message: cpm.error || 'schedule cannot be solved', ids: [], count: 1, goto: null });
  for (const v of (cpm && cpm.violations) || []) out.push({ id: 'calc:' + v.type + ':' + v.id, sev: 'error', source: 'calc', title: v.type + ' ' + v.id, code: v.type, message: v.msg || '', ids: [v.id], count: 1, goto: { kind: 'acts', label: v.type + ' ' + v.id } });
  return out;
}

export function buildProblems({ cpm, overloads, resources, findings }) {
  const rows = [...calcRows(cpm), ...overloadRows(overloads, resources), ...healthRows(findings)];
  return rows.map((r, i) => ({ ...r, i })).sort((a, b) => SEV_RANK[a.sev] - SEV_RANK[b.sev] || a.i - b.i);
}

export function counts(rows) {
  const c = { error: 0, warn: 0, info: 0 };
  for (const r of rows || []) c[r.sev] = (c[r.sev] || 0) + 1;
  return c;
}
