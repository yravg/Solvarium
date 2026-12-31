import { escapeHtml as esc } from '../../util/html.ts';
import { isoOfDay } from '../../util/dates.ts';
import { moneyText } from '../../util/money.ts';
import { activityPctComplete, computeWbsTreeRollups, type WbsActivityLike, type WbsCpmLike, type WbsProjectLike } from '../wbs/wbsRollups.ts';
import { runDcma14, gaoRef, THRESHOLD_SET } from '../quality/dcma14.ts';
import { scheduleOf } from '../quality/schedule.ts';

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
}

function parseStartUtc(startISO?: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(startISO || ''));
  if (m) return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Date.UTC(2026, 5, 15);
}

function fmtDay(day0: number, d: number | null | undefined): string {
  if (d == null || !Number.isFinite(Number(d))) return '—';
  return isoOfDay(day0, Math.round(Number(d)));
}

function fmtActual(day0: number, val: unknown): string {
  if (val == null || val === '') return '—';
  if (typeof val === 'string') return val.slice(0, 10);
  if (Number.isFinite(Number(val))) return isoOfDay(day0, Math.round(Number(val)));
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

function renderReportShell(title: string, subtitle: string, kpis: Array<{ label: string; value: string; tone?: 'ok' | 'warn' | 'bad' }>, bodyHtml: string, st?: CoreReportStamp, recipient?: string | null): string {
  const footer = [
    st?.rev || '',
    st?.dataDate ? `DD ${st.dataDate}` : '',
    st?.parity ? `parity ${st.parity}` : '',
    st?.version || 'Solvarium 1.5.0',
    st?.generated ? `generated ${st.generated}` : '',
    st?.author ? `by ${st.author}` : '',
  ].filter(Boolean).join(' · ');

  const kpiCards = kpis.length
    ? `<div class="cr-kpis">${kpis
        .map(
          (k) =>
            `<div class="cr-kpi ${k.tone || ''}"><span>${esc(k.label)}</span><b>${esc(k.value)}</b></div>`,
        )
        .join('')}</div>`
    : '';

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{size:A3 landscape;margin:12mm}
body{font:12px/1.45 system-ui,-apple-system,sans-serif;color:#171717;margin:0;padding:16px 20px;background:#ffffff}
h1{font-size:18px;margin:0 0 2px;color:#0f2942}
.cr-sub{font-size:11px;color:#525252;margin:0 0 12px}
.cr-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;margin:0 0 14px}
.cr-kpi{border:1px solid #d4d4d4;border-radius:6px;padding:7px 10px;background:#f8fafc}
.cr-kpi span{display:block;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#525252}
.cr-kpi b{font-size:15px;color:#171717}
.cr-kpi.ok b{color:#2f6b4f}.cr-kpi.warn b{color:#9a6a12}.cr-kpi.bad b{color:#b4451f}
table{border-collapse:collapse;width:100%;font-size:11px}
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
</style></head><body>
${recipient ? `<div class="cr-sub">For: ${esc(recipient)}</div>` : ''}
<h1>${esc(title)}</h1>
<div class="cr-sub">${esc(subtitle)}</div>
${kpiCards}
${bodyHtml}
<footer>${esc(footer)}</footer>
</body></html>`;
}

export function buildCoreReportHtml(key: CoreReportKey, input: CoreReportInput): string {
  const project = input.project;
  const acts = project.activities || [];
  const cpm = input.cpm || {};
  const S = cpm.S || cpm.ES || {};
  const F = cpm.F || cpm.EF || {};
  const TF = cpm.TF || {};
  const startIso = input.meta?.startDate || project.startDate || '2026-06-15';
  const day0 = parseStartUtc(startIso);
  const dd = Number(project.dataDate) || 0;
  const projName = input.meta?.name || project.name || 'Schedule';
  const sub = `${projName} · Data Date ${fmtDay(day0, dd)}${input.meta?.rev ? ` · ${input.meta.rev}` : ''}`;

  if (key === 'lookahead') {
    const winDays = input.lookaheadDays ?? 21;
    let rows = acts.filter((a) => {
      const pct = activityPctComplete(a);
      if (pct >= 100) return false;
      const s = Number.isFinite(S[a.id]) ? Number(S[a.id]) : 0;
      const f = Number.isFinite(F[a.id]) ? Number(F[a.id]) : s + (Number(a.dur) || 0);
      return s <= dd + winDays && f >= dd;
    });
    if (!rows.length) {
      rows = acts.filter((a) => activityPctComplete(a) < 100).slice(0, 20);
    }
    rows.sort((a, b) => String(a.wbs || '').localeCompare(String(b.wbs || '')) || (S[a.id] ?? 0) - (S[b.id] ?? 0));
    const critCount = rows.filter((a) => Number.isFinite(TF[a.id]) && Number(TF[a.id]) <= 0).length;
    const trs = rows
      .map((a) => {
        const tf = Number.isFinite(TF[a.id]) ? Number(TF[a.id]) : null;
        const pct = Math.round(activityPctComplete(a));
        const res = Object.entries(a.req || {}).filter(([, u]) => Number(u) > 0).map(([k]) => k).join(', ') || '—';
        return `<tr class="${tf != null && tf <= 0 ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td class="num">${Number(a.dur) || 0}d</td><td class="num">${pct}%</td><td>${esc(fmtDay(day0, S[a.id]))}</td><td>${esc(fmtDay(day0, F[a.id] != null && (Number(a.dur) || 0) > 0 ? F[a.id] - 1 : F[a.id]))}</td><td class="num">${tf == null ? '—' : `${tf}d`}</td><td>${esc(res)}</td></tr>`;
      })
      .join('');
    const tbl = `<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th class="num">Dur</th><th class="num">%</th><th>Start</th><th>Finish</th><th class="num">TF</th><th>Resources</th></tr></thead><tbody>${trs || '<tr><td colspan="9">No upcoming activities.</td></tr>'}</tbody></table>`;
    return renderReportShell(
      `${Math.round(winDays / 7)}-Week Look-Ahead Report`,
      `${sub} · Window ${fmtDay(day0, dd)} to ${fmtDay(day0, dd + winDays)}`,
      [
        { label: 'Window', value: `${Math.round(winDays / 7)} Weeks (${winDays}d)` },
        { label: 'Activities', value: String(rows.length) },
        { label: 'Critical in Window', value: String(critCount), tone: critCount > 0 ? 'bad' : 'ok' },
      ],
      tbl,
      input.st,
      input.recipient,
    );
  }

  if (key === 'milestones') {
    let ms = acts.filter((a) => {
      const dur = Number(a.dur) || 0;
      const t = String(a.type || a.taskType || a.msKind || '').toLowerCase();
      return dur === 0 || t.includes('mile') || Boolean(a.milestone);
    });
    if (!ms.length && acts.length) {
      const sorted = acts.slice().sort((a, b) => (F[a.id] ?? 0) - (F[b.id] ?? 0));
      ms = [sorted[0], sorted[sorted.length - 1]].filter((v, i, arr) => arr.indexOf(v) === i);
    }
    ms.sort((a, b) => (F[a.id] ?? S[a.id] ?? 0) - (F[b.id] ?? S[b.id] ?? 0));
    const completeMs = ms.filter((a) => activityPctComplete(a) >= 100).length;
    const lateMs = ms.filter((a) => {
      const bl = a.blFinish ?? a.tgtFinish;
      const cf = F[a.id] ?? S[a.id];
      return bl != null && cf != null && Number(cf) > Number(bl);
    }).length;
    const trs = ms
      .map((a) => {
        const cf = F[a.id] ?? S[a.id];
        const bl = a.blFinish ?? a.tgtFinish ?? null;
        const varD = bl != null && cf != null ? Math.round(Number(cf) - Number(bl)) : null;
        const tf = Number.isFinite(TF[a.id]) ? Number(TF[a.id]) : null;
        const pct = activityPctComplete(a);
        const stLbl = statusLabel(a, pct);
        return `<tr class="${tf != null && tf <= 0 ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td>${esc(fmtDay(day0, cf))}</td><td>${esc(fmtDay(day0, bl != null ? Number(bl) : null))}</td><td class="num">${varD == null ? '—' : `${varD > 0 ? '+' : ''}${varD}d`}</td><td class="num">${tf == null ? '—' : `${tf}d`}</td><td><span class="badge ${stLbl === 'Complete' ? 'ok' : tf != null && tf <= 0 ? 'bad' : 'na'}">${esc(stLbl)}</span></td></tr>`;
      })
      .join('');
    const tbl = `<table><thead><tr><th>ID</th><th>Milestone</th><th>WBS</th><th>Forecast Date</th><th>Baseline Date</th><th class="num">Variance</th><th class="num">TF</th><th>Status</th></tr></thead><tbody>${trs || '<tr><td colspan="8">No milestones in schedule.</td></tr>'}</tbody></table>`;
    return renderReportShell(
      'Milestone Overview Report',
      sub,
      [
        { label: 'Total Milestones', value: String(ms.length) },
        { label: 'Completed', value: String(completeMs), tone: 'ok' },
        { label: 'Slipping vs BL', value: String(lateMs), tone: lateMs > 0 ? 'bad' : 'ok' },
      ],
      tbl,
      input.st,
      input.recipient,
    );
  }

  if (key === 'variance') {
    let slipping = 0;
    let ahead = 0;
    let maxSlip = 0;
    const trs = acts
      .map((a) => {
        const curS = S[a.id];
        const curF = F[a.id];
        const blS = a.blStart ?? a.tgtStart ?? curS;
        const blF = a.blFinish ?? a.tgtFinish ?? curF;
        const fVar = blF != null && curF != null ? Math.round(Number(curF) - Number(blF)) : 0;
        if (fVar > 0) {
          slipping += 1;
          if (fVar > maxSlip) maxSlip = fVar;
        } else if (fVar < 0) {
          ahead += 1;
        }
        const badgeCls = fVar > 0 ? 'bad' : fVar < 0 ? 'ok' : 'na';
        return `<tr class="${fVar > 0 ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td>${esc(fmtDay(day0, Number(blS)))}</td><td>${esc(fmtDay(day0, Number(blF)))}</td><td>${esc(fmtDay(day0, curS))}</td><td>${esc(fmtDay(day0, curF))}</td><td class="num"><span class="badge ${badgeCls}">${fVar > 0 ? '+' : ''}${fVar}d</span></td></tr>`;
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
        { label: 'Max Slip', value: `${maxSlip}d`, tone: maxSlip > 0 ? 'warn' : 'ok' },
      ],
      tbl,
      input.st,
      input.recipient,
    );
  }

  if (key === 'critical') {
    const lim = input.nearCriticalDays ?? 10;
    const rows = acts
      .filter((a) => Number.isFinite(TF[a.id]) && Number(TF[a.id]) <= lim)
      .sort((a, b) => (TF[a.id] ?? 0) - (TF[b.id] ?? 0) || (S[a.id] ?? 0) - (S[b.id] ?? 0));
    const critN = rows.filter((a) => (TF[a.id] ?? 1) <= 0).length;
    const nearN = rows.length - critN;
    const trs = rows
      .map((a) => {
        const tf = Number(TF[a.id] ?? 0);
        const isCrit = tf <= 0;
        return `<tr class="${isCrit ? 'crit' : ''}"><td>${esc(a.id)}</td><td>${esc(a.name || a.id)}</td><td>${esc(a.wbs || 'General')}</td><td class="num">${Number(a.dur) || 0}d</td><td>${esc(fmtDay(day0, S[a.id]))}</td><td>${esc(fmtDay(day0, F[a.id] != null && (Number(a.dur) || 0) > 0 ? F[a.id] - 1 : F[a.id]))}</td><td class="num">${tf}d</td><td><span class="badge ${isCrit ? 'bad' : 'warn'}">${isCrit ? 'Critical' : 'Near-Critical'}</span></td></tr>`;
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
      tbl,
      input.st,
      input.recipient,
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
    const overallPct = durSum > 0 ? Math.round((weightedDone / durSum) * 10) / 10 : 0;
    const tbl = `<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th>Status</th><th class="num">Orig Dur</th><th class="num">Rem Dur</th><th class="num">% Comp</th><th>Act Start</th><th>Act Finish</th></tr></thead><tbody>${trs || '<tr><td colspan="9">No activities.</td></tr>'}</tbody></table>`;
    return renderReportShell(
      'Progress Report',
      sub,
      [
        { label: 'Weighted % Complete', value: `${overallPct}%`, tone: overallPct >= 50 ? 'ok' : 'warn' },
        { label: 'Complete', value: String(doneCount), tone: 'ok' },
        { label: 'In Progress', value: String(activeCount), tone: 'warn' },
        { label: 'Not Started', value: String(notStartedCount) },
      ],
      tbl,
      input.st,
      input.recipient,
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
    tbl,
    input.st,
    input.recipient,
  );
}
