import { isAnalysisWasmReady, wasmReportMovement } from '../../engine/analysisWasmBridge.ts';
import { escapeHtml as esc } from '../../util/html.ts';
import { actFinishDay } from '../../util/finishDay.js';
import { scheduleOf } from '../quality/schedule.ts';
import { runDcma14 } from '../quality/dcma14.ts';
import { columnsOf } from '../quality/ribbon.ts';
import { manpowerPeak } from './controlKpis.ts';
import { publicationTable as table, reportBars, reportMetrics, reportStack, publicationPalette as colors } from './publication.ts';

export const PLANNING_REPORTS = [
  { key: 'update-movement', name: 'Update Movement & Float', fmt: 'PDF · HTML', desc: 'Matched update dates, float erosion and added or removed scope' },
  { key: 'logic-exceptions', name: 'Logic Exceptions by WBS & Period', fmt: 'PDF · HTML', desc: 'Locate incomplete-work exceptions and inspect the flagged logic' },
  { key: 'resource-capacity', name: 'Upcoming Resource Capacity', fmt: 'PDF · HTML', desc: 'Next three weeks of demand against known nominal capacity' },
  { key: 'mitigation-compare', name: 'Pre/Post Mitigation Comparison', fmt: 'PDF · HTML', desc: 'Compare matched run percentiles, drivers and sampled cost' },
] as const;

type PlanningKey = typeof PLANNING_REPORTS[number]['key'];
type RiskRun = Record<string, any>;
type ReportInput = Record<string, any>;
const MS = 86_400_000;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const signed = (v: unknown): string => num(v) ? (v > 0 ? '+' : '') + Number(v.toFixed(2)) : '—';
const dateAt = (t: number | null): string => num(t) ? new Date(t * MS).toISOString().slice(0, 10) : '—';
const epoch = (s: string): number => Date.parse(s) / MS;
const note = (s: string): string => `<p class="pub-note">${esc(s)}</p>`;
const vacant = (s: string): string => `<p class="pub-band" data-report-prerequisite>${esc(s)}</p>`;
const rounding = (v: unknown): number | null => num(v) ? Number(v.toFixed(2)) : null;

