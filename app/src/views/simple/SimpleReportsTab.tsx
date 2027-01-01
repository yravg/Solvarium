import PrintStudio from './PrintStudio.jsx';
import { useMemo, useState } from 'react';
import {
  computeStatusPack, buildStatusPackTsv, buildLookaheadRows, buildExecutiveBriefHtml,
  buildLookaheadHtml, buildActivitiesCsv, buildSimpleXerText, buildSCurveSvgMarkup,
} from '../../analysis/reports/simpleBrief.ts';
import { copyTextWithFallback } from '../../workspace/logic/simpleProgress.ts';
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.ts';
import { xerToP6XML } from '../../io/xerExport.ts';
import { bestEffort } from '../../util/safe.js';
import { moneyText } from '../../util/money.ts';
import { L } from './simpleLabels.ts';
import { downloadIfc43Schedule, IFC43_FORMAT_META } from '../../io/ifc43Adapter.ts';
import SiteProgressSheetModal from '../SiteProgressSheetModal.tsx';
import LiveReportPreview from '../analysis/reports/LiveReportPreview.tsx';
import './simple-workflows.css';

export interface SimpleReportsTabProps {
  scheduleStyle?: any;
  app: any;
  project: any;
  cpm: any;
  health: any[];
  startISO: string;
  onToast: (msg: string) => void;
  onAskSkedy?: (cmd: string, context: string) => void;
  onOpenPlaybooks?: () => void;
}

interface SCurvePoint {
  idx: number;
  label: string;
  plannedPct: number;
  earnedPct?: number | null;
}

function saveTextFile(name: string, mime: string, text: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function printHtml(html: string): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  try { w.focus(); w.print(); } catch (e) { bestEffort('print not supported in headless')(e); }
  return true;
}

