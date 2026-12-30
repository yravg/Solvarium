// F46 Earned value: indicator table (project, phase, activity), EVA parameters and Performance Factor, the three-series EVA pane with the data
// date, the control trend over versions, report templates and the formula help. Maths: workspace/logic/eva.js (baseline = F05 designation).
import React from 'react';
import * as X from '../logic/eva.ts';
import { baselineOf, baselineStatus } from '../logic/versions.ts';
import { tagProject, listTags } from '../logic/schedulePage.ts';
import { fmtDate } from '../../projects/store.ts';
import { isoOf } from '../logic/projectProps.ts';
import * as C from '../logic/costModel.js';
import * as G from '../logic/costCentres.ts';
import * as M from '../logic/materials.js';
import { makeCtx } from '../logic/ctx.js';
import * as RF from '../logic/reportFormats.ts';
import { materializeBaselineProject, readF209State } from '../../analysis/baselines/baselineSync.ts';
import F46SCurveChart from './F46SCurveChart.tsx';
import { useAppRev, useVersionList, Btn, Chip, Sec, Tabs, Kpi, money, downloadText, downloadBytes, printHtml } from './c08kit.tsx';
import type { WinWindowProps } from './winApi.ts';

const nf: any = (v: any, d: any = 3) => (v == null ? '—' : v.toLocaleString('en-GB', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pct: any = (v: any) => (v == null ? '—' : (v * 100).toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%');
const dmy: any = (iso: any) => (iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(2, 4) : '—');

export default function F46Window({ api, props }: WinWindowProps) {
  const t: any = api.t, app: any = api.app, store: any = app.projApi;
  useAppRev(api);
  const project: any = api.project(), startDate: any = app.state.startDate;
  const rows: any = app.state.projRows || [], active: any = app.projActive ? app.projActive() : null;
  const rec: any = (project.ext && project.ext.F46) || {};
  const param: any = rec.param && X.PARAM_KINDS.includes(rec.param.kind) ? rec.param : { kind: 'cost' };
  const scope: any = rec.scope || null, pfTyped: any = rec.pf != null && rec.pf !== '' ? +rec.pf : null;
  const [tab, setTab] = React.useState((props && props.tab) || 'ind');
  const [open, setOpen] = React.useState(false);
  const [tpl, setTpl] = React.useState('summary');
  const [fmt, setFmt] = React.useState('csv');
  const [calcN, setCalcN] = React.useState(0); // Calculate EVA / ES: a fresh calculation on demand
  const cur: any = money.bind(null, project.currency);
  const { versions, vers } = useVersionList(api);

  const bref: any = baselineOf(project), bst: any = baselineStatus(bref, rows, active ? active.project.code : '', ((cid: any) => listTags(store, cid)) as any);
  // WS-006: a tag baseline is the frozen state of that tag, not the stored version it hangs under
  const tagged: any = React.useMemo(() => (bst.ok && bref.tag != null ? tagProject(store, app.E, bst.cutoff.id, bref.tag) : null), [bst.ok && bst.cutoff.id, bref && bref.tag]); // eslint-disable-line react-hooks/exhaustive-deps
  const f209: any = readF209State(project);
  const f209Mat: any = React.useMemo(() => materializeBaselineProject(project, rec.f209Slot || null), [project, rec.f209Slot]);
  let baseline: any = null, baseNote: any = 'current';
  if (bst.ok) { const bv = tagged || vers.find((v: any) => v.id === bst.cutoff.id); if (bv) { baseline = bv.project; baseNote = bst.project.code + ' ' + bst.cutoff.label + (tagged ? ' · ' + bref.tagName : ''); } }
  else if (f209Mat) { baseline = f209Mat.project; baseNote = `${f209Mat.baseline.id} · ${f209Mat.baseline.name}`; }
  else if (!bref && vers.length > 1) { baseline = vers[0].project; baseNote = vers[0].label + ' (' + t('ws.eva.first_version') + ')'; }

  const dd: any = project.dataDate | 0;
  // the cost bases (cost centre, cost component) read the F32 cost calculation with the F58 centres; calculated only when one of them is chosen or reported
  const needCost: any = X.COST_BASES.has(param.kind) || tpl === 'centres' || tpl === 'components';
  const cost: any = React.useMemo(() => {
    if (!needCost) return null;
    try {
      const cpm: any = api.cpm(); if (!cpm || !cpm.S) return null;
      const ctx: any = makeCtx(project, cpm, isoOf(0, startDate));
      return { calc: C.calcModel(C.normalizeModel(api.ext('F32'), project), ctx, { materials: M.normalizeMaterials(api.ext('F59')) }), cmodel: G.normalizeCentres(api.ext('F58')) };
    } catch { return null; }
  }, [needCost, project, startDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const res: any = React.useMemo(() => X.evaCompute({ project, baseline, startDate, param, scope, pf: pfTyped, cost }), [project, baseline, startDate, JSON.stringify(param), scope, pfTyped, cost, calcN]); // eslint-disable-line react-hooks/exhaustive-deps
  const p: any = res.ok ? res.project : null;
  const trend: any = React.useMemo(() => (versions && versions.length ? X.evaTrend(vers, { baseline, param, scope, pf: pfTyped }) : []), [versions, project, baseline, JSON.stringify(param), scope, pfTyped]); // eslint-disable-line react-hooks/exhaustive-deps
  const phases: any = [...new Set(project.activities.map(X.phaseOf).filter(Boolean))];
  const save: any = (patch: any, label: any) => api.setExt('F46', { ...rec, ...patch }, label || t('ws.eva.label'));
  const unit: any = param.kind === 'hours' ? ' h' : '';
  const fmtV: any = (v: any) => (v == null ? '—' : param.kind === 'hours' || param.kind === 'volume' ? nf(v, 1) + unit : cur(v));
  const why: any = res.ok ? '' : t('ws.eva.r_' + String(res.reason).replace(/-/g, '_'));
  const pfDisabled: any = !p || p.noActual;
  const indRow: any = (r: any, key: any, label: any, lev: any, bold: any) => (
    <tr key={key} data-testid={'f46-row-' + key} style={bold ? { fontWeight: 700 } : undefined}>
      <td style={{ paddingLeft: 6 + lev * 14 }}>{label}</td>
      <td className="n c4-mono">{fmtV(r.acwp)}</td><td className="n c4-mono">{fmtV(r.bcwp)}</td><td className="n c4-mono">{fmtV(r.bcws)}</td>
      <td className="n c4-mono">{fmtV(r.cv)}</td><td className="n c4-mono">{pct(r.cvPct)}</td><td className="n c4-mono">{fmtV(r.sv)}</td><td className="n c4-mono">{pct(r.svPct)}</td>
      <td className="n c4-mono">{nf(r.cpi)}</td><td className="n c4-mono">{nf(r.spi)}</td><td className="n c4-mono">{nf(r.pf)}</td>
      <td className="n c4-mono">{fmtV(r.bac)}</td><td className="n c4-mono">{fmtV(r.eac)}</td><td className="n c4-mono">{fmtV(r.etc)}</td><td className="n c4-mono">{fmtV(r.vac)}</td><td className="n c4-mono">{pct(r.vacPct)}</td><td className="n c4-mono">{nf(r.tcpi)}</td>
      <td className="n c4-mono">{pct(r.psc)}</td><td className="n c4-mono">{pct(r.psp)}</td>
      <td className="n c4-mono">{r.svtHours == null ? '—' : nf(r.svtHours, 1)}</td><td className="n c4-mono">{r.svtWd == null ? '—' : nf(r.svtWd, 2)}</td><td className="n c4-mono">{nf(r.spit)}</td><td className="n c4-mono">{r.esWd == null ? '—' : nf(r.esWd, 2)}</td>
    </tr>
  );

  const curve: any = res.ok ? res.curve : { t: [], pv: [] };
  const series: any = vers.map((v: any) => { const r = X.evaCompute({ project: v.project, baseline, startDate, param, scope, pf: pfTyped }); return r.ok ? { dd: v.project.dataDate | 0, bcwp: (r as any).project.bcwp, acwp: (r as any).project.acwp, label: v.label } : null; }).filter(Boolean);

  // ---- report templates
  const csvRows: any = () => {
    const head: any = ['Level', 'Code', 'Name', 'ACWP', 'BCWP', 'BCWS', 'CV', 'CV%', 'SV', 'SV%', 'CPI', 'SPI', 'PF', 'BAC', 'EAC', 'ETC', 'VAC', 'VAC%', 'TCPI', 'PSc', 'PSp', 'SV(t) h', 'SV(t) d', 'SPI(t)', 'ES'];
    const line: any = (lev: any, code: any, name: any, r: any) => [lev, code, name, r.acwp, r.bcwp, r.bcws, r.cv, r.cvPct, r.sv, r.svPct, r.cpi, r.spi, r.pf, r.bac, r.eac, r.etc, r.vac, r.vacPct, r.tcpi, r.psc, r.psp, r.svtHours, r.svtWd, r.spit, r.esWd];
    if (tpl === 'centres' || tpl === 'components') {
      const list: any = X.evaByCost({ project, baseline, startDate, scope, pf: pfTyped, cost }, tpl === 'centres' ? 'centre' : 'component');
      return [[t(tpl === 'centres' ? 'ws.eva.col_centre' : 'ws.eva.col_component'), 'BAC', 'BCWS', 'BCWP', 'ACWP', 'CV', 'SV', 'CPI', 'SPI', 'EAC'], ...list.map((x: any) => (x.ok ? [x.code + ' ' + x.name, x.bac, x.bcws, x.bcwp, x.acwp, x.cv, x.sv, x.cpi, x.spi, x.eac] : [x.code + ' ' + x.name, t('ws.eva.r_' + String(x.reason).replace(/-/g, '_'))]))];
    }
    if (tpl === 'trend') return [['Version', 'Data date', 'Finish', 'Cost', 'SPI', 'CPI', 'EAC', 'SPI(t)'], ...trend.map((x: any) => [x.label, x.cutoff, x.finish, x.cost, x.spi, x.cpi, x.eac, x.spit])];
    const out: any = [head, line('Project', '', project.name, p)];
    if (tpl !== 'summary') for (const ph of res.phases) out.push(line('Phase', '', ph.name, ph));
    if (tpl === 'activities') for (const a of res.activities) out.push(line('Activity', a.id, a.name, a));
    return out;
  };
  const r4: any = (v: any) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);
  const exportReport: any = () => {
    const rows: any = csvRows().map((r: any) => r.map(r4));
    if (fmt === 'csv') { downloadText(api, 'eva-' + tpl + '.csv', rows.map((r: any) => r.map((c: any) => { const s = c == null ? '' : String(c); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n') + '\n', 'text/csv'); return; }
    const rep: any = RF.reportFromRows(t('ws.eva.t_' + tpl), rows, { subtitle: project.name + ' · ' + t('ws.eva.dd', { date: fmtDate(isoOf(dd, startDate)) }) + ' · ' + t('ws.eva.p_' + param.kind) + ' · ' + baseTxt });
    const b: any = RF.build(rep, fmt, 'eva-' + tpl);
    if (b.html) printHtml(b.html); else if (b.bytes) downloadBytes(api, b.name, b.bytes, b.mime); else downloadText(api, b.name, b.text, b.mime);
  };
  const baseTxt: any = baseNote === 'current' ? t('ws.eva.no_baseline') : baseNote;

  return (
    <div className="c4" data-testid="f46">
      <div className="c4-head">
        <span className="c4-title">{t('ws.eva.title')}</span>
        <span className="c4-sub" data-testid="f46-dd">{t('ws.eva.dd', { date: fmtDate(isoOf(dd, startDate)) })}</span>
        <Chip kind={bref && bst.missing ? 'bad' : baseNote === 'current' ? 'warn' : 'good'} testid="f46-base">{t('ws.eva.baseline')}: {baseTxt}</Chip>
        {f209.list.length > 0 && !bst.ok ? (
          <select aria-label="F209 Baseline Slot" value={rec.f209Slot || f209.evmSlot} onChange={(e: any) => save({ f209Slot: e.target.value })} data-testid="f46-f209-slot">
            <option value="project">Project BL</option>
            <option value="primary">Primary (BL1)</option>
            <option value="secondary">Secondary (BL2)</option>
            <option value="tertiary">Tertiary (BL3)</option>
          </select>
        ) : null}
        <span className="c4-grow" />
        <Btn onClick={() => setOpen((o: any) => !o)} data-testid="f46-params-btn">{t('ws.eva.params')}</Btn>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ v: 'ind', label: t('ws.eva.tab_ind') }, { v: 'pane', label: t('ws.eva.tab_pane') }, { v: 'trend', label: t('ws.eva.tab_trend') }, { v: 'rep', label: t('ws.eva.tab_rep') }, { v: 'help', label: t('ws.eva.tab_help') }]} />
      <div className="c4-body">
        {open ? (
          <Sec title={t('ws.eva.params')} testid="f46-params">
            <div className="c8-form">
              <label className="c4-field">{t('ws.eva.param')}
                <select value={param.kind} onChange={(e: any) => save({ param: { kind: e.target.value, resource: (project.resources[0] || {}).id, centre: '', component: '' } })} data-testid="f46-param">
                  {X.PARAM_KINDS.map((k: any) => <option key={k} value={k}>{t('ws.eva.p_' + k)}</option>)}
                </select></label>
              {param.kind === 'centre' ? (
                <label className="c4-field">{t('ws.eva.centre')}
                  <select value={param.centre || ''} onChange={(e: any) => save({ param: { kind: 'centre', centre: e.target.value } })} data-testid="f46-centre"><option value="">-</option>{G.normalizeCentres(api.ext('F58')).centres.map((c: any) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></label>
              ) : null}
              {param.kind === 'component' ? (
                <label className="c4-field">{t('ws.eva.component')}
                  <select value={param.component || ''} onChange={(e: any) => save({ param: { kind: 'component', component: e.target.value } })} data-testid="f46-component"><option value="">-</option>{C.normalizeModel(api.ext('F32'), project).components.map((c: any) => <option key={c.id} value={c.id}>{c.code} {c.name}</option>)}</select></label>
              ) : null}
              {param.kind === 'resource' ? (
                <label className="c4-field">{t('ws.eva.component')}
                  <select value={param.resource || ''} onChange={(e: any) => save({ param: { kind: 'resource', resource: e.target.value } })} data-testid="f46-resource">{(project.resources || []).map((r: any) => <option key={r.id} value={r.id}>{r.id} {r.name}</option>)}</select></label>
              ) : null}
              <label className="c4-field">{t('ws.eva.scope')}
                <select value={scope || ''} onChange={(e: any) => save({ scope: e.target.value || null })} data-testid="f46-scope"><option value="">{t('ws.eva.whole')}</option>{phases.map((ph: any) => <option key={ph} value={ph}>{ph}</option>)}</select></label>
              <label className="c4-field" title={pfDisabled ? t('ws.eva.pf_needs') : ''}>{t('ws.eva.pf')}
                <input type="number" step="0.01" min="0" disabled={pfDisabled} placeholder={p && p.pfDefault ? nf(p.pfDefault) : '1 / CPI'} defaultValue={pfTyped == null ? '' : pfTyped} key={String(pfTyped) + pfDisabled}
                  onBlur={(e: any) => { const v = e.target.value === '' ? null : +e.target.value; if (v !== pfTyped) save({ pf: v }, t('ws.eva.pf')); }} onKeyDown={(e: any) => { if (e.key === 'Enter') e.target.blur(); }} data-testid="f46-pf" /></label>
            </div>
            <div className="c8-bar" style={{ marginTop: 6 }}>
              <Btn kind="primary" onClick={() => { setCalcN((n: any) => n + 1); if (app.projLoad) app.projLoad(); }} data-testid="f46-calc">{t('ws.eva.calc')}</Btn>
              <Btn onClick={() => { api.setExt('F46', {}, t('ws.eva.reset_label')); setCalcN((n: any) => n + 1); }} disabled={!rec.param && !rec.scope && rec.pf == null} data-testid="f46-reset">{t('ws.eva.reset')}</Btn>
            </div>
            {pfDisabled && p ? <div className="c4-note" data-testid="f46-pf-why">{t('ws.eva.pf_needs')}</div> : null}
            <div className="c4-note">{t('ws.eva.pf_note')}</div>
          </Sec>
        ) : null}
        {!res.ok ? <div className="c8-banner bad" data-testid="f46-none" role="status">{why}</div> : null}
        {res.ok && res.notes.some((n: any) => n.code === 'unmatched') ? <div className="c4-note">{t('ws.eva.unmatched', { n: res.notes.find((n: any) => n.code === 'unmatched').n })}</div> : null}

        {res.ok && tab === 'ind' ? (
          <>
            <div className="c4-kpis">
              <Kpi label="SPI" value={nf(p.spi)} testid="f46-spi" /><Kpi label="CPI" value={nf(p.cpi)} sub={p.noActual ? t('ws.eva.pf_needs') : ''} testid="f46-cpi" />
              <Kpi label="BAC" value={fmtV(p.bac)} testid="f46-bac" /><Kpi label="BCWS" value={fmtV(p.bcws)} testid="f46-bcws" /><Kpi label="BCWP" value={fmtV(p.bcwp)} testid="f46-bcwp" /><Kpi label="ACWP" value={fmtV(p.acwp)} testid="f46-acwp" /><Kpi label="EAC" value={fmtV(p.eac)} testid="f46-eac" /><Kpi label="ETC" value={fmtV(p.etc)} testid="f46-etc" /><Kpi label="VAC" value={fmtV(p.vac)} testid="f46-vac" />
            </div>
            <div className="c8-scroll" style={{ flex: 1, minHeight: 160 }}>
              <table className="c4-tbl" data-testid="f46-table" style={{ minWidth: 1780 }}>
                <thead><tr><th>{t('ws.eva.level')}</th>{['ACWP', 'BCWP', 'BCWS', 'CV', 'CV%', 'SV', 'SV%', 'CPI', 'SPI', 'PF', 'BAC', 'EAC', 'ETC', 'VAC', 'VAC%', 'TCPI', 'PSc', 'PSp', 'SV(t) h', 'SV(t) d', 'SPI(t)', 'ES'].map((h: any) => <th key={h} className="n">{h}</th>)}</tr></thead>
                <tbody>
                  {indRow(p, 'project', project.name, 0, true)}
                  {res.phases.map((ph: any) => indRow(ph, 'phase-' + ph.name, ph.name, 1))}
                  {res.activities.map((a: any) => indRow(a, a.id, a.id + ' ' + a.name, 2))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}

        {res.ok && tab === 'pane' ? (
          <Sec title={t('ws.eva.pane')} testid="f46-pane">
            <F46SCurveChart
              curve={curve}
              dd={dd}
              bac={p ? p.bac : 0}
              currentEv={p ? p.bcwp : 0}
              currentAc={p ? p.acwp : null}
              series={series}
              startDate={startDate}
              isoOfDay={isoOf}
              dataDateLabel={t('ws.eva.data_date')}
              paneLabel={t('ws.eva.pane')}
            />
          </Sec>
        ) : null}
        {!res.ok && tab === 'pane' ? <div className="c4-note" data-testid="f46-pane-none">{t('ws.eva.pane_none')}</div> : null}

        {tab === 'trend' ? (
          <div className="c8-scroll" style={{ flex: 1, minHeight: 140 }}>
            <table className="c4-tbl" data-testid="f46-trend">
              <thead><tr><th>{t('ws.eva.version')}</th><th>{t('ws.eva.data_date')}</th><th>{t('ws.eva.finish')}</th><th className="n">{t('ws.eva.cost')}</th><th className="n">SPI</th><th className="n">CPI</th><th className="n">EAC</th><th className="n">SPI(t)</th></tr></thead>
              <tbody>
                {trend.map((x: any, i: any) => <tr key={i} data-testid={'f46-trend-' + i}><td><b>{x.label}</b></td><td>{dmy(x.cutoff)}</td><td>{dmy(x.finish)}</td><td className="n c4-mono">{x.cost == null ? '—' : cur(x.cost)}</td><td className="n c4-mono">{nf(x.spi)}</td><td className="n c4-mono">{nf(x.cpi)}</td><td className="n c4-mono">{x.eac == null ? '—' : cur(x.eac)}</td><td className="n c4-mono">{nf(x.spit)}</td></tr>)}
                {!trend.length ? <tr><td colSpan={8} className="c4-muted">{t('ws.eva.no_versions')}</td></tr> : null}
              </tbody>
            </table>
          </div>
        ) : null}

        {tab === 'rep' ? (
          <Sec title={t('ws.eva.templates')} testid="f46-report">
            <div className="c8-bar">
              <select value={tpl} onChange={(e: any) => setTpl(e.target.value)} aria-label={t('ws.eva.templates')} data-testid="f46-tpl">{['summary', 'phases', 'activities', 'trend', 'centres', 'components'].map((k: any) => <option key={k} value={k}>{t('ws.eva.t_' + k)}</option>)}</select>
              <select value={fmt} onChange={(e: any) => setFmt(e.target.value)} aria-label={t('ws.eva.format')} data-testid="f46-fmt">{['csv', 'docx', 'pdf', 'xlsx', 'md'].map((k: any) => <option key={k} value={k}>{RF.formatOf(k) ? (RF.formatOf(k) as any).label : 'CSV'}</option>)}</select>
              <Btn kind="primary" onClick={exportReport} disabled={tpl === 'trend' || tpl === 'centres' || tpl === 'components' ? !(tpl === 'trend' || cost) : !res.ok} data-testid="f46-export">{t('ws.eva.export')}</Btn>
            </div>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.eva.report_note')}</div>
          </Sec>
        ) : null}

        {tab === 'help' ? (
          <Sec title={t('ws.eva.tab_help')} testid="f46-help">
            <table className="c4-tbl"><thead><tr><th>{t('ws.eva.indicator')}</th><th>{t('ws.eva.formula')}</th><th>{t('ws.eva.source')}</th></tr></thead>
              <tbody>{HELP.map(([k, f, s]: any) => <tr key={k}><td><b>{k}</b></td><td className="c4-mono">{f}</td><td><Chip kind={s === 'standard' ? 'warn' : 'good'}>{t('ws.eva.src_' + s)}</Chip></td></tr>)}</tbody></table>
            <div className="c4-note" style={{ marginTop: 6 }}>{t('ws.eva.help_note')}</div>
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
const HELP: any = [
  ['BAC', 'sum of the budgets (units x rate x duration, or the activity cost)', 'spider'], ['BCWS', 'BAC x planned share of the baseline at the data date', 'spider'], ['BCWP', 'BAC x physical % complete', 'spider'], ['ACWP', 'actual cost from the performance archive', 'spider'],
  ['SV / CV', 'BCWP - BCWS / BCWP - ACWP', 'spider'], ['SPI / CPI', 'BCWP / BCWS / BCWP / ACWP', 'spider'], ['PF', 'default 1 / CPI; typed value overrides; needs actual cost', 'spider'], ['EAC', 'ACWP + (BAC - BCWP) x PF', 'spider'],
  ['SV% / CV%', 'SV / BCWS, CV / BCWP', 'standard'], ['ETC, VAC, VAC%', 'EAC - ACWP, BAC - EAC, VAC / EAC', 'standard'], ['TCPI', '(BAC - BCWP) / (EAC - ACWP)', 'standard'], ['PSc / PSp', 'BCWS / BAC, BCWP / BAC', 'standard'],
  ['ES', 'time on the planned-value curve where PV = BCWP (working days)', 'standard'], ['SV(t), SPI(t)', 'ES - AT, ES / AT (AT = working time to the data date)', 'standard'],
];