interface ReportSection {
  html: string;
  ids: string[];
}
function updateMovement(x: ReportInput): ReportSection {
  const previous = x.F.previous;
  if (!previous) return { html: vacant('Open a revision with a solved prior update to compare activity movement.'), ids: [] };
  const oldDay = epoch(previous.startDate), newDay = epoch(x.meta.startDate);
  const a = scheduleOf(x.project, x.F.cpm), b = scheduleOf(previous.project, previous.cpm);
  const now = new Map<string, any>(x.project.activities.map((r: any) => [r.id, r]));
  const then = new Map<string, any>(previous.project.activities.map((r: any) => [r.id, r]));
  const live = (r: any): boolean => !['LOE', 'WBS'].includes(r.kind);
  const ids = [...new Set([...now.keys(), ...then.keys()])].filter(id => {
    const row = now.get(id) || then.get(id);
    return live(row);
  });
  const absFinish = (row: any, snap: any, origin: number): number => {
    const boundary = row && snap.cpm.EF?.[row.id];
    return num(boundary) && num(origin) ? origin + actFinishDay(row, boundary) : NaN;
  };
  const oldFinish = Float64Array.from(ids, id => absFinish(then.get(id), b, oldDay));
  const newFinish = Float64Array.from(ids, id => absFinish(now.get(id), a, newDay));
  const sameFloatBasis = !a.cpm.spiderView && !b.cpm.spiderView && Boolean(a.cpm.minuteView) === Boolean(b.cpm.minuteView);
  const currentFloat = Float64Array.from(ids, id => {
    const r = a.byId.get(id);
    return sameFloatBasis && r?.incomplete && num(r.tf) ? r.tf : NaN;
  });
  const priorFloat = Float64Array.from(ids, id => {
    const r = b.byId.get(id);
    return sameFloatBasis && r?.incomplete && num(r.tf) ? r.tf : NaN;
  });
  const movement = wasmReportMovement(oldFinish, newFinish, priorFloat, currentFloat);
  if (!movement) return { html: vacant('The report analysis engine is unavailable. Reload with the current Rust/WASM engine.'), ids: [] };
  const pairs = ids.flatMap((id, i) => now.has(id) && then.has(id) ? [{
    id, name: now.get(id).name || id, prior: oldFinish[i], current: newFinish[i], finish: movement[2 * i],
    priorFloat: priorFloat[i], float: currentFloat[i], change: movement[2 * i + 1],
  }] : []);
  const added = ids.filter(id => !then.has(id)), removed = ids.filter(id => !now.has(id));
  const erosion = pairs.filter(r => r.change < 0).sort((u, v) => u.change - v.change);
  const changes = pairs.filter(r => r.finish !== 0 || (num(r.change) && r.change !== 0))
    .sort((u, v) => (num(v.finish) ? Math.abs(v.finish) : -1) - (num(u.finish) ? Math.abs(u.finish) : -1));
  const html = reportMetrics([['Matched IDs', pairs.length], ['Finishes moved later', pairs.filter(r => r.finish > 0).length, 'bad'], ['Working float reduced', erosion.length, 'warn'], ['Added / removed', `${added.length} / ${removed.length}`]])
    + reportBars(erosion.map(r => ({ label: `${r.id} ${r.name}`, value: Number(r.change.toFixed(2)) })), { label: 'Largest float erosion', caption: 'Largest losses · current minus prior total float, working days.', signed: true, adverse: 'negative' })
    + `<h2>Changes · ${esc(previous.label)} → ${esc(x.meta.rev)}</h2>`
    + table(['ID', 'Activity', 'Prior finish', 'Current finish', 'Finish Δ cd', 'Prior TF wd', 'Current TF wd', 'TF Δ wd'], changes.map(r => [r.id, r.name, dateAt(r.prior), dateAt(r.current), signed(r.finish), rounding(r.priorFloat), rounding(r.float), signed(r.change)]))
    + (added.length || removed.length ? '<h2>Scope differences</h2>' + table(['ID', 'Activity', 'Match status'], [...added.map(id => [id, now.get(id).name, 'Current only']), ...removed.map(id => [id, then.get(id).name, 'Prior only'])]) : '')
    + note('Matching uses unchanged activity IDs. Finish delta uses calendar dates with each update’s origin. Float delta requires unfinished work and comparable day-grid or P6 minute results. Calendar edits can affect the comparison.');
  return { html, ids: [...new Set([...changes.map(r => r.id), ...added, ...removed])] };
}

function logicExceptions(x: ReportInput): ReportSection {
  const s = scheduleOf(x.project, x.F.cpm);
  const checks = runDcma14(s, x.thresholds);
  const structural = checks.rows.filter(r => [1, 2, 3, 4, 5, 7, 9].includes(r.no));
  const known = new Set<string>(s.acts.filter((r: any) => r.incomplete && !r.loe && r.id).map((r: any) => r.id));
  const exceptions = structural.flatMap(r => [...new Set(r.ids)].filter(id => known.has(id)).map(id => ({ id, rule: r.name, limit: r.thr, status: r.result })));
  const flagged = new Set(exceptions.map(r => r.id));
  const slice = { ...s, acts: s.acts.filter((r: any) => known.has(r.id)) };
  const breakdown = (axis: 'wbs' | 'period') => columnsOf(slice, axis, { startDate: x.meta.startDate }).map(c => {
    const n = c.ids.filter(id => flagged.has(id)).length;
    return { name: c.lbl, n, denom: c.ids.length };
  });
  const rows = breakdown('wbs');
  const periods = breakdown('period');
  const show = (rs: typeof rows) => table(['Group', 'Flagged activities', 'Eligible activities', 'Share'], rs.map(r => [r.name, r.n, r.denom, r.denom ? (100 * r.n / r.denom).toFixed(1) + '%' : null]));
  return { html: reportMetrics([['Flagged activities', flagged.size, 'warn'], ['Incomplete activities screened', known.size], ['Activity / check pairs', exceptions.length]])
    + reportBars(rows.filter(r => r.n).sort((a, b) => b.n - a.n).map(r => ({ label: r.name, value: r.n })), { label: 'Flagged activities by WBS', caption: 'Largest groups · unique flagged activities by WBS.', adverse: 'positive' })
    + '<h2>WBS coverage</h2>' + show(rows) + '<h2>Forecast finish buckets</h2>' + show(periods)
    + '<h2>Exception detail</h2>' + table(['ID', 'Activity', 'WBS', 'Check', 'Rule threshold', 'Project result'],
      exceptions.map(r => [r.id, s.byId.get(r.id)?.name, s.byId.get(r.id)?.wbs, r.rule, r.limit, r.status]))
    + note('One activity can be flagged by several checks. Segment share counts each flagged activity once; it is not a rescored DCMA assessment. Undated activities appear in WBS coverage only.'), ids: [...flagged] };
}

