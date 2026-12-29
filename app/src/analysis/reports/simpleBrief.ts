import { finishDayOf } from '../../util/finishDay.js';
import { isoAddDays } from '../../util/dates.ts';
import { buildCalendarWeekLoad } from '../../workspace/logic/simpleMitigation.js';
import { effectiveActualCost, effectivePct } from '../progress/progressModel.ts';
import { wasmSimpleBriefKpis, wasmSimpleBriefScurve } from '../../engine/analysisWasmBridge.ts';

export interface SimpleBriefActivity {
  id: string;
  name?: string;
  wbs?: string;
  dur?: number;
  pct?: number;
  cost?: number;
  blFinish?: number | null;
  milestone?: boolean;
  preds?: Array<{ id: string; type?: string; lag?: number }>;
  req?: Record<string, number>;
  [key: string]: unknown;
}

export interface SimpleBriefProject {
  name?: string;
  code?: string;
  dataDate?: number;
  activities?: SimpleBriefActivity[];
  [key: string]: unknown;
}

export interface SimpleBriefCpm {
  ok?: boolean;
  makespan: number;
  makespanWd?: number;
  S?: Record<string, number>;
  F?: Record<string, number>;
  TF?: Record<string, number>;
  overloads?: unknown[];
}

export interface SimpleBriefHealthItem {
  no?: number | null;
  name?: string;
  status?: string;
  detail?: string;
  value?: string | number;
}

export interface SimpleKpis {
  total: number;
  critical: number;
  criticalList: SimpleBriefActivity[];
  overloads: number;
  makespanWd: number;
  finishISO: string;
  blFinishISO: string;
  varianceDays: number | null;
  dd: number;
  ddISO: string;
  bac: number;
  ev: number;
  pv: number;
  ac: number;
  sv: number;
  cv: number | null;
  spi: number | null;
  cpi: number | null;
  eac: number | null;
  etc: number | null;
  vac: number | null;
  dcmaPass: number;
  dcmaTotal: number;
  avgPct: number;
}

export interface LookaheadRow {
  id: string;
  name: string;
  wbs: string;
  dur: number;
  pct: number;
  startISO: string;
  finishISO: string;
  tf: number;
  critical: boolean;
  resources: string;
}

export interface SCurvePoint {
  idx: number;
  day: number;
  label: string;
  plannedPct: number;
  earnedPct: number | null;
}

export interface StatusPackRisk {
  id: string;
  tone: 'ok' | 'warn' | 'bad';
  text: string;
}

export interface StatusPackMilestone {
  id: string;
  name: string;
  wbs: string;
  blISO: string;
  fcstISO: string;
  varianceDays: number | null;
  tone: 'acc' | 'bad' | 'ok';
}

export interface StatusPack {
  kpis: SimpleKpis;
  rag: { status: string; tone: string; reason: string };
  topRisks: StatusPackRisk[];
  milestones: StatusPackMilestone[];
  lookahead3W: LookaheadRow[];
  scurve: SCurvePoint[];
  topBottleneck: unknown;
}

const ESC_MAP: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const esc = (s: unknown): string => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ESC_MAP[c] || c);
const fmtDay = (startISO: string, day: number | null | undefined): string => {
  if (day == null || !Number.isFinite(day)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(day)); } catch { return 'Day ' + day; }
};

