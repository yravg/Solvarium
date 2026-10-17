// Schedule health = the active metric set (analysis/quality/metrics.js) run on one project. The hard-coded 13-check
// suite that lived here is gone (T-24-09): the default set is the 'Validation tab' preset VT1-VT13, which reproduces
// it count for count, and a band or weight the planner changes reaches every consumer (Validation tab, Dashboard,
// agent, pack, portfolio, submittal gate). Findings keep the old shape { id, status, title, message, ids, metric,
// threshold, items } plus { code, cat, weight }.
import { runScheme, PRESETS, DEFAULT_SCHEME } from '../analysis/quality/metrics.js';
import { scheduleOf } from '../analysis/quality/schedule.js';

// Validation tab codes keep the check ids the gate, portfolio and agent already read.
export const CHECK_ID = { VT1: 'dcma-missing-logic', VT2: 'dcma-missing-successors', VT3: 'dcma-leads', VT4: 'dcma-lag-presence', VT5: 'dcma-fs-only',
  VT6: 'dcma-high-float', VT7: 'dcma-negative-float', VT8: 'dcma-long-duration', VT9: 'dcma-short-duration', VT10: 'dcma-critical-density',
  VT11: 'dcma-unassigned-work', VT12: 'dcma-critical-path-test', VT13: 'dcma-schedule-density' };
export const CAT_KEY = { Logic: 'logic', Float: 'float', 'Critical path': 'float', Duration: 'durations', 'Resources & cost': 'resources' };
export const schemeLabel = scheme => (scheme && scheme.name) || (scheme && PRESETS[scheme.preset] ? PRESETS[scheme.preset].label : 'custom');

/** Run a metric set on a project as health findings, in set order. No set given = the one saved on the version, else DEFAULT_SCHEME. */
export function runHealth(project, cpm, scheme) {
  const run = runScheme(scheme || (project.assurance && project.assurance.scheme) || DEFAULT_SCHEME, scheduleOf(project, cpm));
  const byId = new Map(project.activities.map(a => [a.id, a]));
  return run.rows.map(r => {
    const d = r.def, id = CHECK_ID[d.code] || d.code;
    const f = { id, code: d.code, cat: CHECK_ID[d.code] ? null : CAT_KEY[d.cat] || null, weight: r.weight, title: d.name, status: r.result,
      message: r.why ? r.why : r.text + ' — ' + (d.formula || ''), ids: r.result === 'pass' ? [] : r.ids || [],
      metric: d.special === 'crit_share' ? r.value : r.num ?? r.value, threshold: d.bands ? d.bands.pass : null };
    f.items = failingItems(f, byId, cpm, r.cpt);
    return f;
  });
}

// per check: [value of one activity, unit, threshold that value is tested against]
const lagsOf = a => (a.preds || []).map(p => p.lag || 0);
const ITEM_RULES = {
  'dcma-missing-logic': a => [(a.preds || []).length, 'predecessors', 1],
  'dcma-missing-successors': () => [0, 'successors', 1],
  'dcma-leads': a => [Math.min(...lagsOf(a)), 'd lag', 0],
  'dcma-lag-presence': a => [Math.max(...lagsOf(a)), 'd lag', 0],
  'dcma-fs-only': a => [[...new Set((a.preds || []).map(p => p.type || 'FS').filter(t => t !== 'FS'))].join(' '), 'link type', 'FS'],
  'dcma-high-float': (a, cpm) => [cpm.TF[a.id], 'd total float', 40],
  'dcma-negative-float': (a, cpm) => [cpm.TF[a.id], 'd total float', 0],
  'dcma-long-duration': a => [a.dur, 'd duration', 20],
  'dcma-short-duration': a => [Object.keys(a.req || {}).length, 'crews on a zero-duration activity', 0],
  'dcma-critical-density': (a, cpm) => [cpm.TF[a.id], 'd total float', 0],
  'dcma-unassigned-work': () => [0, 'crews', 1],
  'dcma-critical-path-test': (a, cpm, cpt) => [cpt ? cpt.finishShift : null, 'd finish shift', cpt ? cpt.actShift : null],
  'dcma-schedule-density': (a, cpm) => [cpm.ES[a.id], 'start day', null],
};

/** Failing-item records { check, item, name, wbs, value, unit, threshold } for one finding. */
export function failingItems(f, byId, cpm, cpt) {
  const rule = ITEM_RULES[f.id];
  return (f.ids || []).map(id => {
    const a = byId.get(id) || { id };
    const [value, unit, threshold] = rule ? rule(a, cpm, cpt) : [null, '', f.threshold];
    return { check: f.id, item: id, name: a.name || '', wbs: a.wbs || '', value, unit, threshold };
  });
}