function resourceCapacity(x: ReportInput): ReportSection {
  const project = x.project, startIso = x.meta.startDate;
  const cutoff = project.dataDate ?? (/^\d{4}-\d{2}-\d{2}$/.test(x.meta.dataDate || '') ? epoch(x.meta.dataDate) - epoch(startIso) : NaN);
  const fromDay = cutoff + 1;
  const days = 21;
  if (!num(fromDay) || !num(epoch(startIso))) return { html: vacant('A recorded data date and project origin are required.'), ids: [] };
  if (!isAnalysisWasmReady()) return { html: vacant('The report analysis engine is unavailable.'), ids: [] };
  const result = manpowerPeak({ resources: project.resources, usage: x.F.cpm.usage, startIso, fromDay, days });
  if (!result.ok) return { html: vacant('No CPM resource demand is available to compare with nominal capacities.'), ids: [] };
  const byId = new Map<string, any>((project.resources || []).map((r: any) => [r.id, r]));
  const rows = result.value.rows.map(r => {
    const cap = num(r.cap) && r.cap >= 0 ? r.cap : null;
    const gap = cap != null && num(r.windowPeak) ? rounding(r.windowPeak - cap) : null;
    return { ...r, cap, gap, unit: byId.get(r.id)?.unit ?? 'units' };
  }).sort((a, b) => Number((b.gap ?? 0) > 0) - Number((a.gap ?? 0) > 0) || a.id.localeCompare(b.id));
  const over = rows.filter(r => (r.gap ?? 0) > 0);
  const issues = new Set(over.map(r => r.id));
  const act = project.activities.filter((a: any) => {
    const start = x.F.cpm.ES[a.id], finish = x.F.cpm.EF[a.id];
    return a.status !== 'Complete' && num(start) && num(finish) && start < fromDay + days && finish > fromDay
      && Object.entries(a.req || {}).some(([id, qty]) => issues.has(id) && num(qty) && qty > 0);
  });
  return { html: reportMetrics([['Resources with demand', rows.length], ['Above nominal capacity', over.length, 'bad'], ['Capacity unrecorded', rows.filter(r => r.cap == null).length]])
    + reportStack([{ label: 'Over', value: over.length, color: colors[3] }, { label: 'Within', value: rows.filter(r => r.cap != null && (r.gap ?? 0) <= 0).length, color: colors[0] }, { label: 'Unknown', value: rows.filter(r => r.cap == null).length, color: colors[2] }])
    + `<h2>${dateAt(epoch(startIso) + fromDay)} to ${dateAt(epoch(startIso) + fromDay + days - 1)}</h2>`
    + table(['ID', 'Resource', 'Unit', 'Nominal cap', 'Peak demand', 'Peak date', 'Peak less cap'], rows.map(r => [r.id, r.name, r.unit, r.cap, rounding(r.windowPeak), r.windowIso, r.gap]))
    + '<h2>Assigned work overlapping the window</h2>'
    + table(['ID', 'Activity', 'WBS', 'Flagged resource assignments'], act.map((a: any) => [a.id, a.name, a.wbs, Object.keys(a.req || {}).filter(id => issues.has(id) && a.req[id] > 0).join(', ')]))
    + note('CPM demand uses the unlevelled schedule and nominal capacities. The activities listed overlap the review window and are not identified as the exclusive cause of the peak.'), ids: act.map((a: any) => a.id) };
}

