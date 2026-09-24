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

  // 12. critical path test — longest path should equal project makespan
  const critActList = acts.filter(a => cpm.critical.has(a.id));
  const critMaxEF = critActList.length ? Math.max(...critActList.map(a => cpm.EF[a.id] || 0)) : 0;
  const cpTestOk = critActList.length > 0 && Math.abs(critMaxEF - cpm.makespan) === 0;
  add('dcma-critical-path-test',
    cpTestOk ? 'pass' : 'fail',
    'Critical path test',
    cpTestOk
      ? `Critical path spans ${cpm.makespan} d — equals project makespan`
      : critActList.length === 0
        ? 'No critical activities found — network may be disconnected'
        : `Critical path max EF ${critMaxEF} ≠ makespan ${cpm.makespan}`,
    cpTestOk ? [] : critActList.map(a => a.id).slice(0, 10), critActList.length, n);

  // 14. schedule density — too many activities crammed into the same day is a data-quality signal.
  //     Flag if any single day has > 20% of all activities starting on it.
  const startCountByDay = new Map();
  for (const a of acts) {
    if (a.dur <= 0) continue;
    const d = cpm.ES[a.id];
    if (d != null) startCountByDay.set(d, (startCountByDay.get(d) || 0) + 1);
  }
  const maxStartsPerDay = startCountByDay.size ? Math.max(...startCountByDay.values()) : 0;
  const densityPct = n > 0 ? (maxStartsPerDay / n) : 0;
  const densityHot = [...startCountByDay.entries()].filter(([, c]) => c > n * 0.10).flatMap(([day]) =>
    acts.filter(a => a.dur > 0 && cpm.ES[a.id] === day).map(a => a.id));
  add('dcma-schedule-density',
    densityPct <= 0.20 ? 'pass' : densityPct <= 0.35 ? 'warn' : 'fail',
    'Schedule density',
    `Peak starts per day: ${maxStartsPerDay} (${(densityPct * 100).toFixed(0)}% of ${n} activities) — days with >10% cluster flagged`,
    densityPct > 0.20 ? densityHot.slice(0, 12) : [], maxStartsPerDay, Math.ceil(n * 0.20));

  return F;
}

export function dcmaSummary(findings) {
  const c = { pass: 0, warn: 0, fail: 0 };
  for (const f of findings) c[f.status] = (c[f.status] || 0) + 1;
  return c;
}

/** Overall health score 0–100: each check worth 1 point, warn = 0.5, fail = 0. */
export function dcmaHealthScore(findings) {
  if (!findings || !findings.length) return null;
  const points = findings.reduce((s, f) => s + (f.status === 'pass' ? 1 : f.status === 'warn' ? 0.5 : 0), 0);
  return Math.round((points / findings.length) * 100);
}

/** Build a markdown health report from DCMA findings. */
export function buildHealthReportMd(project, cpm, findings) {
  const c = dcmaSummary(findings);
  const score = dcmaHealthScore(findings);
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const lines = [
    '# DCMA Schedule Health Report',
    '',
    `**Project:** ${project.name || 'Untitled'}  `,
    `**Generated:** ${now}  `,
    `**Activities:** ${project.activities.length} · **Resources:** ${project.resources.length}  `,
    `**CPM Makespan:** ${cpm ? cpm.makespan : '—'} d  `,
    '',
    `## Overall Score: ${score}/100`,
    '',
    `| Status | Count |`,
    `|--------|-------|`,
    `| ✅ Pass | ${c.pass} |`,
    `| ⚠️ Warn | ${c.warn} |`,
    `| ❌ Fail | ${c.fail} |`,
    '',
    '## Check Results',
    '',
  ];
  for (const f of findings) {
    const icon = f.status === 'pass' ? '✅' : f.status === 'warn' ? '⚠️' : '❌';
    lines.push(`### ${icon} ${f.title}`);
    lines.push('');
    lines.push(`**Status:** ${f.status.toUpperCase()}  `);
    lines.push(`**Detail:** ${f.message}  `);
    if (f.ids && f.ids.length) lines.push(`**Flagged activities:** ${f.ids.slice(0, 20).join(', ')}${f.ids.length > 20 ? ` (+${f.ids.length - 20} more)` : ''}  `);
    lines.push('');
  }
  return lines.join('\n');
}

