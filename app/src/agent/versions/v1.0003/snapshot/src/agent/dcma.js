// DCMA-style schedule health checks, ported from the Scheduling Agents
// backend (dcma.py) and adapted to the AIRL model:
//  - "Start constraints" → "Leads (negative lags)": the AIRL engine has no
//    start constraints, and negative lags are the DCMA lead check anyway
//  - zero-duration activities that are genuine milestones are excluded from
//    the short-duration check (the model uses dur=0 for milestones)
//  - one AIRL-specific addition: working activities with no crew demands
export function runDcma(project, cpm) {
  const acts = project.activities;
  const n = acts.length || 1;
  const succ = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of (a.preds || [])) if (succ.has(p.id)) succ.get(p.id).push(a.id);

  const F = [];
  const add = (id, status, title, message, ids = [], metric = 0, threshold = 0) =>
    F.push({ id, status, title, message, ids, metric, threshold });

  // 1. missing predecessors (one open start allowed)
  const zeroPred = acts.filter(a => !(a.preds || []).length).sort((x, y) => x.id < y.id ? -1 : 1);
  const startId = zeroPred.length ? zeroPred[0].id : null;
  add('dcma-missing-logic',
    zeroPred.length <= 1 ? 'pass' : 'fail',
    'Missing predecessors',
    zeroPred.length <= 1 ? 'At most one open-ended start activity' : `${zeroPred.length} activities with no predecessors (allowed start: ${startId})`,
    zeroPred.length > 1 ? zeroPred.slice(1).map(a => a.id) : [], zeroPred.length, 1);

  // 2. missing successors (one sink allowed)
  const zeroSucc = acts.filter(a => !succ.get(a.id).length);
  const sink = zeroSucc.length ? zeroSucc.reduce((m, a) => (cpm.EF[a.id] > cpm.EF[m.id] || (cpm.EF[a.id] === cpm.EF[m.id] && a.id > m.id) ? a : m)) : null;
  const missingSucc = zeroSucc.filter(a => a !== sink).map(a => a.id);
  add('dcma-missing-successors',
    zeroSucc.length <= 1 ? 'pass' : 'fail',
    'Missing successors',
    zeroSucc.length <= 1 ? 'At most one project sink' : `${zeroSucc.length} activities with no successors (allowed sink: ${sink ? sink.id : '—'})`,
    zeroSucc.length > 1 ? missingSucc : [], zeroSucc.length, 1);

  // 3. leads (negative lags) — hard DCMA fail
  const leads = [...new Set(acts.flatMap(a => (a.preds || []).some(p => (p.lag || 0) < 0) ? [a.id] : []))];
  add('dcma-leads', leads.length ? 'fail' : 'pass', 'Leads (negative lags)',
    leads.length ? `${leads.length} activities have negative-lag links` : 'No negative lags', leads, leads.length, 0);

  // 4. lags (positive)
  const lags = [...new Set(acts.flatMap(a => (a.preds || []).some(p => (p.lag || 0) > 0) ? [a.id] : []))];
  add('dcma-lag-presence', lags.length ? 'warn' : 'pass', 'Relationship lags',
    lags.length ? `${lags.length} activities have positive lag` : 'No relationship lags', lags, lags.length, 0);

  // 5. relationship types
  const nonFs = [...new Set(acts.flatMap(a => (a.preds || []).some(p => (p.type || 'FS') !== 'FS') ? [a.id] : []))];
  add('dcma-fs-only', nonFs.length ? 'warn' : 'pass', 'Hard dependency types',
    nonFs.length ? `${nonFs.length} activities have non-FS links` : 'All relationships are FS', nonFs, nonFs.length, 0);

  // 6. high total float (> 40 working days)
  const highFloat = acts.filter(a => cpm.TF[a.id] > 40).map(a => a.id);
  add('dcma-high-float', !highFloat.length ? 'pass' : highFloat.length <= 5 ? 'warn' : 'fail',
    'High total float',
    highFloat.length ? `${highFloat.length} activities with total float > 40` : 'No activities with total float > 40',
    highFloat, highFloat.length, 40);

  // 7. negative float
  const negFloat = acts.filter(a => cpm.TF[a.id] < 0).map(a => a.id);
  add('dcma-negative-float', negFloat.length ? 'fail' : 'pass', 'Negative float',
    negFloat.length ? `${negFloat.length} activities with negative float` : 'No negative float', negFloat, negFloat.length, 0);

  // 8. long durations (> 20 working days)
  const longDur = acts.filter(a => a.dur > 20).map(a => a.id);
  add('dcma-long-duration', longDur.length ? 'warn' : 'pass', 'Long activity duration',
    longDur.length ? `${longDur.length} activities with duration > 20 days` : 'No activities longer than 20 days', longDur, longDur.length, 20);

  // 9. zero-duration non-milestones (milestones = no crew demands allowed)
  const ms = acts.filter(a => a.dur <= 0);
  const badMs = ms.filter(a => Object.keys(a.req || {}).length > 0).map(a => a.id);
  add('dcma-short-duration', badMs.length ? 'fail' : 'pass', 'Zero-duration activities',
    badMs.length ? `${badMs.length} zero-duration activities carry crew demand` : `${ms.length} milestones (duration 0, no demand) — OK`, badMs, badMs.length, 0);

  // 10. critical path density (5–30% pass)
  const crit = acts.filter(a => cpm.critical.has(a.id)).map(a => a.id);
  const share = crit.length / n;
  add('dcma-critical-density',
    share >= 0.05 && share <= 0.30 ? 'pass' : share <= 0.50 ? 'warn' : 'fail',
    'Critical path density', `${(share * 100).toFixed(1)}% of activities are critical`,
    share > 0.30 ? crit : [], share, 0.30);

  // 11. (AIRL) working activities without crew demand
  const noRes = project.resources.length ? acts.filter(a => a.dur > 0 && !Object.keys(a.req || {}).length).map(a => a.id) : [];
  add('dcma-unassigned-work', noRes.length ? 'warn' : 'pass', 'Unassigned work',
    noRes.length ? `${noRes.length} working activities have no crew demand` : 'Every working activity demands at least one crew', noRes, noRes.length, 0);

  return F;
}

export function dcmaSummary(findings) {
  const c = { pass: 0, warn: 0, fail: 0 };
  for (const f of findings) c[f.status] = (c[f.status] || 0) + 1;
  return c;
}