export function computeSimpleKpis(
  project: SimpleBriefProject | null | undefined,
  cpm: SimpleBriefCpm | null | undefined,
  health: SimpleBriefHealthItem[] = [],
  startISO = '2026-06-15',
): SimpleKpis {
  const acts = (project && project.activities) || [];
  const total = acts.length;
  const crit = acts.filter((a) => cpm && cpm.TF && cpm.TF[a.id] <= 0);
  const overloads = (cpm && cpm.overloads) || [];
  const dd = Number.isFinite(project && project.dataDate) ? (project!.dataDate as number) : 0;
  const finishISO = cpm && cpm.ok ? fmtDay(startISO, finishDayOf(cpm.makespan)) : '—';
  const ddISO = fmtDay(startISO, dd);
  const scored = (health || []).filter((h) => h.no != null);
  const dcmaPass = scored.filter((h) => h.status === 'pass').length;
  if (total > 0) {
    const costs = new Float64Array(total);
    const pcts = new Float64Array(total);
    const actualCosts = new Float64Array(total);
    const blStarts = new Float64Array(total);
    const blFinishes = new Float64Array(total);
    const schedStarts = new Float64Array(total);
    const schedFinishes = new Float64Array(total);
    const tfs = new Float64Array(total);
    for (let i = 0; i < total; i++) {
      const a = acts[i];
      costs[i] = Number(a.cost || 0);
      pcts[i] = effectivePct(a);
      actualCosts[i] = effectiveActualCost(a, null);
      blStarts[i] = a.blStart != null ? Number(a.blStart) : NaN;
      blFinishes[i] = a.blFinish != null ? Number(a.blFinish) : NaN;
      schedStarts[i] = cpm && cpm.S ? Number(cpm.S[a.id] ?? 0) : 0;
      schedFinishes[i] = cpm && cpm.F ? Number(cpm.F[a.id] ?? 0) : 0;
      tfs[i] = cpm && cpm.TF ? Number(cpm.TF[a.id] ?? 1) : 1;
    }
    const raw = wasmSimpleBriefKpis(
      costs, pcts, actualCosts, blStarts, blFinishes, schedStarts, schedFinishes, tfs, dd,
      cpm && cpm.ok ? finishDayOf(cpm.makespan) : NaN,
    );
    if (raw) {
      const blFinishDay = Number.isNaN(raw[11]) ? null : raw[11];
      return {
        total, critical: crit.length, criticalList: crit, overloads: overloads.length,
        makespanWd: (cpm && (cpm.makespanWd ?? cpm.makespan)) || 0,
        finishISO, blFinishISO: blFinishDay != null ? fmtDay(startISO, blFinishDay) : '—',
        varianceDays: Number.isNaN(raw[12]) ? null : raw[12], dd, ddISO,
        bac: raw[0], ev: raw[1], pv: raw[2], ac: raw[3], sv: raw[4],
        cv: Number.isNaN(raw[5]) ? null : raw[5],
        spi: Number.isNaN(raw[6]) ? null : raw[6],
        cpi: Number.isNaN(raw[7]) ? null : raw[7],
        eac: Number.isNaN(raw[8]) ? null : raw[8],
        etc: Number.isNaN(raw[9]) ? null : raw[9],
        vac: Number.isNaN(raw[10]) ? null : raw[10],
        dcmaPass, dcmaTotal: scored.length || 14, avgPct: raw[14],
      };
    }
  }
  let blFinishDay: number | null = null;
  let bac = 0, ev = 0, pv = 0, ac = 0;
  for (const a of acts) {
    if (a.blFinish != null) blFinishDay = blFinishDay == null ? a.blFinish : Math.max(blFinishDay, a.blFinish);
    const c = Number(a.cost || 0);
    bac += c;
    const pct = Math.max(0, Math.min(100, effectivePct(a))) / 100;
    ev += c * pct;
    ac += effectiveActualCost(a, null);
    const s = a.blStart != null ? Number(a.blStart) : (cpm && cpm.S ? cpm.S[a.id] : 0);
    const f = a.blFinish != null ? Number(a.blFinish) : (cpm && cpm.F ? cpm.F[a.id] : 0);
    const planPct = f <= s ? (dd >= f ? 1 : 0) : f <= dd ? 1 : s >= dd ? 0 : (dd - s) / Math.max(1, f - s);
    pv += c * planPct;
  }
  const blFinishISO = blFinishDay != null ? fmtDay(startISO, blFinishDay) : '—';
  const varianceDays = blFinishDay != null && cpm && cpm.ok ? Math.round(finishDayOf(cpm.makespan) - blFinishDay) : null;
  const sv = Math.round((ev - pv) * 100) / 100;
  const cv = ac > 0 ? Math.round((ev - ac) * 100) / 100 : null;
  const spi = pv > 0 ? +(ev / pv).toFixed(2) : null;
  const cpi = ac > 0 ? +(ev / ac).toFixed(2) : null;
  const eac = ac > 0 && cpi && cpi > 0 ? Math.round((ac + (bac - ev) / cpi) * 100) / 100 : null;
  const etc = eac != null ? Math.round((eac - ac) * 100) / 100 : null;
  const vac = eac != null ? Math.round((bac - eac) * 100) / 100 : null;
  const avgPct = total ? Math.round(acts.reduce((s, a) => s + effectivePct(a), 0) / total) : 0;
  return {
    total, critical: crit.length, criticalList: crit, overloads: overloads.length,
    makespanWd: (cpm && (cpm.makespanWd ?? cpm.makespan)) || 0,
    finishISO, blFinishISO, varianceDays, dd, ddISO, bac, ev, pv, ac, sv, cv, spi, cpi, eac, etc, vac,
    dcmaPass, dcmaTotal: scored.length || 14, avgPct,
  };
}

