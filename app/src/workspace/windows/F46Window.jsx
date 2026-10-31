// F46 Earned value: indicator table (project, phase, activity), EVA parameters and Performance Factor, the three-series EVA pane with the data
// date, the control trend over versions, report templates and the formula help. Maths: workspace/logic/eva.js (baseline = F05 designation).
import React from 'react';
import * as X from '../logic/eva.js';
import { baselineOf, baselineStatus } from '../logic/versions.js';
import { tagProject, listTags } from '../logic/schedulePage.js';
import { fmtDate } from '../../projects/store.js';
import { isoOf } from '../logic/projectProps.js';
import * as C from '../logic/costModel.js';
import * as G from '../logic/costCentres.js';
import * as M from '../logic/materials.js';
import { makeCtx } from '../logic/ctx.js';
import * as RF from '../logic/reportFormats.js';
import { useAppRev, useVersionList, Btn, Chip, Sec, Tabs, Kpi, money, downloadText, downloadBytes, printHtml } from './c08kit.jsx';

const nf = (v, d = 3) => (v == null ? '—' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct = (v) => (v == null ? '—' : (v * 100).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
const dmy = (iso) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');

export default function F46Window({ api, props }) {
  const t = api.t, app = api.app, store = app.projApi;
  useAppRev(api);
  const project = api.project(), startDate = app.state.startDate;
  const rows = app.state.projRows || [], active = app.projActive ? app.projActive() : null;
  const rec = (project.ext && project.ext.F46) || {};
  const param = rec.param && X.PARAM_KINDS.includes(rec.param.kind) ? rec.param : { kind: 'cost' };
  const scope = rec.scope || null, pfTyped = rec.pf != null && rec.pf !== '' ? +rec.pf : null;
  const [tab, setTab] = React.useState((props && props.tab) || 'ind');
  const [open, setOpen] = React.useState(false);
  const [tpl, setTpl] = React.useState('summary');
  const [fmt, setFmt] = React.useState('csv');
  const [calcN, setCalcN] = React.useState(0); // Calculate EVA / ES: a fresh calculation on demand
  const cur = money.bind(null, project.currency);
  const { versions, vers } = useVersionList(api);

  const bref = baselineOf(project), bst = baselineStatus(bref, rows, active ? active.project.code : '', (cid) => listTags(store, cid));
  // WS-006: a tag baseline is the frozen state of that tag, not the stored version it hangs under
  const tagged = React.useMemo(() => (bst.ok && bref.tag != null ? tagProject(store, app.E, bst.cutoff.id, bref.tag) : null), [bst.ok && bst.cutoff.id, bref && bref.tag]); // eslint-disable-line react-hooks/exhaustive-deps
  let baseline = null, baseNote = 'current';
  if (bst.ok) { const bv = tagged || vers.find(v => v.id === bst.cutoff.id); if (bv) { baseline = bv.project; baseNote = bst.project.code + ' ' + bst.cutoff.label + (tagged ? ' · ' + bref.tagName : ''); } }
  else if (!bref && vers.length > 1) { baseline = vers[0].project; baseNote = vers[0].label + ' (' + t('ws.eva.first_version') + ')'; }

  const dd = project.dataDate | 0;
  // the cost bases (cost centre, cost component) read the F32 cost calculation with the F58 centres; calculated only when one of them is chosen or reported
  const needCost = X.COST_BASES.has(param.kind) || tpl === 'centres' || tpl === 'components';
  const cost = React.useMemo(() => {
    if (!needCost) return null;
    try {
      const cpm = api.cpm(); if (!cpm || !cpm.S) return null;
      const ctx = makeCtx(project, cpm, isoOf(0, startDate));
      return { calc: C.calcModel(C.normalizeModel(api.ext('F32'), project), ctx, { materials: M.normalizeMaterials(api.ext('F59')) }), cmodel: G.normalizeCentres(api.ext('F58')) };
    } catch { return null; }
  }, [needCost, project, startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = React.useMemo(() => X.evaCompute({ project, baseline, startDate, param, scope, pf: pfTyped, cost }), [project, baseline, startDate, JSON.stringify(param), scope, pfTyped, cost, calcN]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = res.ok ? res.project : null;
  const trend = React.useMemo(() => (versions && versions.length ? X.evaTrend(vers, { baseline, param, scope, pf: pfTyped }) : []), [versions, project, baseline, JSON.stringify(param), scope, pfTyped]); // eslint-disable-line react-hooks/exhaustive-deps
  const phases = [...new Set(project.activities.map(X.phaseOf).filter(Boolean))];
  const save = (patch, label) => api.setExt('F46', { ...rec, ...patch }, label || t('ws.eva.label'));
  const unit = param.kind === 'hours' ? ' h' : '';
  const fmtV = (v) => (v == null ? '—' : param.kind === 'hours' || param.kind === 'volume' ? nf(v, 1) + unit : cur(v));
  const why = res.ok ? '' : t('ws.eva.r_' + String(res.reason).replace(/-/g, '_'));
  const pfDisabled = !p || p.noActual;
  const indRow = (r, key, label, lev, bold) => (
    <tr key={key} data-testid={'f46-row-' + key} style={bold ? { fontWeight: 700 } : undefined}>
      <td style={{ paddingLeft: 6 + lev * 14 }}>{label}</td>
      <td className="n c4-mono">{fmtV(r.acwp)}</td><td className="n c4-mono">{fmtV(r.bcwp)}</td><td className="n c4-mono">{fmtV(r.bcws)}</td>
      <td className="n c4-mono">{fmtV(r.cv)}</td><td className="n c4-mono">{pct(r.cvPct)}</td><td className="n c4-mono">{fmtV(r.sv)}</td><td className="n c4-mono">{pct(r.svPct)}</td>
      <td className="n c4-mono">{nf(r.cpi)}</td><td className="n c4-mono">{nf(r.spi)}</td><td className="n c4-mono">{nf(r.pf)}</td>
      <td className="n c4-mono">{fmtV(r.bac)}</td><td className="n c4-mono">{fmtV(r.eac)}</td><td className="n c4-mono">{fmtV(r.vac)}</td><td className="n c4-mono">{pct(r.vacPct)}</td><td className="n c4-mono">{nf(r.tcpi)}</td>
      <td className="n c4-mono">{pct(r.psc)}</td><td className="n c4-mono">{pct(r.psp)}</td>
      <td className="n c4-mono">{r.svtHours == null ? '—' : nf(r.svtHours, 1)}</td><td className="n c4-mono">{r.svtWd == null ? '—' : nf(r.svtWd, 2)}</td><td className="n c4-mono">{nf(r.spit)}</td><td className="n c4-mono">{r.esWd == null ? '—' : nf(r.esWd, 2)}</td>
    </tr>
  );

  // ---- the EVA pane
  const W = 760, Hh = 230, L = 52, B = 26, curve = res.ok ? res.curve : { t: [], pv: [] };
  const planEnd = p ? curve.pv.findIndex(v => v >= p.bac - 1e-9) : -1, tMax = Math.max(1, Math.min(curve.t.length - 1, Math.max(planEnd < 0 ? curve.t.length : planEnd, dd) + 10)), yMax = Math.max(1, p ? p.bac : 1) * 1.05;
  const sx = (d) => L + (d / tMax) * (W - L - 8), sy = (v) => Hh - B - (v / yMax) * (Hh - B - 10);
  const series = vers.map(v => { const r = X.evaCompute({ project: v.project, baseline, startDate, param, scope, pf: pfTyped }); return r.ok ? { dd: v.project.dataDate | 0, bcwp: r.project.bcwp, acwp: r.project.acwp, label: v.label } : null; }).filter(Boolean);
  const line = (key) => series.filter(s => s[key] != null).map(s => sx(s.dd) + ',' + sy(s[key])).join(' ');
  const pvLine = curve.t.filter(d => d <= tMax).map((d, i) => sx(d) + ',' + sy(curve.pv[i])).join(' ');

  // ---- report templates
  const csvRows = () => {
    const head = ['Level', 'Code', 'Name', 'ACWP', 'BCWP', 'BCWS', 'CV', 'CV%', 'SV', 'SV%', 'CPI', 'SPI', 'PF', 'BAC', 'EAC', 'VAC', 'VAC%', 'TCPI', 'PSc', 'PSp', 'SV(t) h', 'SV(t) d', 'SPI(t)', 'ES'];
    const line = (lev, code, name, r) => [lev, code, name, r.acwp, r.bcwp, r.bcws, r.cv, r.cvPct, r.sv, r.svPct, r.cpi, r.spi, r.pf, r.bac, r.eac, r.vac, r.vacPct, r.tcpi, r.psc, r.psp, r.svtHours, r.svtWd, r.spit, r.esWd];
    if (tpl === 'centres' || tpl === 'components') {
      const list = X.evaByCost({ project, baseline, startDate, scope, pf: pfTyped, cost }, tpl === 'centres' ? 'centre' : 'component');
      return [[t(tpl === 'centres' ? 'ws.eva.col_centre' : 'ws.eva.col_component'), 'BAC', 'BCWS', 'BCWP', 'ACWP', 'CV', 'SV', 'CPI', 'SPI', 'EAC'], ...list.map(x => (x.ok ? [x.code + ' ' + x.name, x.bac, x.bcws, x.bcwp, x.acwp, x.cv, x.sv, x.cpi, x.spi, x.eac] : [x.code + ' ' + x.name, t('ws.eva.r_' + String(x.reason).replace(/-/g, '_'))]))];
    }
    if (tpl === 'trend') return [['Version', 'Data date', 'Finish', 'Cost', 'SPI', 'CPI', 'EAC', 'SPI(t)'], ...trend.map(x => [x.label, x.cutoff, x.finish, x.cost, x.spi, x.cpi, x.eac, x.spit])];
    const out = [head, line('Project', '', project.name, p)];
    if (tpl !== 'summary') for (const ph of res.phases) out.push(line('Phase', '', ph.name, ph));
    if (tpl === 'activities') for (const a of res.activities) out.push(line('Activity', a.id, a.name, a));
    return out;
  };
  const r4 = (v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
  const exportReport = () => {
    const rows = csvRows().map(r => r.map(r4));
    if (fmt === 'csv') { downloadText(api, 'eva-' + tpl + '.csv', rows.map(r => r.map(c => { const s = c == null ? '' : String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n') + '\n', 'text/csv'); return; }
    const rep = RF.reportFromRows(t('ws.eva.t_' + tpl), rows, { subtitle: project.name + ' · ' + t('ws.eva.dd', { date: fmtDate(isoOf(dd, startDate)) }) + ' · ' + t('ws.eva.p_' + param.kind) + ' · ' + baseTxt });
    const b = RF.build(rep, fmt, 'eva-' + tpl);
    if (b.html) printHtml(b.html); else if (b.bytes) downloadBytes(api, b.name, b.bytes, b.mime); else downloadText(api, b.name, b.text, b.mime);
  };
  const baseTxt = baseNote === 'current' ? t('ws.eva.no_baseline') : baseNote;

  return (
    <div className="c4" data-testid="f46">
      <div className="c4-head">
        <span className="c4-title">{t('ws.eva.title')}</span>
        <span className="c4-sub" data-testid="f46-dd">{t('ws.eva.dd', { date: fmtDate(isoOf(dd, startDate)) })}</span>
        <Chip kind={bref && bst.missing ? 'bad' : baseNote === 'current' ? 'warn' : 'good'} testid="f46-base">{t('ws.eva.baseline')}: {baseTxt}</Chip>
        <span className="c4-grow" />
        <Btn onClick={() => setOpen(o => !o)} data-testid="f46-params-btn">{t('ws.eva.params')}</Btn>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'ind', label: t('ws.eva.tab_ind') }, { v: 'pane', label: t('ws.eva.tab_pane') }, { v: 'trend', label: t('ws.eva.tab_trend') }, { v: 'rep', label: t('ws.eva.tab_rep') }, { v: 'help', label: t('ws.eva.tab_help') }]} />
      <div className="c4-body">
        {open ? (
          <Sec title={t('ws.eva.params')} testid="f46-params">
            <div className="c8-form">
              <label className="c4-field">{t('ws.eva.param')}
                <select value={param.kind} onChange={e => save({ param: { kind: e.target.value, resource: (project.resources[0] || {}).id, centre: '', component: '' } })} data-testid="f46-param">
                  {X.PARAM_KINDS.map(k => <option key={k} value={k}>{t('ws.eva.p_' + k)}</option>)}
                </select></label>
              {param.kind === 'centre' ? (
                <label className="c4-field">{t('ws.eva.centre')}
                  <select value={param.centre || ''} onChange={e => save({ param: { kind: 'centre', centre: e.target.value } })} data-testid="f46-centre"><option value="">-</option>{G.normalizeCentres(api.ext('F58')).centres.map(c => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></label>
              ) : null}
              {param.kind === 'component' ? (
                <label className="c4-field">{t('ws.eva.component')}
                  <select value={param.component || ''} onChange={e => save({ param: { kind: 'component', component: e.target.value } })} data-testid="f46-component"><option value="">-</option>{C.normalizeModel(api.ext('F32'), project).components.map(c => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></label>
              ) : null}
              {param.kind === 'resource' ? (
                <label className="c4-field">{t('ws.eva.component')}
                  <select value={param.resource || ''} onChange={e => save({ param: { kind: 'resource', resource: e.target.value } })} data-testid="f46-resource">{(project.resources || []).map(r => <option key={r.id} value={r.id}>{r.id} {r.name}</option>)}</select></label>
              ) : null}
              <label className="c4-field">{t('ws.eva.scope')}
                <select value={scope || ''} onChange={e => save({ scope: e.target.value || null })} data-testid="f46-scope"><option value="">{t('ws.eva.whole')}</option>{phases.map(ph => <option key={ph} value={ph}>{ph}</option>)}</select></label>
              <label className="c4-field" title={pfDisabled ? t('ws.eva.pf_needs') : ''}>{t('ws.eva.pf')}
                <input type="number" step="0.01" min="0" disabled={pfDisabled} placeholder={p && p.pfDefault ? nf(p.pfDefault) : '1 / CPI'} defaultValue={pfTyped == null ? '' : pfTyped} key={String(pfTyped) + pfDisabled}
                  onBlur={e => { const v = e.target.value === '' ? null : +e.target.value; if (v !== pfTyped) save({ pf: v }, t('ws.eva.pf')); }} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }} data-testid="f46-pf" /></label>
            </div>
            <div className="c8-bar" style={{ marginTop: 6 }}>
              <Btn kind="primary" onClick={() => { setCalcN(n => n + 1); if (app.projLoad) app.projLoad(); }} data-testid="f46-calc">{t('ws.eva.calc')}</Btn>
              <Btn onClick={() => { api.setExt('F46', {}, t('ws.eva.reset_label')); setCalcN(n => n + 1); }} disabled={!rec.param && !rec.scope && rec.pf == null} data-testid="f46-reset">{t('ws.eva.reset')}</Btn>
            </div>
            {pfDisabled && p ? <div className="c4-note" data-testid="f46-pf-why">{t('ws.eva.pf_needs')}</div> : null}
            <div className="c4-note">{t('ws.eva.pf_note')}</div>
          </Sec>
        ) : null}
        {!res.ok ? <div className="c8-banner bad" data-testid="f46-none" role="status">{why}</div> : null}
        {res.ok && res.notes.some(n => n.code === 'unmatched') ? <div className="c4-note">{t('ws.eva.unmatched', { n: res.notes.find(n => n.code === 'unmatched').n })}</div> : null}

        {res.ok && tab === 'ind' ? (
          <>
            <div className="c4-kpis">
              <Kpi label="SPI" value={nf(p.spi)} testid="f46-spi" /><Kpi label="CPI" value={nf(p.cpi)} sub={p.noActual ? t('ws.eva.pf_needs') : ''} testid="f46-cpi" />
              <Kpi label="BCWS" value={fmtV(p.bcws)} testid="f46-bcws" /><Kpi label="BCWP" value={fmtV(p.bcwp)} testid="f46-bcwp" /><Kpi label="ACWP" value={fmtV(p.acwp)} testid="f46-acwp" /><Kpi label="EAC" value={fmtV(p.eac)} testid="f46-eac" />
            </div>
            <div className="c8-scroll" style={{ flex: 1, minHeight: 160 }}>
              <table className="c4-tbl" data-testid="f46-table" style={{ minWidth: 1700 }}>
                <thead><tr><th>{t('ws.eva.level')}</th>{['ACWP', 'BCWP', 'BCWS', 'CV', 'CV%', 'SV', 'SV%', 'CPI', 'SPI', 'PF', 'BAC', 'EAC', 'VAC', 'VAC%', 'TCPI', 'PSc', 'PSp', 'SV(t) h', 'SV(t) d', 'SPI(t)', 'ES'].map(h => <th key={h} className="n">{h}</th>)}</tr></thead>
                <tbody>
                  {indRow(p, 'project', project.name, 0, true)}
                  {res.phases.map(ph => indRow(ph, 'phase-' + ph.name, ph.name, 1))}
                  {res.activities.map(a => indRow(a, a.id, a.id + ' ' + a.name, 2))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {res.ok && tab === 'pane' ? (
          <Sec title={t('ws.eva.pane')} testid="f46-pane">
            <svg className="c8-svg" viewBox={`0 0 ${W} ${Hh}`} style={{ width: '100%', maxWidth: 1000, height: 'auto' }} role="img" aria-label={t('ws.eva.pane')} data-testid="f46-svg">
              {[0, 0.25, 0.5, 0.75, 1].map(f => <g key={f}><line x1={L} x2={W - 8} y1={sy(yMax / 1.05 * f)} y2={sy(yMax / 1.05 * f)} stroke="var(--track)" /><text x={L - 4} y={sy(yMax / 1.05 * f) + 3} textAnchor="end">{nf(yMax / 1.05 * f, 0)}</text></g>)}
              <polyline points={pvLine} fill="none" stroke="#2F9E6B" strokeWidth="2" data-testid="f46-bcws-line" />
              {series.length ? <polyline points={line('bcwp')} fill="none" stroke="var(--bad)" strokeWidth="2" data-testid="f46-bcwp-line" /> : null}
              {series.some(s => s.acwp != null && s.acwp > 0) ? <polyline points={line('acwp')} fill="none" stroke="#3E7CB1" strokeWidth="2" data-testid="f46-acwp-line" /> : null}
              {series.map((s, i) => <g key={i}><circle cx={sx(s.dd)} cy={sy(s.bcwp)} r="3" fill="var(--bad)" />{s.acwp > 0 ? <circle cx={sx(s.dd)} cy={sy(s.acwp)} r="3" fill="#3E7CB1" /> : null}</g>)}
              <line x1={sx(dd)} x2={sx(dd)} y1={8} y2={Hh - B} stroke="var(--ink)" strokeDasharray="4 3" data-testid="f46-dd-line" /><text x={sx(dd) + 4} y={16}>{dmy(isoOf(dd, startDate))}</text>
              <text x={L} y={Hh - 8}>{dmy(startDate)}</text><text x={W - 8} y={Hh - 8} textAnchor="end">{dmy(isoOf(tMax, startDate))}</text>
            </svg>
            <div className="c8-legend"><span><i style={{ background: '#3E7CB1' }} />ACWP</span><span><i style={{ background: 'var(--bad)' }} />BCWP</span><span><i style={{ background: '#2F9E6B' }} />BCWS</span><span><i style={{ background: 'var(--ink)' }} />{t('ws.eva.data_date')}</span></div>
          </Sec>
        ) : null}
        {!res.ok && tab === 'pane' ? <div className="c4-note" data-testid="f46-pane-none">{t('ws.eva.pane_none')}</div> : null}

        {tab === 'trend' ? (
          <div className="c8-scroll" style={{ flex: 1, minHeight: 140 }}>
            <table className="c4-tbl" data-testid="f46-trend">
              <thead><tr><th>{t('ws.eva.version')}</th><th>{t('ws.eva.data_date')}</th><th>{t('ws.eva.finish')}</th><th className="n">{t('ws.eva.cost')}</th><th className="n">SPI</th><th className="n">CPI</th><th className="n">EAC</th><th className="n">SPI(t)</th></tr></thead>
              <tbody>
                {trend.map((x, i) => <tr key={i} data-testid={'f46-trend-' + i}><td><b>{x.label}</b></td><td>{dmy(x.cutoff)}</td><td>{dmy(x.finish)}</td><td className="n c4-mono">{x.cost == null ? '—' : cur(x.cost)}</td><td className="n c4-mono">{nf(x.spi)}</td><td className="n c4-mono">{nf(x.cpi)}</td><td className="n c4-mono">{x.eac == null ? '—' : cur(x.eac)}</td><td className="n c4-mono">{nf(x.spit)}</td></tr>)}
                {!trend.length ? <tr><td colSpan={8} className="c4-muted">{t('ws.eva.no_versions')}</td></tr> : null}
              </tbody>
            </table>
          </div>
        ) : null}

        {tab === 'rep' ? (
          <Sec title={t('ws.eva.templates')} testid="f46-report">
            <div className="c8-bar">
              <select value={tpl} onChange={e => setTpl(e.target.value)} aria-label={t('ws.eva.templates')} data-testid="f46-tpl">{['summary', 'phases', 'activities', 'trend', 'centres', 'components'].map(k => <option key={k} value={k}>{t('ws.eva.t_' + k)}</option>)}</select>
              <select value={fmt} onChange={e => setFmt(e.target.value)} aria-label={t('ws.eva.format')} data-testid="f46-fmt">{['csv', 'docx', 'pdf', 'xlsx', 'md'].map(k => <option key={k} value={k}>{RF.formatOf(k) ? RF.formatOf(k).label : 'CSV'}</option>)}</select>
              <Btn kind="primary" onClick={exportReport} disabled={tpl === 'trend' || tpl === 'centres' || tpl === 'components' ? !(tpl === 'trend' || cost) : !res.ok} data-testid="f46-export">{t('ws.eva.export')}</Btn>
            </div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.eva.report_note')}</div>
          </Sec>
        ) : null}

        {tab === 'help' ? (
          <Sec title={t('ws.eva.tab_help')} testid="f46-help">
            <table className="c4-tbl"><thead><tr><th>{t('ws.eva.indicator')}</th><th>{t('ws.eva.formula')}</th><th>{t('ws.eva.source')}</th></tr></thead>
              <tbody>{HELP.map(([k, f, s]) => <tr key={k}><td><b>{k}</b></td><td className="c4-mono">{f}</td><td><Chip kind={s === 'standard' ? 'warn' : 'good'}>{t('ws.eva.src_' + s)}</Chip></td></tr>)}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.eva.help_note')}</div>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
const HELP = [
  ['BAC', 'sum of the budgets (units x rate x duration, or the activity cost)', 'spider'], ['BCWS', 'BAC x planned share of the baseline at the data date', 'spider'], ['BCWP', 'BAC x physical % complete', 'spider'], ['ACWP', 'actual cost from the performance archive', 'spider'],
  ['SV / CV', 'BCWP - BCWS / BCWP - ACWP', 'spider'], ['SPI / CPI', 'BCWP / BCWS / BCWP / ACWP', 'spider'], ['PF', 'default 1 / CPI; typed value overrides; needs actual cost', 'spider'], ['EAC', 'ACWP + (BAC - BCWP) x PF', 'spider'],
  ['SV% / CV%', 'SV / BCWS, CV / BCWP', 'standard'], ['VAC, VAC%', 'BAC - EAC, VAC / BAC', 'standard'], ['TCPI', '(BAC - BCWP) / (BAC - ACWP)', 'standard'], ['PSc / PSp', 'BCWP / BAC, BCWS / BAC', 'standard'],
  ['ES', 'time on the planned-value curve where PV = BCWP (working days)', 'standard'], ['SV(t), SPI(t)', 'ES - AT, ES / AT (AT = working time to the data date)', 'standard'],
];
