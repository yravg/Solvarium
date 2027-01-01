import { escapeHtml as esc } from '../../util/html.ts';
import { isoOfDay } from '../../util/dates.ts';
import { moneyText } from '../../util/money.ts';
import { activityPctComplete, computeWbsTreeRollups, type WbsActivityLike, type WbsCpmLike, type WbsProjectLike } from '../wbs/wbsRollups.ts';
import { runDcma14, gaoRef, THRESHOLD_SET } from '../quality/dcma14.ts';
import { scheduleOf } from '../quality/schedule.ts';
import { actFinishDay, actStartDay } from '../../util/finishDay.js';
import { deepTemplates } from '../printLab/deep.ts';
import { printContext, type PrintProject } from '../printLab/context.ts';
import { publicationCss, publicationCssText, publicationPalette as palette, reportBars, reportMetrics, reportStack } from './publication.ts';

export type CoreReportKey =
  | 'lookahead'
  | 'milestones'
  | 'variance'
  | 'critical'
  | 'progress'
  | 'dcma'
  | 'wbs-summary';

export interface CoreReportStamp {
  rev?: string;
  dataDate?: string;
  parity?: string;
  version?: string;
  generated?: string;
  author?: string;
  calc?: string;
  demo?: boolean;
}

export interface CoreReportInput {
  project: WbsProjectLike & { dataDate?: number; startDate?: string };
  meta?: { name?: string; rev?: string; dataDate?: string; startDate?: string };
  cpm: WbsCpmLike | null | undefined;
  st?: CoreReportStamp;
  recipient?: string | null;
  nearCriticalDays?: number;
  lookaheadDays?: number;
  source?: string;
}

function parseStartUtc(startISO?: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(startISO || ''));
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return NaN;
}

function fmtDay(day0: number, d: number | null | undefined): string {
  if (!Number.isFinite(day0) || d == null || !Number.isFinite(d)) return '—';
  return isoOfDay(day0, Math.round(Number(d)));
}

function fmtActual(day0: number, val: unknown): string {
  if (val == null || val === '') return '—';
  if (typeof val === 'string') return val.slice(0, 10);
  if (typeof val === 'number') return fmtDay(day0, val);
  return String(val);
}

// MONEY-01: the one on-screen money notation (util/money.ts) - the project's currency code labels every amount, never a hard-coded
// "$" next to coded amounts on other screens; a project without a set code falls back to the house default symbol.
function fmtMoney(v: number, cur?: string): string {
  return moneyText(v, (cur as string) || '£');
}

function statusLabel(act: WbsActivityLike, pct: number): string {
  const st = String(act.status || '').toLowerCase();
  if (pct >= 100 || st === 'complete' || st === 'tk_complete' || act.actualFinish != null) return 'Complete';
  if (pct > 0 || st === 'active' || st === 'in progress' || st === 'tk_active' || act.actualStart != null || act.actStart != null) return 'In Progress';
  return 'Not Started';
}