export function comparableMitigation(pre?: RiskRun | null, post?: RiskRun | null): boolean {
  if (!pre?.raw || !post?.raw || pre.run?.cancelled || post.run?.cancelled || !pre.stamp?.sched || !pre.stamp?.cid) return false;
  const a = pre.stamp, b = post.stamp || {};
  return a.mode === 'pre' && b.mode === 'post'
    && a.reportBasis && a.reportBasis === b.reportBasis && a.sched === b.sched && a.cid === b.cid && a.rev === b.rev && a.cost === b.cost && a.rc === b.rc
    && pre.startDate === post.startDate && pre.trackedId === post.trackedId && pre.seed === post.seed && pre.iterations === post.iterations
    && pre.run?.weather === post.run?.weather && pre.run?.correlation === post.run?.correlation;
}
function mitigationCompare(x: ReportInput): ReportSection {
  const { pre, post } = x.mitigation || {};
  if (!comparableMitigation(pre, post)) return { html: vacant('Run pre- and post-mitigation on the same revision, tracked finish, settings, seed and iteration count. Stale or cancelled runs are excluded.'), ids: [] };
  const compare = [10, 50, 80, 90].map(p => [`P${p}`, pre['p' + p], post['p' + p], signed(post.raw[p] - pre.raw[p])]);
  const delta = post.raw[80] - pre.raw[80];
  const hasCost = pre.costP && post.costP;
  const cost = hasCost ? table(['Percentile', 'Pre cost', 'Post cost', 'Post less pre'], [10, 50, 80, 90].map(p => [`P${p}`, rounding(pre.costP[p]), rounding(post.costP[p]), signed(post.costP[p] - pre.costP[p])])) : vacant('Both runs need sampled cost to compare cost percentiles.');
  const preCost = pre.costRisk, postCost = post.costRisk;
  const sameBudget = hasCost && num(preCost?.budget) && preCost.budget === postCost?.budget;
  const costConfidence = sameBudget ? table(['Common budget', 'Pre P(cost ≤ budget)', 'Post P(cost ≤ budget)'], [[rounding(preCost.budget), num(preCost.pBudget) ? (100 * preCost.pBudget).toFixed(1) + '%' : null, num(postCost.pBudget) ? (100 * postCost.pBudget).toFixed(1) + '%' : null]]) : '';
  const prep = new Map<string, number>((pre.tornado?.duration || []).map((r: any) => [r.id, r.value]));
  const postp = new Map<string, number>((post.tornado?.duration || []).map((r: any) => [r.id, r.value]));
  const ids = [...new Set([...prep.keys(), ...postp.keys()])];
  return { html: reportMetrics([['Pre P80', pre.p80], ['Post P80', post.p80], ['P80 change · cd', signed(delta), delta > 0 ? 'bad' : 'ok']])
    + reportBars(compare.map((r, i) => ({ label: r[0], value: post.raw[[10, 50, 80, 90][i]] - pre.raw[[10, 50, 80, 90][i]] })), { label: 'Finish movement after mitigation', caption: 'Post minus pre · calendar days by percentile.', signed: true, adverse: 'positive' })
    + '<h2>Finish confidence</h2>' + table(['Percentile', 'Pre finish', 'Post finish', 'Post less pre · cd'], compare)
    + '<h2>Simulated cost</h2>' + cost + costConfidence
    + '<h2>Schedule sensitivity · SSI</h2>' + table(['Activity ID', 'Pre SSI', 'Post SSI'], ids.map(id => [id, rounding(prep.get(id)), rounding(postp.get(id))]), 'No activity ranking was retained.')
    + note(`${pre.iterations.toLocaleString('en-GB')} iterations per run · seed ${pre.seed} · ${pre.tracked || 'Tracked finish'}. Percentile differences are differences of endpoints. Verify model assumptions and changes with the run records.`), ids };
}

const builders: Record<PlanningKey, (x: ReportInput) => ReportSection> = {
  'update-movement': updateMovement,
  'logic-exceptions': logicExceptions,
  'resource-capacity': resourceCapacity,
  'mitigation-compare': mitigationCompare,
};

export function planningReport(key: string, x: ReportInput): { title: string; html: string; ids: string[] } | null {
  const item = PLANNING_REPORTS.find(r => r.key === key);
  if (!item) return null;
  return { title: item.name, ...builders[item.key](x) };
}
