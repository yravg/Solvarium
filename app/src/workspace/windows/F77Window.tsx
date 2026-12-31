// F77 Cost and material periods (board F-02): the cost calculation of F32 and the material consumption of F59 pivoted by week / month / quarter / year,
// with basis total / planned / actual and the data-date split. Reads only; nothing is edited here. Logic: workspace/logic/periodsView.js.
import React, { useState, useEffect, useMemo } from 'react';
import * as C from '../logic/costModel.js';
import * as M from '../logic/materials.js';
import * as PV from '../logic/periodsView.ts';
import { dayToIso, fmtDate } from '../logic/ctx.js';
import { readEffective } from '../logic/editions.js';
import { addStrings } from '../../i18n/index.js';
import w2a from '../../i18n/ws/p6Wave2a.json' with { type: 'json' };
import { readFinancialPeriods } from '../../analysis/progress/financialPeriods.ts';
addStrings(w2a);
import { useSchedule, useExt, Btn, Chip, Tabs, Seg, Err, download, csvOf, ticks, kfmt } from './c06kit.tsx';
import { moneyText } from '../../util/money.ts';
import type { C06Api } from './c06kit.tsx';

interface PeriodCol {
  key: string;
  label: string;
  phase: string;
}

interface CostPeriodRow {
  id: string;
  code: string;
  name: string;
  cells: number[];
  total: number;
}

interface CostPeriodView {
  ok: boolean;
  empty?: boolean;
  days?: number;
  n?: number;
  max?: number;
  cols: PeriodCol[];
  rows: CostPeriodRow[];
  totals: number[];
  cum: number[];
  grand: number;
  peak: { label: string; value: number };
}

interface MatPeriodRow {
  id: string;
  code: string;
  name: string;
  unit: string;
  price: number;
  qty: number[];
  cost: number[];
  qtyTotal: number;
  costTotal: number;
}

interface MatPeriodView {
  ok: boolean;
  empty?: boolean;
  days?: number;
  n?: number;
  max?: number;
  cols: PeriodCol[];
  rows: MatPeriodRow[];
  costTotals: number[];
  grand: number;
}

export interface F77WindowProps {
  api: C06Api & {
    t: (k: string, v?: Record<string, unknown>) => string;
    role: () => string;
    open: (id: string, props?: unknown) => void;
  };
  props?: { maxCols?: number | string; largeAt?: number | string };
}

const KEEP = 4; // components drawn in the chart; the rest are one group (the table lists all)
const LARGE = 300; // ASSUMED: from this many activities the first pricing shows the loading state (props.largeAt overrides it)
const VW = 840, VH = 126, X0 = 56, X1 = 830, BASE = 104, TOP = 6;