function renderReportShell(title: string, subtitle: string, kpis: Array<{ label: string; value: string; tone?: 'ok' | 'warn' | 'bad' }>, bodyHtml: string, st?: CoreReportStamp, recipient?: string | null, source = ''): string {
  const footer = [
    st?.rev || '',
    st?.dataDate ? `DD ${st.dataDate}` : '',
    st?.parity ? `parity ${st.parity}` : '',
    st?.version || 'Solvarium 1.5.0',
    st?.generated ? `generated ${st.generated}` : '',
    st?.author ? `by ${st.author}` : '',
  ].filter(Boolean).join(' · ');

  const kpiCards = reportMetrics(kpis.map(k => [k.label, k.value, k.tone]));

  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>
@page{size:A3 landscape;margin:14mm 12mm 15mm;
@top-left{content:${publicationCssText(title)};font:9pt system-ui;color:#4f6567}
@bottom-left{content:${publicationCssText(footer)};font:8pt system-ui;color:#4f6567}
@bottom-right{content:"Page " counter(page) " of " counter(pages);font:8pt system-ui;color:#4f6567}}
body{font:12px/1.45 system-ui,-apple-system,sans-serif;color:#171717;margin:0;padding:16px 20px;background:#ffffff}
h1{font-size:18px;margin:0 0 2px;color:#0f2942}
.cr-sub{font-size:11px;color:#525252;margin:0 0 12px}
.cr-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin:0 0 14px}
.cr-kpi{border:1px solid #d4d4d4;border-radius:6px;padding:7px 10px;background:#f8fafc}
.cr-kpi span{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#525252}
.cr-kpi b{font-size:15px;color:#171717}
.cr-kpi.ok b{color:#2f6b4f}.cr-kpi.warn b{color:#9a6a12}.cr-kpi.bad b{color:#b4451f}
table{border-collapse:collapse;width:100%;font-size:12px}
th,td{border-bottom:1px solid #e5e7eb;padding:5px 7px;text-align:left;vertical-align:top}
thead th{background:#f3f4f6;font-weight:600;color:#374151;border-bottom:1px solid #cbd5e1}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
tr.crit td{color:#b42318;font-weight:600}
tr.wbs-band td{background:#eef2f6;font-weight:700;color:#0f2942}
.badge{display:inline-block;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:600}
.badge.pass,.badge.ok{background:#e6f4ea;color:#1e6b43}
.badge.warn{background:#fef3c7;color:#92400e}
.badge.fail,.badge.bad{background:#fee2e2;color:#b91c1c}
.badge.na{background:#f3f4f6;color:#525252}
footer{margin-top:16px;border-top:1px solid #cbd5e1;padding-top:6px;font:10px monospace;color:#636363}
@media print{footer{display:none}.pub-figure[data-lookahead-plot] svg{max-height:95mm}}
  ${publicationCss}
</style></head><body>
${recipient ? `<div class="cr-sub">For: ${esc(recipient)}</div>` : ''}
<h1>${esc(title)}</h1>
<div class="cr-sub">${esc(subtitle)}</div>
${kpiCards}
${bodyHtml}
${source}
<footer>${esc(footer)}</footer>
</body></html>`;
}

function drivingDetails(project: WbsProjectLike, cpm: WbsCpmLike, startISO: string): string {
  const template = deepTemplates.find(t => t.id === 'deep-driving');
  if (!template) return '';
  const result = template.build(printContext({ project: project as PrintProject, cpm: cpm as any, startISO }));
  const section = result.sections[0];
  return '<h2>Finish-driving network</h2>' + (section?.rows.length
    ? '<p class="pub-note">' + esc(section.rows.map(r => r[0]).join(', ')) + '</p>'
      + '<p class="pub-note">Early-start order across driving branches. Parallel branches may appear together.</p>'
    : '<p class="pub-note">' + esc(result.note || 'No driving activities could be resolved.') + '</p>');
}

export function buildCoreReportHtml(key: CoreReportKey, input: CoreReportInput): string {
  const project = input.project;
  const acts = project.activities || [];
  const cpm = input.cpm || {};
  const S = cpm.S || cpm.ES || {};
  const F = cpm.F || cpm.EF || {};
  const TF = cpm.TF || {};
  const startIso = input.meta?.startDate || project.startDate || '';
  const day0 = parseStartUtc(startIso);
  const observed = /^\d{4}-\d{2}-\d{2}$/.test(input.meta?.dataDate || '') ? Date.parse(input.meta!.dataDate!) : NaN;
  const dd = project.dataDate ?? ((observed - day0) / 86_400_000);
  const projName = input.meta?.name || project.name || 'Schedule';
  const sub = `${projName} · Data Date ${fmtDay(day0, dd)}${input.meta?.rev ? ` · ${input.meta.rev}` : ''}`;

  if (key === 'lookahead') {
    const winDays = input.lookaheadDays ?? 21;
    const from = dd + 1;
    const rows = acts.filter((a) => {
      const pct = activityPctComplete(a);
      if (statusLabel(a, pct) === 'Complete') return false;
      const begin = actStartDay(a, S[a.id]), finish = actFinishDay(a, F[a.id]);
      return Number.isFinite(from) && Number.isFinite(begin) && Number.isFinite(finish) && begin < from + winDays && finish >= from;
    });
    rows.sort((a, b) => String(a.wbs || '').localeCompare(String(b.wbs || '')) || (S[a.id] ?? 0) - (S[b.id] ?? 0));
    const activityById = new Map(acts.map(a => [a.id, a]));
    const waiting = (a: WbsActivityLike): string[] => ((a.preds || []) as Array<{ id: string }>).flatMap(p => {
      const pred = activityById.get(p.id);
      return pred && statusLabel(pred, activityPctComplete(pred)) === 'Complete' ? [] : [pred ? p.id : p.id + ' (unresolved)'];
    });
    const activeRows = rows.slice().sort((a, b) => S[a.id] - S[b.id]).slice(0, 9);
    const scale = (d: number) => 180 + (Math.min(winDays, Math.max(0, d - from)) / winDays) * 450;
    const svgBody = activeRows.map((a, i) => {
      const y = 28 + i * 23, x = scale(actStartDay(a, S[a.id])), end = scale(actFinishDay(a, F[a.id]) + 1);
      const label = a.id + ' ' + (a.name || '');
      const short = label.length > 28 ? label.slice(0, 27) + '…' : label;
      return `<g><title>${esc(label)}</title><text x="0" y="${y + 10}" font-size="11">${esc(short)}</text><rect x="${x}" y="${y}" width="${Math.max(3, end - x)}" height="12" rx="2" fill="${TF[a.id] <= 0 ? palette[3] : palette[0]}"/></g>`;
    }).join('');
    const ticks = [...new Set([...Array.from({ length: Math.ceil(winDays / 7) }, (_, i) => i * 7), winDays - 1])];
    const plot = activeRows.length ? `<figure class="pub-figure" data-lookahead-plot><svg viewBox="0 0 666 ${45 + 23 * activeRows.length}" role="img" aria-label="First upcoming activities on a calendar scale" font-family="system-ui,sans-serif" font-size="12" fill="#172e32">${ticks.map(t => `<line x1="${scale(from + t)}" x2="${scale(from + t)}" y1="19" y2="${36 + activeRows.length * 23}" stroke="#cad9d5"/><text x="${scale(from + t)}" y="14" text-anchor="middle">${esc(fmtDay(day0, from + t).slice(5))}</text>`).join('')}${svgBody}</svg><figcaption>First ${activeRows.length} upcoming activities by start. CPM dates. Red indicates total float ≤ 0.</figcaption></figure>` : '';
    const critCount = rows.filter((a) => Number.isFinite(TF[a.id]) && Number(TF[a.id]) <= 0).length;
    const trs = rows
      .map((a) => {
        const tf = Number.isFinite(TF[a.id]) ? Number(TF[a.id]) : null;
        const pct = Math.round(activityPctComplete(a));
        const res = Object.entries(a.req || {}).filter(([, u]) => Number(u) > 0).map(([k]) => k).join(', ') || '—';
        return `<tr class="${tf != null && tf <= 0 ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td class="num">${Number(a.dur) || 0}d</td><td class="num">${pct}%</td><td>${esc(fmtDay(day0, S[a.id]))}</td><td>${esc(fmtDay(day0, actFinishDay(a, F[a.id])))}</td><td class="num">${tf == null ? '—' : `${tf}d`}</td><td>${esc(res)}</td><td>${esc(waiting(a).join(', ') || '—')}</td></tr>`;
      })
      .join('');
    const tbl = `<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th class="num">Dur</th><th class="num">%</th><th>Start</th><th>Finish</th><th class="num">TF</th><th>Resources</th><th>Open predecessors</th></tr></thead><tbody>${trs || `<tr><td colspan="10">${Number.isFinite(dd) ? 'No incomplete activities overlap this window.' : 'A recorded data date is required.'}</td></tr>`}</tbody></table>`;
    return renderReportShell(
      `${Math.round(winDays / 7)}-Week Look-Ahead Report`,
      `${sub} · Window ${fmtDay(day0, from)} to ${fmtDay(day0, from + winDays - 1)}`,
      [
        { label: 'Window', value: `${Math.round(winDays / 7)} Weeks (${winDays}d)` },
        { label: 'Activities', value: String(rows.length) },
        { label: 'Critical in Window', value: String(critCount), tone: critCount > 0 ? 'bad' : 'ok' },
      ],
      plot + '<p class="pub-note">Open predecessors are recorded unfinished or unresolved links. A link may allow overlap; an open predecessor alone does not establish a blocker.</p>' + tbl,
      input.st,
      input.recipient,
      input.source,
    );
  }

  if (key === 'milestones') {
    const ms = acts.filter((a) => {
      const dur = a.dur;
      const t = String(a.type || a.taskType || a.msKind || '').toLowerCase();
      return !['LOE', 'WBS'].includes(String(a.kind || '')) && (dur === 0 || t.includes('mile') || Boolean(a.milestone));
    });
    ms.sort((a, b) => (F[a.id] ?? S[a.id] ?? 0) - (F[b.id] ?? S[b.id] ?? 0));
    const completeMs = ms.filter((a) => activityPctComplete(a) >= 100).length;
    const lateMs = ms.filter((a) => {
      const bl = a.blFinish;
      const cf = F[a.id] ?? S[a.id];
      return bl != null && cf != null && Number(cf) > Number(bl);
    }).length;
    const trs = ms
      .map((a) => {
        const cf = F[a.id] ?? S[a.id];
        const bl = a.blFinish ?? null;
        const varD = bl != null && cf != null ? Math.round(Number(cf) - Number(bl)) : null;
        const tf = Number.isFinite(TF[a.id]) ? Number(TF[a.id]) : null;
        const pct = activityPctComplete(a);
        const stLbl = statusLabel(a, pct);
        return `<tr class="${tf != null && tf <= 0 ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td>${esc(fmtDay(day0, actFinishDay(a, cf)))}</td><td>${esc(fmtDay(day0, actFinishDay(a, bl)))}</td><td class="num">${varD == null ? '—' : `${varD > 0 ? '+' : ''}${varD}d`}</td><td class="num">${tf == null ? '—' : `${tf}d`}</td><td><span class="badge ${stLbl === 'Complete' ? 'ok' : tf != null && tf <= 0 ? 'bad' : 'na'}">${esc(stLbl)}</span></td></tr>`;
      })
      .join('');
    const tbl = `<table><thead><tr><th>ID</th><th>Milestone</th><th>WBS</th><th>Forecast Date</th><th>Baseline Date</th><th class="num">Variance</th><th class="num">TF</th><th>Status</th></tr></thead><tbody>${trs || '<tr><td colspan="8">No milestones in schedule.</td></tr>'}</tbody></table>`;
    return renderReportShell(
      'Milestone Overview Report',
      sub,
      [
        { label: 'Total Milestones', value: String(ms.length) },
        { label: 'Completed', value: String(completeMs), tone: 'ok' },
        { label: 'Baselines recorded', value: String(ms.filter(a => a.blFinish != null).length) },
        { label: 'Slipping vs BL', value: String(lateMs), tone: lateMs > 0 ? 'bad' : 'ok' },
      ],
      reportStack([{ label: 'Complete', value: completeMs, color: palette[0] }, { label: 'Open', value: ms.length - completeMs, color: palette[2] }]) + tbl,
      input.st,
      input.recipient,
      input.source,
    );
  }

  if (key === 'variance') {
    let slipping = 0;
    let ahead = 0;
    let maxSlip: number | null = null;
    let matched = 0;
    const departures: Array<{label: string; value: number}> = [];
    const trs = acts
      .map((a) => {
        const curS = S[a.id];
        const curF = F[a.id];
        const blS = a.blStart;
        const blF = a.blFinish;
        const fVar = Number.isFinite(blF) && Number.isFinite(curF) ? Math.round(Number(curF) - Number(blF)) : null;
        if (fVar != null) { matched++; if (fVar) departures.push({ label: a.id + ' ' + (a.name || ''), value: fVar }); }
        if (fVar != null && fVar > 0) {
          slipping += 1;
          maxSlip = Math.max(maxSlip ?? 0, fVar);
        } else if (fVar != null && fVar < 0) {
          ahead += 1;
        }
        const badgeCls = (fVar ?? 0) > 0 ? 'bad' : (fVar ?? 0) < 0 ? 'ok' : 'na';
        return `<tr class="${(fVar ?? 0) > 0 ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td>${esc(fmtDay(day0, actStartDay(a, blS)))}</td><td>${esc(fmtDay(day0, actFinishDay(a, blF)))}</td><td>${esc(fmtDay(day0, actStartDay(a, curS)))}</td><td>${esc(fmtDay(day0, actFinishDay(a, curF)))}</td><td class="num"><span class="badge ${badgeCls}">${fVar == null ? '—' : (fVar > 0 ? '+' : '') + fVar + 'd'}</span></td></tr>`;
      })
      .join('');
    const tbl = `<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th>BL Start</th><th>BL Finish</th><th>Current Start</th><th>Current Finish</th><th class="num">Finish Var</th></tr></thead><tbody>${trs || '<tr><td colspan="8">No activities.</td></tr>'}</tbody></table>`;
    return renderReportShell(
      'Baseline Variance Report',
      sub,
      [
        { label: 'Activities', value: String(acts.length) },
        { label: 'Slipping', value: String(slipping), tone: slipping > 0 ? 'bad' : 'ok' },
        { label: 'Ahead', value: String(ahead), tone: 'ok' },
        { label: 'Finish dates matched', value: `${matched}/${acts.length}` },
        { label: 'Max Slip · cd', value: maxSlip == null ? (matched ? '0d' : '—') : `${maxSlip}d`, tone: maxSlip ? 'warn' : 'ok' },
      ],
      reportBars(departures.sort((a, b) => Math.abs(b.value) - Math.abs(a.value)), { label: 'Largest baseline finish movements', caption: 'Current finish less recorded baseline finish · calendar days.', signed: true, adverse: 'positive' }) + tbl,
      input.st,
      input.recipient,
      input.source,
    );
  }

  if (key === 'critical') {
    const lim = Number.isFinite(input.nearCriticalDays) ? Math.max(0, input.nearCriticalDays!) : 10;
    const rows = acts
      .filter((a) => statusLabel(a, activityPctComplete(a)) !== 'Complete' && !['LOE', 'WBS'].includes(String(a.kind || '')) && Number.isFinite(TF[a.id]) && Number(TF[a.id]) <= lim)
      .sort((a, b) => (TF[a.id] ?? 0) - (TF[b.id] ?? 0) || (S[a.id] ?? 0) - (S[b.id] ?? 0));
    const critN = rows.filter((a) => (TF[a.id] ?? 1) <= 0).length;
    const nearN = rows.length - critN;
    const trs = rows
      .map((a) => {
        const tf = Number(TF[a.id] ?? 0);
        const isCrit = tf <= 0;
        return `<tr class="${isCrit ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td class="num">${Number(a.dur) || 0}d</td><td>${esc(fmtDay(day0, S[a.id]))}</td><td>${esc(fmtDay(day0, actFinishDay(a, F[a.id])))}</td><td class="num">${tf}d</td><td><span class="badge ${isCrit ? 'bad' : 'warn'}">${isCrit ? 'Critical' : 'Near-Critical'}</span></td></tr>`;
      })
      .join('');
    const tbl = `<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th class="num">Dur</th><th>Start</th><th>Finish</th><th class="num">TF</th><th>Band</th></tr></thead><tbody>${trs || '<tr><td colspan="8">No critical or near-critical activities.</td></tr>'}</tbody></table>`;
    return renderReportShell(
      `Critical & Near-Critical Report (TF ≤ ${lim}d)`,
      sub,
      [
        { label: 'Critical (TF ≤ 0)', value: String(critN), tone: critN > 0 ? 'bad' : 'ok' },
        { label: `Near-Critical (≤ ${lim}d)`, value: String(nearN), tone: nearN > 0 ? 'warn' : 'ok' },
        { label: 'Total Flagged', value: String(rows.length) },
      ],
      reportStack([{ label: 'Critical', value: critN, color: palette[3] }, { label: 'Near-critical', value: nearN, color: palette[4] }])
        + (input.cpm && startIso ? drivingDetails(project, input.cpm, startIso) : '') + tbl,
      input.st,
      input.recipient,
      input.source,
    );
  }

  if (key === 'progress') {
    let doneCount = 0;
    let activeCount = 0;
    let notStartedCount = 0;
    let durSum = 0;
    let weightedDone = 0;
    const trs = acts
      .map((a) => {
        const dur = Math.max(0, Number(a.dur) || 0);
        const pct = Math.round(activityPctComplete(a));
        const stLbl = statusLabel(a, pct);
        if (stLbl === 'Complete') doneCount += 1;
        else if (stLbl === 'In Progress') activeCount += 1;
        else notStartedCount += 1;
        durSum += dur;
        weightedDone += dur * pct;
        const remVal = a.remDur ?? a.remain;
        const rem = stLbl === 'Complete' ? 0 : (remVal != null && Number.isFinite(Number(remVal)) ? Number(remVal) : Math.round(dur * (1 - pct / 100) * 10) / 10);
        const actS = fmtActual(day0, a.actualStart ?? a.actStart);
        const actF = fmtActual(day0, a.actualFinish ?? a.actFinish);
        const badgeCls = stLbl === 'Complete' ? 'ok' : stLbl === 'In Progress' ? 'warn' : 'na';
        return `<tr><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td><span class="badge ${badgeCls}">${esc(stLbl)}</span></td><td class="num">${dur}d</td><td class="num">${rem}d</td><td class="num">${pct}%</td><td>${esc(actS)}</td><td>${esc(actF)}</td></tr>`;
      })
      .join('');
    const overallPct = durSum > 0 ? Math.round((weightedDone / durSum) * 10) / 10 : null;
    const tbl = `<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th>Status</th><th class="num">Orig Dur</th><th class="num">Rem Dur</th><th class="num">% Comp</th><th>Act Start</th><th>Act Finish</th></tr></thead><tbody>${trs || '<tr><td colspan="9">No activities.</td></tr>'}</tbody></table>`;
    return renderReportShell(
      'Progress Report',
      sub,
      [
        { label: 'Weighted % Complete', value: overallPct == null ? '—' : `${overallPct}%`, tone: (overallPct ?? 0) >= 50 ? 'ok' : 'warn' },
        { label: 'Complete', value: String(doneCount), tone: 'ok' },
        { label: 'In Progress', value: String(activeCount), tone: 'warn' },
        { label: 'Not Started', value: String(notStartedCount) },
      ],
      reportStack([{ label: 'Complete', value: doneCount, color: palette[0] }, { label: 'In progress', value: activeCount, color: palette[1] }, { label: 'Not started', value: notStartedCount, color: palette[2] }]) + tbl
        + '<p class="pub-note">Completion is weighted by original duration. Remaining duration is estimated from percent complete where no remaining duration is recorded.</p>',
      input.st,
      input.recipient,
      input.source,
    );
  }

  if (key === 'dcma') {
    const s = scheduleOf(project, cpm);
    const d14 = runDcma14(s);
    const trs = d14.rows
      .map((r) => {
        const cls = r.result === 'pass' ? 'pass' : r.result === 'warn' ? 'warn' : r.result === 'fail' ? 'fail' : 'na';
        const ids = (r.ids || []).slice(0, 8).join(', ') + ((r.ids || []).length > 8 ? ` +${r.ids.length - 8}` : '');
        return `<tr><td class="num">${r.no}</td><td>${esc(r.name)}</td><td class="num">${esc(r.fmt)}</td><td>${esc(r.thr)}</td><td>${esc(gaoRef(r.no))}</td><td><span class="badge ${cls}">${esc(String(r.result).toUpperCase())}</span></td><td>${esc(ids || '—')}</td></tr>`;
      })
      .join('');
    const tbl = `<p class="cr-sub">${esc(d14.set.text)} · ${esc(THRESHOLD_SET)} · ${esc(d14.denomNote)}</p><table><thead><tr><th class="num">#</th><th>DCMA 14-Point Check</th><th class="num">Value</th><th>Threshold</th><th>GAO BP</th><th>Result</th><th>Flagged Activities</th></tr></thead><tbody>${trs}</tbody></table>`;
    return renderReportShell(
      'Schedule Health — DCMA 14-Point Assessment',
      sub,
      [
        { label: 'Pass', value: String(d14.counts.pass), tone: 'ok' },
        { label: 'Warn', value: String(d14.counts.warn), tone: d14.counts.warn > 0 ? 'warn' : 'ok' },
        { label: 'Fail', value: String(d14.counts.fail), tone: d14.counts.fail > 0 ? 'bad' : 'ok' },
        { label: 'Checks Scored', value: `${d14.rows.length} / 14` },
      ],
      tbl,
      input.st,
      input.recipient,
      input.source,
    );
  }

  // wbs-summary
  const wbsRows = computeWbsTreeRollups(project, cpm, startIso);
  const totalCost = wbsRows.filter((r) => r.depth === 0).reduce((acc, r) => acc + r.totalCost, 0);
  const trs = wbsRows
    .map((r) => {
      const pad = r.depth * 14;
      const cls = r.depth === 0 ? 'wbs-band' : '';
      return `<tr class="${cls}"><td style="padding-left:${7 + pad}px">${esc(r.name)}</td><td class="num">${r.count}</td><td class="num">${r.criticalCount}</td><td>${esc(r.startISO)}</td><td>${esc(r.finishISO)}</td><td class="num">${r.duration == null ? '—' : `${r.duration}d`}</td><td class="num">${r.pctComplete}%</td><td class="num">${esc(fmtMoney(r.totalCost, project.currency))}</td><td class="num">${r.minTotalFloat == null ? '—' : `${r.minTotalFloat}d`}</td></tr>`;
    })
    .join('');
  const tbl = `<table><thead><tr><th>WBS Band</th><th class="num">Activities</th><th class="num">Critical</th><th>Start</th><th>Finish</th><th class="num">Dur</th><th class="num">Weighted %</th><th class="num">Total Cost</th><th class="num">Min TF</th></tr></thead><tbody>${trs || '<tr><td colspan="9">No WBS bands.</td></tr>'}</tbody></table>`;
  return renderReportShell(
    'WBS Summary Report',
    sub,
    [
      { label: 'WBS Bands', value: String(wbsRows.length) },
      { label: 'Total Activities', value: String(acts.length) },
      { label: 'Total Cost', value: fmtMoney(totalCost, project.currency) },
    ],
    reportBars(wbsRows.filter(r => r.depth === 0 && r.count > 0).sort((a, b) => b.criticalCount - a.criticalCount).map(r => ({ label: r.name, value: r.criticalCount })), { label: 'Critical activities by top-level WBS', caption: 'Critical activity counts by top-level WBS.', adverse: 'positive' }) + tbl,
    input.st,
    input.recipient,
    input.source,
  );
}
