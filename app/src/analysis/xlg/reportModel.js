// XLG-10 report models: schedule health (PlanLab style), DCMA 14 point (Fuse style), vessel campaign and scenario comparison, each as plain JSON for the
// Word / PDF writers (workspace/logic/reportFormats.js) and the PowerPoint writer (io/pptxWrite.js). No second calculation: every number comes from the
// function the screen already calls (F85 runHealth + dcmaHealthScore, Dashboard floatHistogram + nearCritical + thresholdCritical, Assurance runDcma14,
// F80 bookTables, the vessel import meta of io/xlsxGantt.js). Pure, no React.
//
//   model   = { title, subtitle, sections: [section] }
//   section = { heading, note?, kpis?: [{ label, value }], cols?: [label], rows?: [[cell]], bullets?: [text], image?: { alt }, pageBreak? }
//
//   healthModel({ project, cpm, findings?, scheme?, fmtDate? })     score, checks, critical path, float spread, top risks
//   dcma14Model({ project, cpm, thresholds? })                      the 14-point table (runDcma14) and one section per failing check
//   vesselModel({ project, cpm, meta })                             per vessel row: active days, bars, platform visits in order; NTP start / finish vs CD
//   scenarioModel({ entries, solve, unit? })                        bookTables Summary + Changes of the scenario book
//   REPORT_TYPES                                                    [{ id, build }] in the order the Reports window lists them
import { runHealth, dcmaHealthScore, dcmaSummary, floatHistogram, nearCritical, schemeLabel } from '../../agent/dcma.js';
import { runDcma14 } from '../quality/dcma14.js';
import { scheduleOf } from '../quality/schedule.js';
import { thresholdCritical } from '../../workspace/logic/critThreshold.js';
import { bookTables } from '../../workspace/logic/scenarioOps.js';
import { addDays, daysBetween } from '../../io/xlsxGantt.js';

const pct = (n, of) => (of ? Math.round((1000 * n) / of) / 10 + '%' : '—');
const RESULT = { pass: 'PASS', warn: 'WARN', fail: 'FAIL', 'n/c': 'N/A', info: 'INFO' };

/** Schedule health: the findings F85 shows (runHealth of the active set), the Dashboard's critical set, float histogram and near-critical share. */
export function healthModel({ project, cpm, findings, scheme, fmtDate = (d) => 'day ' + d }) {
  const f = findings || runHealth(project, cpm, scheme), score = dcmaHealthScore(f), c = dcmaSummary(f), acts = project.activities;
  const tcs = thresholdCritical(project, cpm), crit = acts.filter(a => (tcs ? tcs.has(a.id) : cpm.TF[a.id] === 0)).sort((a, b) => (cpm.ES[a.id] ?? 0) - (cpm.ES[b.id] ?? 0));
  const hist = floatHistogram(project, cpm), nc = nearCritical(project, cpm), n = acts.length || 1;
  const risks = f.filter(x => x.status === 'fail' || x.status === 'warn').sort((a, b) => (a.status === b.status ? (b.weight || 0) - (a.weight || 0) : a.status === 'fail' ? -1 : 1));
  return {
    title: 'Schedule health report' + (project.name ? ' · ' + project.name : ''),
    subtitle: 'Metric set: ' + schemeLabel(scheme || (project.assurance && project.assurance.scheme)) + ' · ' + acts.length + ' activities · CPM finish ' + fmtDate(Math.max(0, cpm.makespan - 1)),
    sections: [
      { heading: 'Summary', kpis: [{ label: 'Health score', value: score == null ? '—' : score + '/100' }, { label: 'Pass · warn · fail', value: c.pass + ' · ' + c.warn + ' · ' + c.fail },
        { label: 'Critical activities', value: crit.length + ' (' + Math.round((crit.length / n) * 100) + '%)' }, { label: 'Duration', value: cpm.makespan + ' d' },
        { label: 'Near-critical', value: nc.pct == null ? '—' : pct(nc.n, nc.of) }] },
      { heading: 'Health checks', cols: ['#', 'Check', 'Result', 'Detail', 'Activities'], rows: f.map(x => [x.no ? '#' + x.no : '', x.title, RESULT[x.status] || x.status, x.message, (x.ids || []).length]) },
      { heading: 'Critical path', note: crit.length > 40 ? 'First 40 of ' + crit.length + ' by early start.' : '', cols: ['ID', 'Activity', 'Start', 'Finish', 'Total float'],
        rows: crit.slice(0, 40).map(a => [a.id, a.name, fmtDate(cpm.ES[a.id] ?? 0), fmtDate(Math.max(cpm.ES[a.id] ?? 0, (cpm.EF[a.id] ?? 0) - 1)), cpm.TF[a.id]]) },
      { heading: 'Float spread', cols: ['Total float', 'Activities', 'Share'], rows: hist.map(b => [b.label, b.count, pct(b.count, n)]), image: { alt: 'Float distribution chart' } },
      { heading: 'Top risks', bullets: [...risks.slice(0, 6).map(x => RESULT[x.status] + ' · ' + x.title + ': ' + x.message),
        ...(nc.pct == null ? [] : [nc.n + ' of ' + nc.of + ' open activities within ' + nc.band + ' d of float (' + pct(nc.n, nc.of) + ').'])].concat(risks.length ? [] : ['No failing or warning check.']) },
    ],
  };
}