function StatusSCurve({ points }: { points: SCurvePoint[] }) {
  const W = 420;
  const H = 132;
  const padL = 28;
  const padR = 12;
  const padT = 12;
  const padB = 22;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = Math.max(1, (points || []).length - 1);
  const xAt = (i: number) => padL + (plotW * i) / n;
  const yAt = (pct: number) => padT + plotH - (plotH * Math.max(0, Math.min(100, pct))) / 100;

  const planPath = (points || []).map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.plannedPct).toFixed(1)}`).join(' ');
  const earnedPts = (points || []).filter((p) => p.earnedPct != null);
  const earnPath = earnedPts.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${xAt(p.idx).toFixed(1)},${yAt(p.earnedPct!).toFixed(1)}`).join(' ');

  return (
    <div className="smw-scurve-wrap" data-testid="smw-status-scurve" data-feature="SMW62">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <b>{L.statusSCurve}</b>
        <span style={{ display: 'inline-flex', gap: 10, fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
          <span>● {L.statusPlanned}</span>
          <span style={{ color: 'var(--accent-ink)', fontWeight: 600 }}>● {L.statusEarned}</span>
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="smw-scurve-svg" role="img" aria-label={L.statusSCurve}>
        {[0, 50, 100].map((v) => (
          <g key={v}>
            <line x1={padL} y1={yAt(v)} x2={W - padR} y2={yAt(v)} stroke="var(--line)" strokeDasharray="3 3" />
            <text x={padL - 4} y={yAt(v) + 3} textAnchor="end" fill="var(--muted)" fontSize="9">{`${v}%`}</text>
          </g>
        ))}
        {planPath ? <path d={planPath} fill="none" stroke="var(--muted)" strokeWidth="2" strokeDasharray="4 3" /> : null}
        {earnPath ? <path d={earnPath} fill="none" stroke="var(--accent)" strokeWidth="2.5" /> : null}
        {earnedPts.map((p) => (
          <circle key={p.idx} cx={xAt(p.idx)} cy={yAt(p.earnedPct!)} r="3" fill="var(--accent)" />
        ))}
        {(points || []).filter((_, i) => i % 2 === 0 || i === n).map((p) => (
          <text key={p.idx} x={xAt(p.idx)} y={H - 6} textAnchor="middle" fill="var(--muted)" fontSize="9">{p.label}</text>
        ))}
      </svg>
    </div>
  );
}

export default function SimpleReportsTab({
  scheduleStyle, app,
  project, cpm, health, startISO, onToast, onAskSkedy, onOpenPlaybooks,
}: SimpleReportsTabProps) {
  const [tpl, setTpl] = useState<'brief' | 'lookahead' | 'scurve'>('brief');
  const [horizon, setHorizon] = useState(21);
  const [showLivePdf, setShowLivePdf] = useState(true);
  const slug = String((project && (project.code || project.name)) || 'schedule').replace(/[^\w-]+/g, '-');

  const pack: any = useMemo(() => computeStatusPack(project, cpm, health, startISO), [project, cpm, health, startISO]);
  const kpis = pack.kpis;
  // MONEY-01: the one on-screen money notation (util/money.ts) - the project's currency code labels the amount.
  const cur = String((project && (project as any).currency) || '');
  const money = (v: any) => moneyText(v == null ? 0 : +v, cur);
  const laRows: any[] = useMemo(() => buildLookaheadRows(project, cpm, startISO, horizon), [project, cpm, startISO, horizon]);

  const livePreviewHtml = useMemo(() => {
    if (tpl === 'lookahead') return buildLookaheadHtml(project, cpm, startISO, horizon);
    if (tpl === 'scurve') {
      const svg = buildSCurveSvgMarkup(pack.scurve);
      return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${slug} — S-Curve &amp; Variance</title><style>body{font-family:Inter,system-ui,sans-serif;color:#171717;margin:20px;line-height:1.4}h1{margin:0 0 8px;font-size:18px}.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:12px}.kpi{border:1px solid #d1d5db;border-radius:6px;padding:8px}.kpi span{display:block;font-size:10px;color:#4b5563;text-transform:uppercase}.kpi b{font-size:15px}</style></head><body><h1>${(project && project.name) || slug} — S-Curve &amp; Baseline Variance (DD ${kpis.ddISO})</h1><div class="kpis"><div class="kpi"><span>BAC</span><b>${money(kpis.bac)}</b></div><div class="kpi"><span>EV</span><b>${money(kpis.ev)}</b><div>SPI ${kpis.spi ?? '—'}</div></div><div class="kpi"><span>PV</span><b>${money(kpis.pv)}</b><div>CPI ${kpis.cpi ?? '—'}</div></div></div>${svg}</body></html>`;
    }
    return buildExecutiveBriefHtml(project, cpm, health, startISO);
  }, [tpl, project, cpm, health, startISO, horizon, pack, kpis, slug]);

  const livePreviewContext = useMemo(() => ({
    projectName: (project && project.name) || slug,
    dataDate: kpis.ddISO,
    startISO,
    activities: (project && project.activities) || [],
    cpm,
  }), [project, slug, kpis.ddISO, startISO, cpm]);

  const livePreviewTitle = tpl === 'lookahead'
    ? `${Math.round(horizon / 7)}-Week Lookahead`
    : tpl === 'scurve'
      ? 'S-Curve & Variance'
      : L.statusPackTitle;

  const exportBriefHtml = () => {
    const html = buildExecutiveBriefHtml(project, cpm, health, startISO);
    saveTextFile(`${slug}-executive-brief.html`, 'text/html;charset=utf-8', html);
    onToast(`${slug}-executive-brief.html`);
  };

  const printBrief = () => {
    const html = buildExecutiveBriefHtml(project, cpm, health, startISO);
    if (!printHtml(html)) {
      saveTextFile(`${slug}-executive-brief.html`, 'text/html;charset=utf-8', html);
      onToast(`${slug}-executive-brief.html`);
    }
  };

  const copyStatusForExcel = async () => {
    const tsv = buildStatusPackTsv(pack, project);
    await copyTextWithFallback(tsv);
    onToast(L.statusCopiedMsg);
  };

  const exportLookaheadXlsx = () => {
    const rows = [
      ['ID', 'Activity', 'WBS', 'Duration', '% Complete', 'Start', 'Finish', 'Total Float', 'Resources'],
      ...laRows.map((r) => [r.id, r.name, r.wbs, r.dur, r.pct, r.startISO, r.finishISO, r.tf, r.resources]),
    ];
    download(`${slug}-${Math.round(horizon / 7)}w-lookahead.xlsx`, writeXlsx([{ name: 'Lookahead', rows }]), XLSX_MIME);
    onToast(`${slug}-${Math.round(horizon / 7)}w-lookahead.xlsx`);
  };

  const exportSCurveVarianceXlsx = () => {
    const acts: any[] = (project && project.activities) || [];
    const summaryRows = [
      ['Metric', 'Value'],
      ['Project', project.name || slug],
      ['Data Date', kpis.ddISO],
      ['Forecast Finish', kpis.finishISO],
      ['Baseline Finish', kpis.blFinishISO],
      ['Variance (days)', kpis.varianceDays ?? '—'],
      ['BAC', Math.round(kpis.bac)],
      ['EV', Math.round(kpis.ev)],
      ['PV', Math.round(kpis.pv)],
      ['SPI', kpis.spi ?? '—'],
      ['CPI', kpis.cpi ?? '—'],
    ];
    const varRows = [
      ['ID', 'Activity', 'WBS', 'Dur', '%', 'Forecast Finish', 'BL Finish', 'Variance (d)', 'Cost'],
      ...acts.map((a) => {
        const f = cpm && cpm.F ? cpm.F[a.id] : 0;
        const v = a.blFinish != null ? Math.round(f - a.blFinish) : '';
        return [a.id, a.name, a.wbs || '', a.dur || 0, a.pct || 0, f, a.blFinish ?? '', v, Math.round(a.cost || 0)];
      }),
    ];
    download(`${slug}-scurve-variance.xlsx`, writeXlsx([{ name: 'Summary', rows: summaryRows }, { name: 'ActivityVariance', rows: varRows }]), XLSX_MIME);
    onToast(`${slug}-scurve-variance.xlsx`);
  };

  const exportXer = () => {
    const xer = buildSimpleXerText(project, cpm, startISO);
    saveTextFile(`${slug}.xer`, 'text/plain;charset=utf-8', xer);
    onToast(`${slug}.xer`);
  };

  const exportXml = () => {
    const xer = buildSimpleXerText(project, cpm, startISO);
    let xml = '';
    try { const res = xerToP6XML(xer); xml = typeof res === 'string' ? res : res.text; } catch (e) { bestEffort('xml fallback')(e); xml = `<?xml version="1.0" encoding="UTF-8"?><APIBusinessObjects><Project><Id>${slug}</Id></Project></APIBusinessObjects>`; }
    saveTextFile(`${slug}.xml`, 'application/xml;charset=utf-8', xml);
    onToast(`${slug}.xml`);
  };

  const exportCsv = () => {
    const csv = buildActivitiesCsv(project, cpm, startISO);
    saveTextFile(`${slug}-activities.csv`, 'text/csv;charset=utf-8', csv);
    onToast(`${slug}-activities.csv`);
  };

  const exportIfc = () => {
    try {
      const res = downloadIfc43Schedule(project, cpm, { startISO, filename: `${slug}.ifc` });
      onToast(`${slug}.ifc (${res.taskCount})`);
    } catch (e: any) {
      onToast(String((e && e.message) || e));
    }
  };

  const copyShareLink = async () => {
    await copyTextWithFallback(window.location.href);
    onToast(L.copyLink);
  };

  const statusRiskSummary = pack.topRisks.map((r: any) => r.text).join('; ');

  return (
    <div className="smw-scroll" data-screen="S10" data-testid="smw-reports-tab">
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div className="smw-card" style={{ width: 260, flex: 'none' }} data-feature="SMW19">
          <b>{L.repTpls}</b>
          <PrintStudio testId="studio-reports" initial="general" source={{ app, project, cpm, startISO, theme: scheduleStyle?.ganttTheme, skin: scheduleStyle?.p6Skin }} />
          <button type="button" className={'smw-pop-item' + (tpl === 'brief' ? ' on' : '')} data-testid="smw-rep-brief" data-feature="SMW61" onClick={() => setTpl('brief')}>
            <b>{L.statusPackTitle}</b><small>{L.execBriefDesc}</small>
          </button>
          <button type="button" className={'smw-pop-item' + (tpl === 'lookahead' ? ' on' : '')} data-testid="smw-rep-la" data-feature="SMW21" onClick={() => setTpl('lookahead')}>
            <b>{L.laTitle}</b><small>{L.laDesc}</small>
          </button>
          <button type="button" className={'smw-pop-item' + (tpl === 'scurve' ? ' on' : '')} data-testid="smw-rep-scurve" data-feature="SMW22" onClick={() => setTpl('scurve')}>
            <b>{L.scTitle}</b><small>{L.scDesc}</small>
          </button>

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }} data-feature="SMW23">
            <b>{L.schedExports}</b>
            <button type="button" className="smw-btn sm" data-testid="smw-export-xer" onClick={exportXer}>{L.expXer}</button>
            <button type="button" className="smw-btn sm" data-testid="smw-export-xml" onClick={exportXml}>{L.expXml}</button>
            <button type="button" className="smw-btn sm" data-testid="smw-export-ifc" onClick={exportIfc}>{IFC43_FORMAT_META.label}</button>
            <button type="button" className="smw-btn sm" data-testid="smw-export-csv" onClick={exportCsv}>{L.expCsv}</button>
            <SiteProgressSheetModal app={app} project={project} cpm={cpm} startISO={startISO} onToast={onToast} testidPrefix="smw-progress-xlsx" />
          </div>

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }} data-feature="SMW24">
            <b>{L.shareOff}</b>
            <button type="button" className={'smw-btn sm' + (showLivePdf ? ' on' : '')} data-testid="smw-toggle-live-pdf" onClick={() => setShowLivePdf((v) => !v)}>{showLivePdf ? 'Hide Live PDF Preview' : 'Show Live PDF Preview'}</button>
            <button type="button" className="smw-btn sm" data-testid="smw-export-html" onClick={exportBriefHtml}>{L.dlOffHtml}</button>
            <button type="button" className="smw-btn sm" data-testid="smw-copy-link" onClick={copyShareLink}>{L.copyLink}</button>
          </div>
        </div>

        <div className="smw-card" style={{ flex: '1 1 360px', minWidth: 0 }} data-testid="smw-status-pack" data-feature="SMW61">
          {tpl === 'brief' ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <b>{`${(project && project.name) || slug} — ${L.statusPackTitle} (DD ${kpis.ddISO})`}</b>
                  <span className={'smw-pill ' + pack.rag.tone} data-testid="smw-status-rag">{pack.rag.status}</span>
                </div>
                <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
                  <button type="button" className="smw-btn on sm" data-testid="smw-status-copy" data-feature="SMW63" onClick={copyStatusForExcel}>{L.statusCopyExcel}</button>
                  <button type="button" className="smw-btn sm" data-testid="smw-dl-brief-btn" onClick={exportBriefHtml}>{L.dlHtml}</button>
                  <button type="button" className="smw-btn pri sm" data-testid="smw-print-brief-btn" data-feature="SMW63" onClick={printBrief}>{L.printPdf}</button>
                  {typeof onAskSkedy === 'function' ? (
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid="smw-ask-skedy-bridge"
                      data-feature="SMW64"
                      onClick={() => onAskSkedy('/status-meeting-pack', `Health: ${pack.rag.status}. ${statusRiskSummary}`)}
                    >
                      {L.askSkedyF217}
                    </button>
                  ) : null}
                  {typeof onOpenPlaybooks === 'function' ? (
                    <button
                      type="button"
                      className="smw-btn sm"
                      data-testid="smw-open-f206-btn"
                      data-feature="SMW64"
                      onClick={onOpenPlaybooks}
                    >
                      {L.openPlaybooksF206}
                    </button>
                  ) : null}
                </div>
              </div>

              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>{pack.rag.reason}</div>

              <div className="smw-grid4">
                <div className="smw-card"><span className="smw-kpi-l">{L.fcstFinish}</span><span className="smw-kpi-v">{kpis.finishISO}</span><span>{kpis.varianceDays != null ? `${kpis.varianceDays > 0 ? '+' : ''}${kpis.varianceDays}d vs BL (${kpis.blFinishISO})` : `${kpis.makespanWd} wd`}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.critPath}</span><span className="smw-kpi-v">{`${kpis.critical}/${kpis.total}`}</span><span>{`${Math.round((kpis.critical / Math.max(1, kpis.total)) * 100)}%`}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.overloads}</span><span className="smw-kpi-v">{kpis.overloads}</span><span>{kpis.overloads ? L.actNeeded : L.clearLbl}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.dcma14}</span><span className="smw-kpi-v">{`${kpis.dcmaPass}/${kpis.dcmaTotal}`}</span><span>{kpis.spi != null ? `SPI ${kpis.spi} · CPI ${kpis.cpi}` : `${kpis.avgPct}%`}</span></div>
              </div>

              <div className="smw-grid2">
                <div className="smw-wf-card-sub" data-testid="smw-status-risks">
                  <b>{L.statusTopRisks}</b>
                  {pack.topRisks.length ? pack.topRisks.map((r: any) => (
                    <div key={r.id} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 'var(--fs-xs)' }}>
                      <span className={'smw-pill ' + r.tone}>{r.id}</span>
                      <span>{r.text}</span>
                    </div>
                  )) : <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{L.statusNoRisks}</div>}
                </div>

                <StatusSCurve points={pack.scurve} />
              </div>

              <div data-testid="smw-status-milestones" data-feature="SMW62">
                <b>{L.statusMilestones}</b>
                <div className="smw-wf-tbl-wrap" style={{ marginTop: 6 }}>
                  <table className="smw-wf-tbl">
                    <thead>
                      <tr>
                        <th>{L.colId}</th>
                        <th>{L.colMilestone}</th>
                        <th>{L.colBaseline}</th>
                        <th>{L.colForecast}</th>
                        <th>{L.colVar}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pack.milestones.map((m: any) => (
                        <tr key={m.id}>
                          <td><b>{m.id}</b></td>
                          <td>{m.name}</td>
                          <td>{m.blISO}</td>
                          <td><b>{m.fcstISO}</b></td>
                          <td>
                            <span className={'smw-pill ' + m.tone}>
                              {m.varianceDays != null ? `${m.varianceDays > 0 ? '+' : ''}${m.varianceDays}d` : '—'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div data-testid="smw-status-lookahead" data-feature="SMW62">
                <b>{L.statusLa3w}</b>
                <div className="smw-wf-tbl-wrap" style={{ marginTop: 6 }}>
                  <table className="smw-wf-tbl">
                    <thead>
                      <tr>
                        <th>{L.colId}</th>
                        <th>{L.colName}</th>
                        <th>{L.colWbs}</th>
                        <th>{L.colStart}</th>
                        <th>{L.colFinish}</th>
                        <th>{L.colRes}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pack.lookahead3W.slice(0, 6).map((r: any) => (
                        <tr key={r.id}>
                          <td>{r.id}</td>
                          <td>{r.name}</td>
                          <td>{r.wbs}</td>
                          <td>{r.startISO}</td>
                          <td>{r.finishISO}</td>
                          <td>{r.resources}</td>
                        </tr>
                      ))}
                      {!pack.lookahead3W.length ? <tr><td colSpan={6}>{L.noLaActs}</td></tr> : null}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : null}

          {tpl === 'lookahead' ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'inline-flex', gap: 4 }}>
                  {[14, 21, 28, 42].map((d) => (
                    <button key={d} type="button" className={'smw-btn sm' + (horizon === d ? ' on' : '')} onClick={() => setHorizon(d)}>{`${Math.round(d / 7)}W (${d}d)`}</button>
                  ))}
                </div>
                <div style={{ display: 'inline-flex', gap: 6 }}>
                  <button type="button" className="smw-btn sm" data-testid="smw-dl-la-xlsx" onClick={exportLookaheadXlsx}>{L.dlXlsx}</button>
                  <button type="button" className="smw-btn pri sm" onClick={() => printHtml(buildLookaheadHtml(project, cpm, startISO, horizon))}>{L.printPdfShort}</button>
                </div>
              </div>
              <table className="smw-tbl">
                <thead><tr><th>{L.colId}</th><th>{L.colName}</th><th>{L.colWbs}</th><th>{L.colStart}</th><th>{L.colFinish}</th><th>{L.colRes}</th></tr></thead>
                <tbody>
                  {laRows.slice(0, 20).map((r) => (
                    <tr key={r.id}><td>{r.id}</td><td>{r.name}</td><td>{r.wbs}</td><td>{r.startISO}</td><td>{r.finishISO}</td><td>{r.resources}</td></tr>
                  ))}
                  {!laRows.length ? <tr><td colSpan={6}>{L.noLaActs}</td></tr> : null}
                </tbody>
              </table>
            </>
          ) : null}

          {tpl === 'scurve' ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>{L.scWbTitle}</b>
                <button type="button" className="smw-btn pri sm" data-testid="smw-dl-scurve-xlsx" onClick={exportSCurveVarianceXlsx}>{L.dlScXlsx}</button>
              </div>
              <div className="smw-grid3">
                <div className="smw-card"><span className="smw-kpi-l">{L.bacLbl}</span><span className="smw-kpi-v">{money(kpis.bac)}</span><span>{L.bacSub}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.evLbl}</span><span className="smw-kpi-v">{money(kpis.ev)}</span><span>{`SPI ${kpis.spi ?? '—'}`}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.pvLbl}</span><span className="smw-kpi-v">{money(kpis.pv)}</span><span>{`CPI ${kpis.cpi ?? '—'}`}</span></div>
              </div>
              <StatusSCurve points={pack.scurve} />
            </>
          ) : null}
        </div>

        {showLivePdf ? (
          <div style={{ flex: '1 1 420px', minWidth: 0, maxWidth: '100%', minHeight: 520 }} data-testid="smw-live-pdf-pane">
            <LiveReportPreview
              reportTitle={livePreviewTitle}
              html={livePreviewHtml}
              context={livePreviewContext}
              initialPaper="A4"
              initialOrientation="landscape"
              testidPrefix="smw-live-preview"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