/** Float histogram buckets for schedule-assurance narrative (not a PDF). */
export function floatHistogram(project, cpm) {
  const buckets = [
    { key: 'neg', label: '< 0d', lo: -Infinity, hi: 0, ids: [] },
    { key: 'zero', label: '0d (critical)', lo: 0, hi: 1, ids: [] },
    { key: 'low', label: '1–10d', lo: 1, hi: 11, ids: [] },
    { key: 'mid', label: '11–40d', lo: 11, hi: 41, ids: [] },
    { key: 'high', label: '> 40d', lo: 41, hi: Infinity, ids: [] },
  ];
  for (const a of project.activities || []) {
    const tf = cpm.TF[a.id];
    if (tf == null) continue;
    const b = buckets.find(x => tf >= x.lo && tf < x.hi) || buckets[buckets.length - 1];
    b.ids.push(a.id);
  }
  return buckets.map(({ key, label, ids }) => ({ key, label, count: ids.length, ids }));
}

export function openEndInfo(project, cpm) {
  const acts = project.activities || [];
  const succ = new Map(acts.map(a => [a.id, []]));
  for (const a of acts) for (const p of (a.preds || [])) if (succ.has(p.id)) succ.get(p.id).push(a.id);
  const zeroPred = acts.filter(a => !(a.preds || []).length).sort((x, y) => (x.id < y.id ? -1 : 1));
  const start = zeroPred[0] || null;
  const openStarts = zeroPred.slice(1);
  const zeroSucc = acts.filter(a => !(succ.get(a.id) || []).length);
  const sink = zeroSucc.length
    ? zeroSucc.reduce((m, a) => (cpm.EF[a.id] > cpm.EF[m.id] || (cpm.EF[a.id] === cpm.EF[m.id] && a.id > m.id) ? a : m))
    : null;
  const openEnds = zeroSucc.filter(a => a !== sink);
  const leads = [];
  for (const a of acts) {
    for (const p of (a.preds || [])) {
      if ((p.lag || 0) < 0) leads.push({ activityId: a.id, activityName: a.name, relatedId: p.id, lag: p.lag });
    }
  }
  return { start, sink, openStarts, openEnds, leads };
}

/** Markdown-ish assurance narrative from DCMA + float histogram. */
export function buildAssuranceNarrative(project, cpm, findings) {
  const c = dcmaSummary(findings);
  const hist = floatHistogram(project, cpm);
  const info = openEndInfo(project, cpm);
  const lines = [
    '## Schedule assurance',
    `DCMA: ${c.pass} pass · ${c.warn} warn · ${c.fail} fail.`,
    '',
    '### Total float distribution',
    ...hist.map(h => `- ${h.label}: ${h.count} activit${h.count === 1 ? 'y' : 'ies'}`),
    '',
    '### Open ends & leads',
    `- Open starts (excl. project start ${info.start ? info.start.id : '—'}): ${info.openStarts.length}`,
    `- Open ends (excl. sink ${info.sink ? info.sink.id : '—'}): ${info.openEnds.length}`,
    `- Leads (negative lags): ${info.leads.length}`,
  ];
  const bad = (findings || []).filter(f => f.status !== 'pass');
  if (bad.length) {
    lines.push('', '### Flags');
    for (const f of bad) lines.push(`- ${f.status.toUpperCase()} — ${f.title}: ${f.message}`);
  }
  if (info.openStarts.length || info.openEnds.length || info.leads.length) {
    lines.push('', 'Say **fix open ends** or **fix housekeeping** to propose Acceptable repairs (link open starts/ends, remove leads).');
  }
  return lines.join('\n');
}