function Chart({ t, view, ctx, period, cur }: { t: (k: string, v?: Record<string, unknown>) => string; view: CostPeriodView; ctx: { dd: number; startIso: string }; period: string; cur: string }) {
  // MONEY-01: the chart's spoken total carries the project currency code, the one canonical notation shared by all cost screens.
  const money0 = (v: any) => (v == null ? '–' : moneyText(Math.round(v), cur, 0));
  const cs = PV.chartSeries(view, KEEP) as { shown: CostPeriodRow[]; other?: { cells: number[]; n: number } }, n = view.cols.length;
  const segs = [...cs.shown.map((r, i) => ({ key: r.id, cls: 's' + (i + 1), cells: r.cells })), ...(cs.other ? [{ key: '~other', cls: 's5', cells: cs.other.cells }] : [])];
  const hi = Math.max(1, ...view.totals), tk = ticks(0, hi, 3), top = Math.max(hi, tk.list[tk.list.length - 1]), y = (v: number) => BASE - (v / top) * (BASE - TOP);
  const slot = (X1 - X0) / n, bw = Math.max(2, Math.min(62, slot * 0.54)), step = Math.ceil(n / 12);
  const cx = (i: number) => X0 + slot * i + slot / 2;
  const alt = t('ws.per.chart_alt', { period: t('ws.per.p_' + period).toLowerCase(), from: view.cols[0].label, to: view.cols[n - 1].label, peak: view.peak.label, value: money0(view.peak.value) });
  const ddi = ctx.dd > 0 ? view.cols.findIndex(c => c.phase !== 'actual') : -1;
  const ddx = ddi < 0 ? null : view.cols[ddi].phase === 'split' ? cx(ddi) : X0 + slot * ddi;
  return (
    <svg viewBox={'0 0 ' + VW + ' ' + VH} className="c6-chart" role="img" aria-label={alt} data-testid="f77-chart">
      <defs>
        <pattern id="f77-pt-s1" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" style={{ fill: 'var(--s1)' }} /></pattern>
        <pattern id="f77-pt-s2" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" style={{ fill: 'var(--s2)' }} /></pattern>
        <pattern id="f77-pt-s3" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" style={{ fill: 'var(--s3)' }} /><line x1="0" y1="0" x2="0" y2="6" style={{ stroke: 'var(--panel, #FFFFFF)', strokeWidth: 2 }} /></pattern>
        <pattern id="f77-pt-s4" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" style={{ fill: 'var(--s4)' }} /><circle cx="3" cy="3" r="1.1" style={{ fill: 'var(--panel, #FFFFFF)' }} /></pattern>
        <pattern id="f77-pt-s5" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" style={{ fill: 'var(--s5)' }} /></pattern>
      </defs>
      <line x1={X0} x2={X1} y1={BASE} y2={BASE} className="ax" />
      <text x={X0 - 4} y="12" textAnchor="end">{kfmt(top)}</text>
      {view.cols.map((c, i) => {
        let acc = 0;
        return (
          <g key={c.key}>
            {segs.map(sg => { const v = Math.max(0, sg.cells[i]); if (!(v > 0)) return null; const y1 = y(acc + v), h = y(acc) - y1; acc += v; return <rect key={sg.key} x={cx(i) - bw / 2} y={y1} width={bw} height={h} className={sg.cls} style={{ fill: 'url(#f77-pt-' + sg.cls + ')' }} />; })}
            {i % step === 0 ? <text x={cx(i)} y="118" textAnchor="middle">{c.label}</text> : null}
          </g>
        );
      })}
      {ddx != null ? <><line x1={ddx} x2={ddx} y1="0" y2={BASE} className="dd" /><text x={ddx + 4} y="12" className="ddt">{t('ws.per.dd_line', { date: fmtDate(dayToIso(ctx.startIso, ctx.dd)) })}</text></> : null}
    </svg>
  );
}

