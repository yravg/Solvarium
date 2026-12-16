import React, { useMemo, useState } from 'react';
import {
  computeSimpleKpis, buildLookaheadRows, buildExecutiveBriefHtml,
  buildLookaheadHtml, buildActivitiesCsv, buildSimpleXerText,
} from '../../analysis/reports/simpleBrief.js';
import { writeXlsx, download, XLSX_MIME } from '../../analysis/quality/xlsx.js';
import { xerToP6XML } from '../../io/xerExport.js';
import { bestEffort } from '../../util/safe.js';
import { L } from './simpleLabels.js';

function saveTextFile(name, mime, text) {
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

function printHtml(html) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  try { w.focus(); w.print(); } catch (e) { bestEffort('print not supported in headless')(e); }
  return true;
}

export default function SimpleReportsTab({ project, cpm, health, startISO, onToast }) {
  const [tpl, setTpl] = useState('brief');
  const [horizon, setHorizon] = useState(21);
  const slug = String((project && (project.code || project.name)) || 'schedule').replace(/[^\w-]+/g, '-');

  const kpis = useMemo(() => computeSimpleKpis(project, cpm, health, startISO), [project, cpm, health, startISO]);
  const laRows = useMemo(() => buildLookaheadRows(project, cpm, startISO, horizon), [project, cpm, startISO, horizon]);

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

  const exportLookaheadXlsx = () => {
    const rows = [
      ['ID', 'Activity', 'WBS', 'Duration', '% Complete', 'Start', 'Finish', 'Total Float', 'Resources'],
      ...laRows.map(r => [r.id, r.name, r.wbs, r.dur, r.pct, r.startISO, r.finishISO, r.tf, r.resources]),
    ];
    download(`${slug}-${Math.round(horizon / 7)}w-lookahead.xlsx`, writeXlsx([{ name: 'Lookahead', rows }]), XLSX_MIME);
    onToast(`${slug}-${Math.round(horizon / 7)}w-lookahead.xlsx`);
  };

  const exportSCurveVarianceXlsx = () => {
    const acts = (project && project.activities) || [];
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
      ...acts.map(a => {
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
    try { xml = xerToP6XML(xer); } catch (e) { bestEffort('xml fallback')(e); xml = `<?xml version="1.0" encoding="UTF-8"?><APIBusinessObjects><Project><Id>${slug}</Id></Project></APIBusinessObjects>`; }
    saveTextFile(`${slug}.xml`, 'application/xml;charset=utf-8', xml);
    onToast(`${slug}.xml`);
  };

  const exportCsv = () => {
    const csv = buildActivitiesCsv(project, cpm, startISO);
    saveTextFile(`${slug}-activities.csv`, 'text/csv;charset=utf-8', csv);
    onToast(`${slug}-activities.csv`);
  };

  const copyShareLink = () => {
    const url = window.location.href;
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { bestEffort('copy fallback')(e); }
      ta.remove();
    };
    try {
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).catch(fallback);
      else fallback();
    } catch (e) { bestEffort('clipboard')(e); fallback(); }
    onToast(L.copyLink);
  };

  return (
    <div className="smw-scroll" data-screen="S04" data-testid="smw-reports-tab">
      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <div className="smw-card" style={{ width: 280, flex: 'none' }} data-feature="SMW19">
          <b>{L.repTpls}</b>
          <button type="button" className={'smw-pop-item' + (tpl === 'brief' ? ' on' : '')} data-testid="smw-rep-brief" data-feature="SMW20" onClick={() => setTpl('brief')}>
            <b>{L.execBrief}</b><small>{L.execBriefDesc}</small>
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
            <button type="button" className="smw-btn sm" data-testid="smw-export-csv" onClick={exportCsv}>{L.expCsv}</button>
          </div>

          <div style={{ borderTop: '1px solid var(--line)', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }} data-feature="SMW24">
            <b>{L.shareOff}</b>
            <button type="button" className="smw-btn sm" data-testid="smw-export-html" onClick={exportBriefHtml}>{L.dlOffHtml}</button>
            <button type="button" className="smw-btn sm" data-testid="smw-copy-link" onClick={copyShareLink}>{L.copyLink}</button>
          </div>
        </div>

        <div className="smw-card" style={{ flex: 1 }}>
          {tpl === 'brief' ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <b>{`${project.name || slug} — ${L.execBrief} (DD ${kpis.ddISO})`}</b>
                <div style={{ display: 'inline-flex', gap: 6 }}>
                  <button type="button" className="smw-btn sm" data-testid="smw-dl-brief-btn" onClick={exportBriefHtml}>{L.dlHtml}</button>
                  <button type="button" className="smw-btn pri sm" data-testid="smw-print-brief-btn" onClick={printBrief}>{L.printPdf}</button>
                </div>
              </div>
              <div className="smw-grid4">
                <div className="smw-card"><span className="smw-kpi-l">{L.fcstFinish}</span><span className="smw-kpi-v">{kpis.finishISO}</span><span>{kpis.varianceDays != null ? `${kpis.varianceDays > 0 ? '+' : ''}${kpis.varianceDays}d` : `${kpis.makespanWd} wd`}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.critPath}</span><span className="smw-kpi-v">{`${kpis.critical}/${kpis.total}`}</span><span>{`${Math.round((kpis.critical / Math.max(1, kpis.total)) * 100)}%`}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.overloads}</span><span className="smw-kpi-v">{kpis.overloads}</span><span>{kpis.overloads ? L.actNeeded : L.clearLbl}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.dcma14}</span><span className="smw-kpi-v">{`${kpis.dcmaPass}/${kpis.dcmaTotal}`}</span><span>{kpis.spi != null ? `SPI ${kpis.spi} · CPI ${kpis.cpi}` : `${kpis.avgPct}%`}</span></div>
              </div>
              <table className="smw-tbl">
                <thead><tr><th>{L.colId}</th><th>{L.critDriver}</th><th>{L.colDur}</th><th>{L.colPct}</th><th>{L.colTf}</th></tr></thead>
                <tbody>
                  {kpis.criticalList.slice(0, 8).map(a => (
                    <tr key={a.id}><td>{a.id}</td><td>{a.name}</td><td>{`${a.dur || 0}d`}</td><td>{`${Number(a.pct || 0)}%`}</td><td>{`${cpm && cpm.TF ? cpm.TF[a.id] : 0}d`}</td></tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}

          {tpl === 'lookahead' ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <div style={{ display: 'inline-flex', gap: 4 }}>
                  {[14, 21, 28].map(d => (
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
                  {laRows.slice(0, 20).map(r => (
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
                <div className="smw-card"><span className="smw-kpi-l">{L.bacLbl}</span><span className="smw-kpi-v">{`$${Math.round(kpis.bac).toLocaleString()}`}</span><span>{L.bacSub}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.evLbl}</span><span className="smw-kpi-v">{`$${Math.round(kpis.ev).toLocaleString()}`}</span><span>{`SPI ${kpis.spi ?? '—'}`}</span></div>
                <div className="smw-card"><span className="smw-kpi-l">{L.pvLbl}</span><span className="smw-kpi-v">{`$${Math.round(kpis.pv).toLocaleString()}`}</span><span>{`CPI ${kpis.cpi ?? '—'}`}</span></div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