/** DCMA 14 point, Fuse style: the Assurance 14-point table (runDcma14 on scheduleOf), thresholds, pass / fail and the activity count per check. */
export function dcma14Model({ project, cpm, thresholds }) {
  const res = runDcma14(scheduleOf(project, cpm), thresholds), c = res.counts, bad = res.rows.filter(r => (r.result === 'fail' || r.result === 'warn') && r.ids.length);
  const byId = new Map(project.activities.map(a => [a.id, a]));
  return {
    title: 'DCMA 14 point assessment' + (project.name ? ' · ' + project.name : ''),
    subtitle: 'Threshold set: ' + res.set.text + ' · ' + res.denomNote,
    sections: [
      { heading: 'Result', kpis: [{ label: 'Pass', value: c.pass }, { label: 'Warn', value: c.warn }, { label: 'Fail', value: c.fail }, { label: 'Not computable', value: c['n/c'] }] },
      { heading: 'Metrics', cols: ['#', 'Check', 'Num', 'Denom', 'Value', 'Threshold', 'Result', 'Activities'],
        rows: res.rows.map(r => [r.no, r.name, r.num ?? '—', r.den ?? '—', r.fmt, r.thr, RESULT[r.result] || r.result, r.ids.length]) },
      ...bad.map(r => ({ heading: String(r.no).padStart(2, '0') + ' ' + r.name + ' · ' + RESULT[r.result], note: 'Threshold ' + r.thr + ' · ' + r.ids.length + ' flagged' + (r.ids.length > 30 ? ', first 30 listed' : '') + '.',
        cols: ['ID', 'Activity', 'WBS'], rows: r.ids.slice(0, 30).map(id => [id, (byId.get(id) || {}).name || '', (byId.get(id) || {}).wbs || '']) })),
    ],
  };
}

// a platform code in a bar label, as a whole token (the NTP sheet's "Wellhead Platform" column, io/xlsxGantt.js readPlatforms)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const cdOf = (p) => { const k = Object.keys(p).find(h => /\bCD\b|contract/i.test(h) && ISO.test(String(p[h]))); return k ? p[k] : null; };