export function buildLookaheadRows(
  project: SimpleBriefProject | null | undefined,
  cpm: SimpleBriefCpm | null | undefined,
  startISO = '2026-06-15',
  horizonDays = 21,
): LookaheadRow[] {
  const acts = (project && project.activities) || [];
  const dd = Number.isFinite(project && project.dataDate) ? (project!.dataDate as number) : 0;
  const end = dd + horizonDays;
  return acts
    .filter((a) => {
      const s = cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : 0;
      return Number(a.pct || 0) < 100 && s <= end && f >= dd;
    })
    .map((a) => {
      const s = cpm && cpm.S ? cpm.S[a.id] : 0;
      const f = cpm && cpm.F ? cpm.F[a.id] : 0;
      const tf = cpm && cpm.TF ? cpm.TF[a.id] : 0;
      return {
        id: a.id, name: a.name || a.id, wbs: a.wbs || 'General', dur: a.dur || 0,
        pct: Number(a.pct || 0), startISO: fmtDay(startISO, s), finishISO: fmtDay(startISO, f),
        tf, critical: tf <= 0, resources: Object.keys(a.req || {}).join(', ') || '—',
      };
    })
    .sort((a, b) => a.startISO.localeCompare(b.startISO) || a.id.localeCompare(b.id));
}