export default function F77Window({ api, props }: F77WindowProps) {
  const t = api.t, S = useSchedule(api);
  const [cost] = useExt(api, 'F32', C.normalizeModel);
  const [mats] = useExt(api, 'F59', M.normalizeMaterials);
  const [tab, setTab] = useState<string>('cost');
  const [basis, setBasis] = useState<string>('total');
  const [period, setPeriod] = useState<string>('month');
  const [show, setShow] = useState<string>('qty');
  const ctx = S.ctx as ({ dd: number; startIso: string } & Record<string, unknown>) | null;
  const project = S.project as ({ name?: string; currency?: string; activities?: unknown[] } & Record<string, unknown>) | null;
  const max = (props && +props.maxCols!) || PV.MAX_COLS;
  const nActs = ((project && project.activities) || []).length, large = nActs >= ((props && +props.largeAt!) || LARGE);
  const [warm, setWarm] = useState<boolean>(!large); // large project: paint the loading state first, then price it
  useEffect(() => { if (warm) return undefined; const h = setTimeout(() => setWarm(true), 50); return () => clearTimeout(h); }, [warm]);
  const viewer = (() => { try { return api.role() === 'viewer' || readEffective(globalThis.localStorage).edition === 'viewer'; } catch { return false; } })();
  const hasDd = !!ctx && ctx.dd > 0, eff = !hasDd && basis === 'actual' ? 'total' : basis;
  const calc = useMemo(() => (ctx && warm ? C.calcModel(cost, ctx, { materials: mats }) : null), [cost, ctx, mats, warm]);
  const cv = useMemo<CostPeriodView | null>(() => (calc ? PV.componentPeriods(calc, ctx, { period, basis: eff, max }) as CostPeriodView : null), [calc, ctx, period, eff, max]);
  const mv = useMemo<MatPeriodView | null>(() => (ctx && warm ? PV.materialPeriods(mats, ctx, { period, basis: eff, max }) as MatPeriodView : null), [mats, ctx, warm, period, eff, max]);
  if (ctx && !warm) return (
    <div className="c6" data-testid="f77"><div className="c6-loading" data-testid="f77-loading" role="status" aria-busy="true">
      <div className="c6-skel" /><div className="c6-skel" style={{ flexBasis: '60%' }} />
      <span>{t('ws.per.loading', { n: nActs.toLocaleString('en-GB'), name: (project && project.name) || '' })}</span></div></div>);
  if (!ctx || !calc || !cv || !mv) return <div className="c6" data-testid="f77"><div className="c6-body"><div className="c6-note">{t('ws.per.no_schedule')}</div></div></div>;
  const cur = (project && project.currency) || '£';
  // MONEY-01: every amount on this screen carries the project currency code - the one canonical notation shared by all cost screens.
  const money0 = (v: any) => (v == null ? '–' : moneyText(Math.round(v), cur, 0));
  const view = tab === 'cost' ? cv : mv;
  const spanText = (days?: number) => { const s = PV.spanOf(days); return t('ws.per.span_' + (s.unit === 'year' ? 'y' : 'm') + (s.n === 1 ? '1' : ''), { n: s.n }); };
  const tooFine = view && !view.ok ? <><b>{t('ws.per.too_fine_title')}</b> {t('ws.per.too_fine_span', { span: spanText(view.days) })} {t('ws.per.too_fine', { period: t('ws.per.p_' + period), n: view.n, max: view.max })}</> : null;
  const phase = (c: PeriodCol) => t('ws.per.ph_' + c.phase);
  const exportCsv = () => {
    if (!view || !view.ok || view.empty) return;
    download(api, 'periods-' + (tab === 'cost' ? 'cost' : 'materials-' + show) + '-' + period + '-' + eff + '.csv', csvOf(PV.periodsCsv(view, { kind: show })));
  };
  const th = (c: PeriodCol) => <th key={c.key} className="n" scope="col">{c.label}<br /><span className="ph" data-testid={'f77-ph-' + c.key}>{phase(c)}</span></th>;
  const qty = (v: number) => (v === 0 ? <span className="c6-muted">{'–'}</span> : Number(v.toFixed(2)).toLocaleString('en-GB'));
  const cash = (v: number) => (v === 0 ? <span className="c6-muted">{'–'}</span> : money0(v));

  const renderCost = () => {
    if (cv.empty) return (
      <div className="c6-body" data-testid="f77-empty"><b>{t('ws.per.empty_title')}</b><p className="c6-note">{t('ws.per.empty')}</p><div className="c6-row"><Btn kind="sm" onClick={() => api.open('F32')} testid="f77-open-cost">{t('ws.per.open_cost')}</Btn></div></div>);
    const cs = PV.chartSeries(cv, KEEP) as { shown: CostPeriodRow[]; other?: { n: number } }, rc = mv.ok ? PV.reconcileMaterials(calc, mv) : { fed: false, codes: [] as string[] };
    return (
      <div className="c6-body">
        <Chart t={t} view={cv} ctx={ctx} period={period} cur={cur} />
        <div className="c6-legend" data-testid="f77-legend">
          {cs.shown.map((r, i) => <span key={r.id}><i className={'sw s' + (i + 1)} />{r.code} {r.name}</span>)}
          {cs.other ? <span><i className="sw s5" />{t('ws.per.other', { n: cs.other.n })}</span> : null}
        </div>
        <div className="c6-scroll"><table className="c6-tbl fixed" style={{ minWidth: 190 + (cv.cols.length + 1) * 78 }} aria-label={t('ws.per.cost_table')} data-testid="f77-cost-table">
          <colgroup><col style={{ width: 190 }} />{cv.cols.map(c => <col key={c.key} style={{ width: 78 }} />)}<col style={{ width: 90 }} /></colgroup>
          <thead><tr><th scope="col">{t('ws.per.col_component')}</th>{cv.cols.map(th)}<th className="n" scope="col">{t('ws.per.col_total')}</th></tr></thead>
          <tbody>
            {cv.rows.map(r => <tr key={r.id} data-testid={'f77-row-' + r.code}><th scope="row"><b className="c6-mono">{r.code}</b> {r.name}</th>{r.cells.map((v, i) => <td key={i} className="n">{money0(v)}</td>)}<td className="n"><b>{money0(r.total)}</b></td></tr>)}
            <tr className="tot" data-testid="f77-total"><th scope="row">{t('ws.per.row_total')}</th>{cv.totals.map((v, i) => <td key={i} className="n">{money0(v)}</td>)}<td className="n" data-testid="f77-grand">{money0(cv.grand)}</td></tr>
            <tr className="sub"><th scope="row">{t('ws.per.row_cum')}</th>{cv.cum.map((v, i) => <td key={i} className="n">{money0(v)}</td>)}<td /></tr>
          </tbody></table></div>
        <p className="c6-note">{t('ws.per.note_phase')}{rc.fed ? ' ' + t('ws.per.note_mat', { code: rc.codes.join(', ') }) : ''}{cs.other ? ' ' + t('ws.per.note_chart', { n: KEEP }) : ''}</p>
      </div>);
  };

  const renderMaterials = () => {
    if (mv.empty) return (
      <div className="c6-body" data-testid="f77-mat-empty"><p className="c6-note">{t('ws.per.mat_empty')}</p><div className="c6-row"><Btn kind="sm" onClick={() => api.open('F59')} testid="f77-open-mat">{t('ws.per.open_mat')}</Btn></div></div>);
    const rc = PV.reconcileMaterials(calc, mv), cols = mv.cols;
    const chip = rc.fed ? (rc.match ? <Chip kind="good" testid="f77-rec">{t('ws.per.rec_ok', { code: rc.codes.join(', '), value: money0(rc.materials) })}</Chip>
      : <Chip kind="warn" testid="f77-rec">{t('ws.per.rec_diff', { code: rc.codes.join(', '), cost: money0(rc.costRow), mat: money0(rc.materials), diff: money0(rc.diff) })}</Chip>)
      : <Chip testid="f77-rec">{t('ws.per.rec_none', { value: money0(rc.materials) })}</Chip>;
    return (
      <div className="c6-body">
        <div className="c6-row"><span className="c6-lbl">{t('ws.per.show')}</span>
          <Seg testid="f77-show" value={show} onChange={setShow} options={[{ v: 'qty', label: t('ws.per.show_qty') }, { v: 'cost', label: t('ws.per.show_cost') + ' (' + cur + ')' }]} />{chip}</div>
        <div className="c6-scroll"><table className="c6-tbl fixed" style={{ minWidth: 300 + (cols.length + 1) * 78 }} aria-label={t(show === 'qty' ? 'ws.per.qty_table' : 'ws.per.mat_cost_table')} data-testid="f77-mat-table">
          <colgroup><col style={{ width: 190 }} /><col style={{ width: 50 }} /><col style={{ width: 70 }} />{cols.map(c => <col key={c.key} style={{ width: 78 }} />)}<col style={{ width: 90 }} /></colgroup>
          <thead><tr><th scope="col">{t('ws.per.m_material')}</th><th scope="col">{t('ws.per.m_unit')}</th><th className="n" scope="col">{t('ws.per.m_price')}</th>{cols.map(th)}<th className="n" scope="col">{t('ws.per.col_total')}</th></tr></thead>
          <tbody>
            {mv.rows.map(r => <tr key={r.id} data-testid={'f77-mrow-' + r.code}><th scope="row"><b className="c6-mono">{r.code}</b> {r.name}</th><td className="c6-mono">{r.unit}</td><td className="n">{r.price}</td>
              {(show === 'qty' ? r.qty : r.cost).map((v, i) => <td key={i} className="n">{show === 'qty' ? qty(v) : cash(v)}</td>)}<td className="n"><b>{show === 'qty' ? qty(r.qtyTotal) : money0(r.costTotal)}</b></td></tr>)}
            {show === 'cost' ? <tr className="tot" data-testid="f77-mat-total"><th scope="row">{t('ws.per.row_total')}</th><td /><td />{mv.costTotals.map((v, i) => <td key={i} className="n">{money0(v)}</td>)}<td className="n" data-testid="f77-mat-grand">{money0(mv.grand)}</td></tr> : null}
          </tbody></table></div>
        <p className="c6-note">{t('ws.per.mat_note')}</p>
        <div className="c6-row"><Btn kind="sm" onClick={() => api.open('F68')} testid="f77-open-balance">{t('ws.per.open_balance')}</Btn></div>
      </div>);
  };

  return (
    <div className="c6" data-testid="f77">
      <div className="c6-head"><span className="c6-title">{t('ws.per.title')}</span><span className="c6-sub">{(project && project.name) || ''} · {cur} · {t('ws.per.data_date')} {hasDd ? fmtDate(dayToIso(S.startIso, ctx.dd)) : '–'}</span><span className="c6-grow" />
        <Btn kind="sm" onClick={() => api.open('F210', { tab: 'periods' })} testid="f77-open-f210">{t('ws.w2a.fin_periods_btn', { n: readFinancialPeriods(project as never).periods.length })}</Btn>
        <Btn kind="sm" onClick={exportCsv} disabled={!view || !view.ok || view.empty} testid="f77-csv">{t('ws.per.export')}</Btn>
        {viewer ? <Btn kind="sm dashed" disabled testid="f77-edit">{t('ws.per.edit_entries')}</Btn> : null}</div>
      {viewer ? <div className="c6-toolbar"><span className="c6-note" data-testid="f77-viewer">{t('ws.per.viewer_note')}</span></div> : null}
      <div className="c6-toolbar">
        <span className="c6-lbl">{t('ws.per.basis')}</span>
        <Seg testid="f77-basis" value={eff} onChange={setBasis} options={[{ v: 'total', label: t('ws.per.b_total') }, { v: 'planned', label: t('ws.per.b_planned') }, { v: 'actual', label: t('ws.per.b_actual'), off: !hasDd, title: hasDd ? '' : t('ws.per.actual_off') }]} />
        <span className="c6-lbl">{t('ws.per.period')}</span>
        <Seg testid="f77-period" value={period} onChange={setPeriod} options={(PV.PERIODS as string[]).map(p => ({ v: p, label: t('ws.per.p_' + p) }))} />
        {hasDd ? null : <span className="c6-note" data-testid="f77-actual-off">{t('ws.per.actual_off')}</span>}
      </div>
      <Tabs tabs={[{ v: 'cost', label: t('ws.per.tab_cost') }, { v: 'mat', label: t('ws.per.tab_mat') }]} value={tab} onChange={setTab} prefix="f77-tab" />
      {tooFine ? <div className="c6-body"><Err text={tooFine as unknown as string} testid="f77-too-fine" /></div> : tab === 'cost' ? renderCost() : renderMaterials()}
    </div>
  );
}