/** Vessel campaign of an imported vessel Gantt (meta from io/xlsxGantt.js ganttToProject): dates are the CPM on screen from meta.day0, so a pushed bar shows its new dates. */
export function vesselModel({ project, cpm, meta }) {
  const day0 = meta.day0, date = (d) => addDays(day0, d), rows = Object.keys((meta.layout && meta.layout.vessels) || {});
  const codes = (meta.platforms || []).map(p => ({ p, re: new RegExp('(^|[^A-Za-z0-9])' + esc(p.code) + '($|[^A-Za-z0-9])') }));
  const platOf = (label) => codes.filter(x => x.re.test(label)).map(x => x.p.code);
  const bars = (rid) => project.activities.filter(a => a.req && a.req[rid] && a.id !== 'START').sort((a, b) => cpm.ES[a.id] - cpm.ES[b.id]);
  const perVessel = rows.map(rid => {
    const bs = bars(rid), visits = [];
    for (const a of bs) for (const c of platOf(a.name || '')) if (visits[visits.length - 1] !== c) visits.push(c);
    const name = (project.resources.find(r => r.id === rid) || {}).name || rid;
    return { rid, name, bs, visits, days: bs.reduce((s, a) => s + a.dur, 0) };
  });
  const span = (code) => { let s = null, f = null; for (const v of perVessel) for (const a of v.bs) if (platOf(a.name || '').includes(code)) { s = s == null ? cpm.ES[a.id] : Math.min(s, cpm.ES[a.id]); f = f == null ? cpm.EF[a.id] - 1 : Math.max(f, cpm.EF[a.id] - 1); } return s == null ? null : { s, f }; };
  const ntp = (meta.platforms || []).map(p => { const x = span(p.code), cd = cdOf(p), fin = x ? date(x.f) : null; return [p.code, x ? date(x.s) : '—', fin || '—', cd || '—', cd && fin ? daysBetween(fin, cd) : '—']; });
  const all = perVessel.flatMap(v => v.bs), first = all.length ? Math.min(...all.map(a => cpm.ES[a.id])) : 0, last = all.length ? Math.max(...all.map(a => cpm.EF[a.id] - 1)) : 0;
  return {
    title: 'Vessel campaign' + (project.name ? ' · ' + project.name : ''),
    subtitle: perVessel.length + ' vessel rows · ' + all.length + ' bars · ' + (all.length ? date(first) + ' to ' + date(last) : 'no bars'),
    sections: [
      { heading: 'Campaign', kpis: [{ label: 'Vessels', value: perVessel.length }, { label: 'Bars', value: all.length }, { label: 'Vessel days', value: perVessel.reduce((s, v) => s + v.days, 0) }, { label: 'Platforms', value: codes.length }] },
      { heading: 'Vessels', cols: ['Vessel', 'Active days', 'Bars', 'First start', 'Last finish', 'Platform visits'],
        rows: perVessel.map(v => [v.name, v.days, v.bs.length, v.bs.length ? date(cpm.ES[v.bs[0].id]) : '—', v.bs.length ? date(Math.max(...v.bs.map(a => cpm.EF[a.id] - 1))) : '—', v.visits.join(' > ') || '—']), image: { alt: 'Vessel movement map (Vessel movement window)' } },
      ...(ntp.length ? [{ heading: 'Platforms: NTP vs CD date', note: 'Start and finish = first and last bar naming the platform; float = CD date minus finish, calendar days, negative = late.', cols: ['Platform', 'Start', 'Finish', 'CD date', 'Float (d)'], rows: ntp }]
        : [{ heading: 'Platforms', bullets: ['No NTP sheet in the workbook: platform visits and CD dates are not available.'] }]),
    ],
  };
}

/** Scenario comparison: the Summary and Changes tables of the F80 scenario book (scenarioOps.bookTables), first entry = reference. */
export function scenarioModel({ entries, solve, unit = 'd' }) {
  const [sum, chg] = bookTables(entries, solve, unit), body = sum.rows.slice(1), keep = [0, 5, 6, 7, 8, 9, 10, 11]; // scenario, finish, duration, change, cost, cost change, critical, edits
  const best = body.length ? body.reduce((m, r) => (r[6] < m[6] ? r : m)) : null;
  return {
    title: 'Scenario comparison',
    subtitle: entries.length + ' schedules · reference ' + (entries[0] ? entries[0].name : '—'),
    sections: [
      { heading: 'Result', kpis: [{ label: 'Scenarios', value: Math.max(0, entries.length - 1) }, { label: 'Reference finish', value: body[0] ? body[0][5] : '—' }, { label: 'Earliest finish', value: best ? best[0] + ' · ' + best[5] : '—' }] },
      { heading: 'Summary', cols: keep.map(i => sum.rows[0][i]), rows: body.map(r => keep.map(i => r[i])) },
      { heading: 'Changes', note: chg.rows.length > 61 ? 'First 60 of ' + (chg.rows.length - 1) + ' edits.' : '', cols: chg.rows[0], rows: chg.rows.slice(1, 61) },
    ],
  };
}

export const REPORT_TYPES = [
  { id: 'health', build: healthModel },
  { id: 'dcma14', build: dcma14Model },
  { id: 'vessel', build: vesselModel },
  { id: 'scenario', build: scenarioModel },
];