export function computeStatusPack(
  project: SimpleBriefProject | null | undefined,
  cpm: SimpleBriefCpm | null | undefined,
  health: SimpleBriefHealthItem[] = [],
  startISO = '2026-06-15',
): StatusPack {
  const kpis = computeSimpleKpis(project, cpm, health, startISO);
  const acts = (project && project.activities) || [];
  const load = buildCalendarWeekLoad(project, cpm, startISO) as { bottlenecks: Array<{ resId: string; callout: string }>; topBottleneck: unknown };

  let ragStatus = 'On Track';
  let ragTone = 'ok';
  let ragReason = 'Schedule and crew demand are within baseline limits.';
  if ((kpis.varianceDays != null && kpis.varianceDays > 5) || (kpis.spi != null && kpis.spi < 0.85) || load.bottlenecks.length >= 2) {
    ragStatus = 'Late';
    ragTone = 'bad';
    ragReason = kpis.varianceDays != null && kpis.varianceDays > 0
      ? `Forecast finish is +${kpis.varianceDays}d behind baseline with ${load.bottlenecks.length} overloaded crew pool(s).`
      : `${load.bottlenecks.length} crew pool(s) overloaded; recovery action required.`;
  } else if ((kpis.varianceDays != null && kpis.varianceDays > 0) || kpis.overloads > 0 || load.bottlenecks.length > 0 || (kpis.spi != null && kpis.spi < 0.95)) {
    ragStatus = 'At Risk';
    ragTone = 'warn';
    ragReason = kpis.varianceDays != null && kpis.varianceDays > 0
      ? `Forecast finish +${kpis.varianceDays}d vs baseline; monitor critical drivers and crew peaks.`
      : `${load.bottlenecks.length || kpis.overloads} active resource peak(s) need mitigation.`;
  }

  const risks: StatusPackRisk[] = [];
  const slipped = acts
    .filter((a) => a.blFinish != null && cpm && cpm.F && a.id in cpm.F)
    .map((a) => ({ a, slip: Math.round(cpm!.F![a.id] - (a.blFinish as number)), tf: cpm!.TF ? cpm!.TF[a.id] : 0 }))
    .filter((x) => x.slip > 0)
    .sort((x, y) => y.slip - x.slip || x.tf - y.tf);
  for (const s of slipped.slice(0, 2)) {
    risks.push({
      id: s.a.id,
      tone: s.tf <= 0 ? 'bad' : 'warn',
      text: `${s.a.id} (${s.a.name}) slipped +${s.slip}d vs baseline (TF ${s.tf}d, ${Number(s.a.pct || 0)}% complete).`,
    });
  }
  for (const b of load.bottlenecks.slice(0, 2)) {
    if (risks.length >= 3) break;
    risks.push({
      id: b.resId,
      tone: 'bad',
      text: b.callout,
    });
  }
  if (risks.length < 3) {
    const failedDcma = (health || []).filter((h) => h.no != null && h.status === 'fail');
    for (const h of failedDcma) {
      if (risks.length >= 3) break;
      risks.push({
        id: 'DCMA-' + h.no,
        tone: 'warn',
        text: `DCMA #${h.no} ${h.name || ''}: ${h.detail || h.value || 'needs review'}.`,
      });
    }
  }
  if (risks.length < 3) {
    for (const a of kpis.criticalList) {
      if (risks.length >= 3) break;
      if (risks.some((r) => r.id === a.id)) continue;
      risks.push({
        id: a.id,
        tone: 'warn',
        text: `Critical driver ${a.id} (${a.name}) has 0d float — finishes ${fmtDay(startISO, cpm && cpm.F ? cpm.F[a.id] : 0)}.`,
      });
    }
  }

  let mileActs = acts.filter((a) => a.milestone || Number(a.dur || 0) === 0);
  if (!mileActs.length) {
    mileActs = kpis.criticalList.slice(-5);
  }
  const milestones: StatusPackMilestone[] = mileActs.slice(0, 8).map((a) => {
    const f = cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : 0;
    const bl = a.blFinish != null ? a.blFinish : null;
    const varDays = bl != null ? Math.round(f - bl) : null;
    return {
      id: a.id,
      name: a.name || a.id,
      wbs: a.wbs || 'General',
      blISO: bl != null ? fmtDay(startISO, bl) : '—',
      fcstISO: fmtDay(startISO, f),
      varianceDays: varDays,
      tone: varDays == null ? 'acc' : varDays > 0 ? 'bad' : 'ok',
    };
  });

  const lookahead3W = buildLookaheadRows(project, cpm, startISO, 21).slice(0, 10);

  const span = Math.max(7, Math.ceil((cpm && cpm.makespan) || 60));
  const pointsCount = 8;
  const dd = Number.isFinite(project && project.dataDate) ? (project!.dataDate as number) : 0;
  const scurve: SCurvePoint[] = [];
  const scCosts = new Float64Array(acts.length);
  const scDurs = new Float64Array(acts.length);
  const scPcts = new Float64Array(acts.length);
  const scStarts = new Float64Array(acts.length);
  const scFinishes = new Float64Array(acts.length);
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    scCosts[i] = Number(a.cost || 0);
    scDurs[i] = Number(a.dur || 1);
    scPcts[i] = effectivePct(a);
    const s = a.blStart != null ? Number(a.blStart) : (cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0);
    scStarts[i] = s;
    scFinishes[i] = a.blFinish != null ? Number(a.blFinish) : (cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : s);
  }
  const scRaw = wasmSimpleBriefScurve(scCosts, scDurs, scPcts, scStarts, scFinishes, dd, span, pointsCount);
  if (scRaw) {
    for (let i = 0; i <= pointsCount; i++) {
      const day = scRaw[i * 3];
      const ep = scRaw[i * 3 + 2];
      scurve.push({
        idx: i,
        day,
        label: i === 0 ? 'Start' : `W${Math.max(1, Math.ceil(day / 7))}`,
        plannedPct: scRaw[i * 3 + 1],
        earnedPct: Number.isNaN(ep) ? null : ep,
      });
    }
  } else {
    const totalWeight = acts.reduce((s, a) => s + Math.max(1, Number(a.cost || 0) || Number(a.dur || 1) * 1000), 0) || 1;
    for (let i = 0; i <= pointsCount; i++) {
      const day = Math.round((span * i) / pointsCount);
      const withinDd = dd > 0 ? day <= dd : day === 0;
      let planW = 0;
      let earnW = 0;
      for (const a of acts) {
        const w = Math.max(1, Number(a.cost || 0) || Number(a.dur || 1) * 1000);
        const s = a.blStart != null ? Number(a.blStart) : (cpm && cpm.S && a.id in cpm.S ? cpm.S[a.id] : 0);
        const f = a.blFinish != null ? Number(a.blFinish) : (cpm && cpm.F && a.id in cpm.F ? cpm.F[a.id] : s);
        const frac = f <= s ? (day >= f ? 1 : 0) : f <= day ? 1 : s >= day ? 0 : (day - s) / Math.max(1, f - s);
        planW += w * frac;
        if (withinDd) {
          const actPct = Math.max(0, Math.min(100, effectivePct(a))) / 100;
          const ddFrac = dd > 0 ? Math.min(1, day / Math.max(1, dd)) : 1;
          earnW += w * actPct * ddFrac;
        }
      }
      const plannedPct = Math.min(100, Math.round((planW / totalWeight) * 100));
      const earnedPct = withinDd ? Math.min(100, Math.round((earnW / totalWeight) * 100)) : null;
      scurve.push({
        idx: i,
        day,
        label: i === 0 ? 'Start' : `W${Math.max(1, Math.ceil(day / 7))}`,
        plannedPct,
        earnedPct,
      });
    }
  }

  return {
    kpis,
    rag: { status: ragStatus, tone: ragTone, reason: ragReason },
    topRisks: risks.slice(0, 3),
    milestones,
    lookahead3W,
    scurve,
    topBottleneck: load.topBottleneck,
  };
}