export function dcmaSummary(findings) {
  const c = { pass: 0, warn: 0, fail: 0 };
  for (const f of findings) c[f.status] = (c[f.status] || 0) + 1;
  return c;
}

/** Overall health score 0–100 = the set composite: Σ weight·(pass 1, warn ½, fail 0) ÷ Σ weight (weight 1 when absent). */
export function dcmaHealthScore(findings) {
  let w = 0, got = 0;
  for (const f of findings || []) {
    if (!['pass', 'warn', 'fail'].includes(f.status)) continue;
    const k = f.weight ?? 1; w += k; got += k * (f.status === 'pass' ? 1 : f.status === 'warn' ? 0.5 : 0);
  }
  return w ? Math.round((100 * got) / w) : null;
}

/** Build a markdown health report from health findings. */
// meta (optional) = { code, version, dataDate, scheme } of the open store version; items tables come from runHealth's `items`
export function buildHealthReportMd(project, cpm, findings, meta) {
  const c = dcmaSummary(findings);
  const score = dcmaHealthScore(findings);
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const lines = [
    '# Schedule Health Report',
    '',
    `**Project:** ${project.name || 'Untitled'}  `,
    ...(meta ? [`**Code:** ${meta.code || '—'} · **Version:** ${meta.version || '—'} · **Data date:** ${meta.dataDate || '—'}  `] : []),
    ...(meta && meta.scheme ? [`**Metric set:** ${meta.scheme}  `] : []),
    `**Generated:** ${now}  `,
    `**Activities:** ${project.activities.length} · **Resources:** ${project.resources.length}  `,
    `**CPM Makespan:** ${cpm ? cpm.makespan : '—'} d  `,
    ...(cpm && cpm.minuteView ? [`**Dates and floats:** ${cpm.p6Stored ? 'as P6 stored them in the file' : 'P6 minute CPM (parity with the file passed)'} · SchedMate health checks, not Acumen Fuse DCMA 14 Point  `] : []),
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
    const icon = f.status === 'pass' ? '✅' : f.status === 'warn' ? '⚠️' : f.status === 'fail' ? '❌' : 'ℹ️';
    lines.push(`### ${icon} ${f.title}`);
    lines.push('');
    lines.push(`**Status:** ${f.status.toUpperCase()}  `);
    lines.push(`**Detail:** ${f.message}  `);
    if (f.threshold != null) lines.push(`**Threshold:** ${f.threshold}  `);
    if (f.ids && f.ids.length) lines.push(`**Flagged activities:** ${f.ids.slice(0, 20).join(', ')}${f.ids.length > 20 ? ` (+${f.ids.length - 20} more)` : ''}  `);
    if (f.status !== 'pass' && f.items && f.items.length) {
      lines.push('', '| ID | Name | WBS | Value | Limit |', '|----|------|-----|-------|-------|');
      for (const i of f.items) lines.push(`| ${i.item} | ${i.name} | ${i.wbs || '—'} | ${i.value == null ? '—' : i.value + ' ' + i.unit} | ${i.threshold ?? '—'} |`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

/** Every failing item as CSV rows (check, status, threshold, id, name, wbs, value, unit, limit). */
export function healthItemsCsv(findings) {
  const q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const rows = [['check', 'status', 'threshold', 'id', 'name', 'wbs', 'value', 'unit', 'limit']];
  for (const f of findings) if (f.status !== 'pass') for (const i of f.items || []) rows.push([f.title, f.status, f.threshold, i.item, i.name, i.wbs, i.value, i.unit, i.threshold]);
  return rows.map(r => r.map(q).join(',')).join('\n') + '\n';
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

// Acumen Fuse's % Near Critical Activities (as the owner's Fuse workbook defines it): incomplete normal + milestone activities (no LOE / WBS summary)
// whose total float, in whole days rounded half to even as Fuse keeps it (fuse.js roundEven; a blank float reads 0), is <= the band, over the same
// population. ASSUMED: band = Fuse's Float Criticality 30 d, as fuse.js. Inline rounding keeps the Fuse library out of this chunk.
export function nearCritical(project, cpm, band = 30) {
  const even = x => { const r = Math.round(x); return Math.abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };
  const pop = (project.activities || []).filter(a => a.status !== 'Complete' && a.kind !== 'LOE');
  const ids = pop.filter(a => even(cpm.TF[a.id] ?? 0) <= band).map(a => a.id);
  return { band, n: ids.length, of: pop.length, pct: pop.length ? ids.length / pop.length : null, ids };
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