export function buildStatusPackTsv(pack: StatusPack, project: SimpleBriefProject | null | undefined): string {
  const k = pack.kpis;
  const lines = [
    ['Section', 'Metric / ID', 'Detail', 'Baseline / Target', 'Forecast / Status', 'Variance'].join('\t'),
    ['Summary', 'Project', (project && project.name) || 'Schedule', `BL ${k.blFinishISO}`, `Fcst ${k.finishISO}`, k.varianceDays != null ? `${k.varianceDays > 0 ? '+' : ''}${k.varianceDays}d` : '0d'].join('\t'),
    ['Summary', 'Health (RAG)', pack.rag.status, `DD ${k.ddISO}`, pack.rag.reason, `DCMA ${k.dcmaPass}/${k.dcmaTotal}`].join('\t'),
    ['Summary', 'Critical / Overloads', `${k.critical}/${k.total} critical`, `${k.overloads} overloads`, k.spi != null ? `SPI ${k.spi} / CPI ${k.cpi}` : `${k.avgPct}% avg`, ''].join('\t'),
  ];
  for (const r of pack.topRisks || []) {
    lines.push(['Top Risk', r.id, r.text, '', r.tone.toUpperCase(), ''].join('\t'));
  }
  for (const m of pack.milestones || []) {
    lines.push(['Milestone', m.id, m.name, m.blISO, m.fcstISO, m.varianceDays != null ? `${m.varianceDays > 0 ? '+' : ''}${m.varianceDays}d` : '—'].join('\t'));
  }
  for (const l of pack.lookahead3W || []) {
    lines.push(['3W Lookahead', l.id, l.name, l.startISO, l.finishISO, l.resources].join('\t'));
  }
  return lines.join('\n');
}

export function buildSCurveSvgMarkup(points: SCurvePoint[] | null | undefined): string {
  const pts = Array.isArray(points) && points.length ? points : [];
  if (!pts.length) return '';
  const W = 440, H = 130, padL = 30, padR = 12, padT = 12, padB = 22;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const n = Math.max(1, pts.length - 1);
  const xAt = (i: number): number => padL + (plotW * i) / n;
  const yAt = (pct: number): number => padT + plotH - (plotH * Math.max(0, Math.min(100, pct))) / 100;
  const planPath = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.plannedPct).toFixed(1)}`).join(' ');
  const earned = pts.filter((p): p is SCurvePoint & { earnedPct: number } => p.earnedPct != null);
  const earnPath = earned.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(p.idx).toFixed(1)},${yAt(p.earnedPct).toFixed(1)}`).join(' ');
  const grid = [0, 50, 100].map((v) =>
    `<line x1="${padL}" y1="${yAt(v).toFixed(1)}" x2="${W - padR}" y2="${yAt(v).toFixed(1)}" stroke="#d1d5db" stroke-dasharray="3 3"/><text x="${padL - 4}" y="${(yAt(v) + 3).toFixed(1)}" text-anchor="end" fill="#6b7280" font-size="9">${v}%</text>`,
  ).join('');
  const labels = pts.filter((_, i) => i % 2 === 0 || i === n).map((p) =>
    `<text x="${xAt(p.idx).toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="#6b7280" font-size="9">${esc(p.label)}</text>`,
  ).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="100%" height="${H}" style="display:block;border:1px solid #e5e7eb;border-radius:6px;background:#fafafa">${grid}<path d="${planPath}" fill="none" stroke="#6b7280" stroke-width="2" stroke-dasharray="4 3"/>${earnPath ? `<path d="${earnPath}" fill="none" stroke="#0a7473" stroke-width="2.5"/>` : ''}${labels}</svg>`;
}

export function buildExecutiveBriefHtml(
  project: SimpleBriefProject | null | undefined,
  cpm: SimpleBriefCpm | null | undefined,
  health: SimpleBriefHealthItem[] = [],
  startISO = '2026-06-15',
): string {
  const pack = computeStatusPack(project, cpm, health, startISO);
  const k = pack.kpis;
  const scurveSvg = buildSCurveSvgMarkup(pack.scurve);
  const riskItems = pack.topRisks.map((r) => `<li><b>${esc(r.id)}:</b> ${esc(r.text)}</li>`).join('');
  const mileRows = pack.milestones.map((m) =>
    `<tr><td>${esc(m.id)}</td><td>${esc(m.name)}</td><td>${m.blISO}</td><td><b>${m.fcstISO}</b></td><td>${m.varianceDays != null ? (m.varianceDays > 0 ? '+' : '') + m.varianceDays + 'd' : '—'}</td></tr>`,
  ).join('');
  const laRows = pack.lookahead3W.map((r) =>
    `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${esc(r.wbs)}</td><td>${r.startISO}</td><td>${r.finishISO}</td><td>${esc(r.resources)}</td></tr>`,
  ).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc((project && project.name) || 'Schedule')} — Executive Status Brief</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#171717;margin:24px;line-height:1.4}h1{margin:0 0 4px;font-size:20px}h2{margin:16px 0 6px;font-size:14px;border-bottom:1px solid #d1d5db;padding-bottom:3px}.meta{color:#4b5563;font-size:12px;margin-bottom:12px}.rag{display:inline-block;padding:2px 8px;border-radius:99px;font-size:11px;font-weight:700;margin-left:8px;background:#fef3c7;color:#92400e}.rag.ok{background:#dcfce7;color:#166534}.rag.bad{background:#fee2e2;color:#991b1b}.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px}.kpi{border:1px solid #d1d5db;border-radius:6px;padding:8px}.kpi span{display:block;font-size:10px;color:#4b5563;text-transform:uppercase}.kpi b{font-size:16px}table{width:100%;border-collapse:collapse;font-size:11.5px}th,td{border:1px solid #d1d5db;padding:5px 7px;text-align:left}th{background:#f3f4f6}ul{margin:4px 0 0;padding-left:18px;font-size:12px}@media print{body{margin:10mm}}</style>
</head><body>
<h1>${esc((project && project.name) || 'Schedule')} — Executive Status Brief <span class="rag ${pack.rag.tone}">${esc(pack.rag.status)}</span></h1>
<div class="meta">Data Date: <b>${k.ddISO}</b> · ${esc(pack.rag.reason)} (${k.total} activities)</div>
<div class="kpis">
  <div class="kpi"><span>Forecast Finish</span><b>${k.finishISO}</b><div>${k.varianceDays != null ? (k.varianceDays > 0 ? '+' : '') + k.varianceDays + 'd vs BL (' + k.blFinishISO + ')' : k.makespanWd + ' wd'}</div></div>
  <div class="kpi"><span>Critical Path</span><b>${k.critical} / ${k.total}</b><div>${Math.round((k.critical / Math.max(1, k.total)) * 100)}% critical</div></div>
  <div class="kpi"><span>Resource Overloads</span><b>${k.overloads}</b><div>${k.overloads ? 'Mitigation recommended' : 'No conflicts'}</div></div>
  <div class="kpi"><span>DCMA-14 / EV</span><b>${k.dcmaPass}/${k.dcmaTotal}</b><div>${k.spi != null ? 'SPI ' + k.spi + ' · CPI ' + k.cpi : k.avgPct + '% avg progress'}</div></div>
</div>
<h2>Top 3 Critical Risks &amp; Delays</h2>
<ul>${riskItems || '<li>No critical slips or crew overloads detected.</li>'}</ul>
<h2>S-Curve Snapshot (Planned vs Earned %)</h2>
${scurveSvg}
<h2>Key Milestones Variance</h2>
<table><thead><tr><th>ID</th><th>Milestone</th><th>Baseline</th><th>Forecast</th><th>Variance</th></tr></thead><tbody>${mileRows || '<tr><td colspan="5">None</td></tr>'}</tbody></table>
<h2>3-Week Field Look-Ahead (Next 21 Days)</h2>
<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th>Start</th><th>Finish</th><th>Resources</th></tr></thead><tbody>${laRows || '<tr><td colspan="6">No upcoming activities in window</td></tr>'}</tbody></table>
</body></html>`;
}

export function buildLookaheadHtml(project: SimpleBriefProject, cpm: SimpleBriefCpm | null | undefined, startISO = '2026-06-15', horizonDays = 21): string {
  const rows = buildLookaheadRows(project, cpm, startISO, horizonDays);
  const trs = rows.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.name)}</td><td>${esc(r.wbs)}</td><td>${r.dur}d</td><td>${r.pct}%</td><td>${r.startISO}</td><td>${r.finishISO}</td><td>${esc(r.resources)}</td></tr>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(project.name || 'Schedule')} — ${Math.round(horizonDays / 7)}W Lookahead</title>
<style>body{font-family:Inter,system-ui,sans-serif;color:#171717;margin:24px}h1{font-size:20px;margin:0 0 6px}table{width:100%;border-collapse:collapse;font-size:12px;margin-top:12px}th,td{border:1px solid #d1d5db;padding:6px 8px;text-align:left}th{background:#f3f4f6}</style>
</head><body><h1>${esc(project.name || 'Schedule')} — ${Math.round(horizonDays / 7)}-Week Lookahead (${horizonDays}d)</h1>
<div>Activities active or starting within ${horizonDays} days of Data Date (${rows.length} rows)</div>
<table><thead><tr><th>ID</th><th>Activity</th><th>WBS</th><th>Dur</th><th>%</th><th>Start</th><th>Finish</th><th>Resources</th></tr></thead><tbody>${trs || '<tr><td colspan="8">No activities in horizon</td></tr>'}</tbody></table></body></html>`;
}

export function buildActivitiesCsv(project: SimpleBriefProject, cpm: SimpleBriefCpm | null | undefined, startISO = '2026-06-15'): string {
  const cell = (v: unknown): string => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const lines = [['ID', 'Name', 'WBS', 'Duration', '% Complete', 'Early Start', 'Early Finish', 'Total Float', 'Predecessors', 'Resources'].map(cell).join(',')];
  for (const a of (project.activities || [])) {
    const s = cpm && cpm.S ? fmtDay(startISO, cpm.S[a.id]) : '';
    const f = cpm && cpm.F ? fmtDay(startISO, cpm.F[a.id]) : '';
    const tf = cpm && cpm.TF ? cpm.TF[a.id] : '';
    const preds = (a.preds || []).map((p) => `${p.id}:${p.type || 'FS'}${p.lag ? (p.lag > 0 ? '+' : '') + p.lag : ''}`).join(';');
    const res = Object.entries(a.req || {}).map(([k, u]) => `${k}=${u}`).join(';');
    lines.push([a.id, a.name, a.wbs || '', a.dur || 0, a.pct || 0, s, f, tf, preds, res].map(cell).join(','));
  }
  return lines.join('\n') + '\n';
}

export function buildSimpleXerText(project: SimpleBriefProject, cpm: SimpleBriefCpm | null | undefined, startISO = '2026-06-15'): string {
  const pid = '1001';
  const lines = ['ERMHDR\t20.12\t' + startISO + '\tProject\tsolvarium\tSolvarium\tdbxDatabaseNoName\tProject Management\tUSD'];
  lines.push('%T\tPROJECT', '%F\tproj_id\tproj_short_name\tplan_start_date\tlast_recalc_date', `%R\t${pid}\t${project.code || 'SOLV'}\t${startISO} 08:00\t${startISO} 08:00`);
  lines.push('%T\tPROJWBS', '%F\twbs_id\tproj_id\twbs_short_name\twbs_name', `%R\t2001\t${pid}\tROOT\t${project.name || 'Schedule'}`);
  lines.push('%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\ttask_code\ttask_name\ttarget_drtn_hr_cnt\tphys_complete_pct\tearly_start_date\tearly_end_date');
  const idMap = new Map<string, string>();
  (project.activities || []).forEach((a, idx) => {
    const tid = String(3000 + idx);
    idMap.set(a.id, tid);
    const s = cpm && cpm.S ? fmtDay(startISO, cpm.S[a.id]) : startISO;
    const f = cpm && cpm.F ? fmtDay(startISO, cpm.F[a.id]) : startISO;
    lines.push(`%R\t${tid}\t${pid}\t2001\t${a.id}\t${String(a.name || a.id).replace(/\t/g, ' ')}\t${(a.dur || 0) * 8}\t${a.pct || 0}\t${s} 08:00\t${f} 17:00`);
  });
  lines.push('%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_type\tlag_hr_cnt');
  let predSeq = 4000;
  for (const a of (project.activities || [])) {
    const tid = idMap.get(a.id);
    for (const p of (a.preds || [])) {
      const ptid = idMap.get(p.id);
      if (tid && ptid) lines.push(`%R\t${predSeq++}\t${tid}\t${ptid}\t${pid}\tPR_${p.type || 'FS'}\t${(p.lag || 0) * 8}`);
    }
  }
  lines.push('%E');
  return lines.join('\r\n') + '\r\n';
}
