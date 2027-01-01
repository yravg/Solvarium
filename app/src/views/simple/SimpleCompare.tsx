import Delivery from '../whatif/Delivery.tsx';
import { fromEntries } from '../whatif/deliverySources.ts';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import simpleStrings from '../../i18n/ws/simple.json' with { type: 'json' };
import { compareRows } from '../../workspace/logic/simpleMode.ts';
import { evaluateProjectValue, evaluateValueDistribution, diffProjectValue, attributeValueDelta } from '../../analysis/value/valueFunction.ts';
import { isoAddDays } from '../../util/dates.ts';
import { moneyText } from '../../util/money.ts';
import { L } from './simpleLabels.ts';

addStrings(simpleStrings);
const LIMIT = 40;

const DeliveryComp = Delivery as (props: Record<string, any>) => ReactElement | null;

export interface SimpleCompareProps {
  app: Record<string, any>;
  onDone?: ((decision: 'applied' | 'discarded') => void) | null;
}

const fmtDay = (startISO: string, d: number | null | undefined): string => {
  if (d == null || !Number.isFinite(d)) return '—';
  try { return isoAddDays(startISO || '2026-06-15', Math.round(d)); } catch { return 'D' + d; }
};

// MONEY-01: the component-scoped helpers below render through the canonical money
// notation (util/money.ts), keyed on the project's currency code.

export default function SimpleCompare({ app, onDone = null }: SimpleCompareProps): ReactElement {
  // MONEY-01: the one on-screen money notation (util/money.ts) - the project's currency code labels the amount.
  const cur = String((app && app.project && app.project.currency) || '');
  const fmtMoney = (n: number | null | undefined): string => moneyText(n == null ? 0 : +n, cur);
  const fmtSignedMoney = (n: number | null | undefined): string => { const v = Number(n) || 0; return (v > 0 ? '+' : '') + fmtMoney(v); };
  const fmtSignedNum = (n: number | null | undefined): string => { const v = Number(n) || 0; return (v > 0 ? '+' : '') + v; };
  const [wfOpen, setWfOpen] = useState(true);
  const [whyOpen, setWhyOpen] = useState(true);
  const level = app.simpleLevel ? app.simpleLevel() : null;
  const c = app.state.simple && app.state.simple.compare;
  if (!level || !c) return <div className="smw-card" data-testid="simple-compare-none">{tr('ws.simple.none')}</div>;
  const stale = app.simpleLevelStale();
  const startISO: string = (app.state && app.state.startDate) || '2026-06-15';
  const all: Array<Record<string, any>> = compareRows(app.project, level.now, level.res, Infinity);
  const rows = all.slice(0, LIMIT);
  const span = Math.max(1, ...all.map(r => Math.max(r.f0, r.f1)));

  const f222 = (app.project && app.project.ext && app.project.ext.F222) || {};
  const nowSpan = (level.now && (level.now.makespanWd ?? level.now.makespan)) || c.before || 1;
  const levSpan = (level.res && (level.res.makespanWd ?? level.res.makespan)) || c.after || 1;
  const nowPlan = { ...level.now, ok: true, makespan: nowSpan, makespanWd: nowSpan };
  const levTf = level.res && level.res.TF
    ? level.res.TF
    : Object.fromEntries(((app.project && app.project.activities) || []).map((a: Record<string, any>) => [a.id, Math.max(0, levSpan - (level.res && level.res.F && level.res.F[a.id] != null ? level.res.F[a.id] : levSpan))]));
  const levPlan = { ...level.res, ok: true, makespan: levSpan, makespanWd: levSpan, TF: levTf };
  const nowDist0 = evaluateValueDistribution(app.project, nowPlan, f222, { iterations: 80 });
  const anchorSpec = { ...f222, baselineFinishWd: nowDist0.baselineWd, targetFinishWd: nowDist0.targetWd };
  const nowEval = evaluateProjectValue(app.project, nowPlan, anchorSpec);
  const nowDist = evaluateValueDistribution(app.project, nowPlan, anchorSpec, { iterations: 80 });
  const levEval = evaluateProjectValue(app.project, levPlan, anchorSpec);
  const levDist = evaluateValueDistribution(app.project, levPlan, anchorSpec, { iterations: 80 });
  const wf = diffProjectValue(nowEval, levEval);
  const wfMax = Math.max(1, ...wf.bars.map((b: Record<string, any>) => Math.abs(b.delta)));
  const drivers: Array<Record<string, any>> = attributeValueDelta(app.project, nowPlan, levPlan, anchorSpec);

  return (
    <div className="smw-cmp" data-testid="simple-compare">
      <div className="smw-cmp-head">
        <div className="smw-cmp-kpis">
          <div className="smw-cmp-kpi" data-testid="simple-compare-span">
            <span className="smw-kpi-l">{tr('ws.simple.finish')}</span>
            <div className="smw-cmp-kpi-val">
              <span>{`${c.before} ${c.unit}`}</span>
              <span>→</span>
              <span>{`${c.after} ${c.unit}`}</span>
            </div>
          </div>
          <div className="smw-cmp-kpi" data-testid="simple-compare-over">
            <span className="smw-kpi-l">{tr('ws.simple.over')}</span>
            <div className="smw-cmp-kpi-val">
              <span className="smw-pill bad">{c.overNow}</span>
              <span>→</span>
              <span className={'smw-pill ' + (c.overLev > 0 ? 'warn' : 'ok')}>{c.overLev}</span>
            </div>
          </div>
          <div className="smw-cmp-kpi" data-testid="simple-compare-moved">
            <span className="smw-kpi-l">{tr('ws.simple.moved')}</span>
            <div className="smw-cmp-kpi-val">
              <span>{c.moved}</span>
              <span className="smw-pill acc">{`${all.length} total`}</span>
            </div>
          </div>
        </div>
        <div className="smw-cmp-actions">
          <DeliveryComp test="simple-level-present" disabled={stale} make={() => fromEntries(app, [{ name: tr('ws.simple.now'), project: app.project, res: level.now }, { name: tr('ws.simple.levelled'), project: app.project, res: level.res }])} />
          <button
            type="button"
            className="smw-btn"
            data-testid="simple-reject"
            onClick={() => { app.simpleLevelReject(); onDone?.('discarded'); }}
          >
            {tr('ws.simple.reject')}
          </button>
          <button
            type="button"
            className="smw-btn pri"
            data-testid="simple-apply"
            disabled={stale}
            onClick={() => { if (app.simpleLevelApply()) onDone?.('applied'); }}
          >
            {tr('ws.simple.apply')}
          </button>
        </div>
      </div>

      {stale ? <p className="smw-cmp-warn" role="alert" data-testid="simple-compare-stale">{tr('ws.simple.stale')}</p> : null}

      <div className="smw-card" data-testid="f208-value-studio" data-screen="S02" data-feature="SDV15">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
          <b>{tr('ws.simple.vbp_title')}</b>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="smw-btn" aria-expanded={wfOpen} data-testid="f208-waterfall-toggle" onClick={() => setWfOpen(o => !o)}>
              {tr(wfOpen ? 'ws.simple.wf_hide' : 'ws.simple.wf_show')}
            </button>
            <button type="button" className="smw-btn" aria-expanded={whyOpen} data-testid="f208-why-toggle" onClick={() => setWhyOpen(o => !o)}>
              {tr(whyOpen ? 'ws.simple.why_hide' : 'ws.simple.why_show')}
            </button>
          </div>
        </div>
        <table className="smw-tbl" data-testid="f208-value-table">
          <thead>
            <tr>
              <th>{tr('ws.simple.col_plan')}</th>
              <th>{tr('ws.simple.finish')}</th>
              <th>{tr('ws.simple.col_ev')}</th>
              <th>{tr('ws.simple.col_dv')}</th>
              <th>{tr('ws.simple.col_ptarget')}</th>
              <th>{tr('ws.simple.col_buffer')}</th>
            </tr>
          </thead>
          <tbody>
            <tr data-testid="f208-vbp-now">
              <td>{tr('ws.simple.now')}</td>
              <td>{`${c.before} ${c.unit}`}</td>
              <td>{fmtMoney(nowDist.expectedV)}</td>
              <td>{'—'}</td>
              <td>{`${nowDist.pTarget}%`}</td>
              <td>{`${nowDist.bufferConsumedPct}%`}</td>
            </tr>
            <tr data-testid="f208-vbp-lev">
              <td>{tr('ws.simple.levelled')}</td>
              <td>{`${c.after} ${c.unit}`}</td>
              <td>{fmtMoney(levDist.expectedV)}</td>
              <td>{fmtSignedMoney(levDist.expectedV - nowDist.expectedV)}</td>
              <td>{`${levDist.pTarget}%`}</td>
              <td>{`${levDist.bufferConsumedPct}%`}</td>
            </tr>
          </tbody>
        </table>
        {wfOpen ? (
          <div data-testid="f208-value-waterfall" style={{ marginTop: 10 }}>
            <p className="smw-cmp-muted">{tr('ws.simple.wf_head', { dv: fmtSignedMoney(wf.deltaV) })}</p>
            {wf.bars.map((bar: Record<string, any>) => (
              <div key={bar.key} data-testid={'f208-wf-bar-' + bar.key} style={{ display: 'grid', gridTemplateColumns: '180px 1fr 96px', gap: 8, alignItems: 'center', padding: '2px 0' }}>
                <span>{tr('ws.simple.wf_' + bar.key)}</span>
                <span style={{ height: 10, borderRadius: 3, background: 'var(--line)', overflow: 'hidden' }}>
                  <i style={{ display: 'block', height: '100%', width: `${(100 * Math.abs(bar.delta) / wfMax).toFixed(1)}%`, background: bar.delta > 0 ? 'var(--good-ink)' : bar.delta < 0 ? 'var(--bad-ink)' : 'var(--muted)' }} />
                </span>
                <span style={{ textAlign: 'right' }}>{fmtSignedMoney(bar.delta)}</span>
              </div>
            ))}
            <p className="smw-cmp-muted">{tr('ws.simple.wf_reconciled', { base: fmtMoney(wf.baseV), sum: fmtSignedMoney(wf.sumBars), alt: fmtMoney(wf.altV) })}</p>
          </div>
        ) : null}
        {whyOpen ? (
          <div data-testid="f208-why-dv" data-feature="SDV17" style={{ marginTop: 10 }}>
            <b>{tr('ws.simple.why_title')}</b>
            {drivers.length ? (
              <table className="smw-tbl" data-testid="f208-why-table">
                <thead>
                  <tr>
                    <th>{tr('ws.simple.why_col_act')}</th>
                    <th>{tr('ws.simple.why_col_ddrag')}</th>
                    <th>{tr('ws.simple.why_col_dci')}</th>
                    <th>{tr('ws.simple.why_col_dpdrag')}</th>
                    <th>{tr('ws.simple.why_col_dv')}</th>
                  </tr>
                </thead>
                <tbody>
                  {drivers.map(dr => (
                    <tr key={dr.id} data-testid={'f208-why-row-' + dr.id}>
                      <td>{`${dr.id} ${dr.name}`}</td>
                      <td>{fmtSignedNum(dr.deltaDragWd)}</td>
                      <td>{fmtSignedNum(dr.deltaCi)}</td>
                      <td>{fmtSignedNum(dr.deltaPDragWd)}</td>
                      <td>{fmtSignedMoney(dr.deltaV)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="smw-cmp-muted">{tr('ws.simple.why_empty')}</p>}
          </div>
        ) : null}
      </div>

      <div className="smw-card" style={{ padding: 0, overflow: 'auto' }}>
        <table className="smw-tbl" data-testid="smw-compare-table">
          <thead>
            <tr>
              <th style={{ width: 72 }}>{L.cmpColId}</th>
              <th>{L.cmpColName}</th>
              <th style={{ width: 172 }} data-testid="simple-plan-now">{L.cmpColNow}</th>
              <th style={{ width: 172 }} data-testid="simple-plan-lev">{L.cmpColLev}</th>
              <th style={{ width: 84 }}>{L.cmpColShift}</th>
              <th style={{ width: 140 }}>{L.cmpColBars}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.moved ? 'focus' : ''} data-testid="simple-plan-lev-row">
                <td>{r.id}</td>
                <td title={r.name}>{r.name}</td>
                <td>{`${fmtDay(startISO, r.s0)} → ${fmtDay(startISO, r.f0)}`}</td>
                <td>{`${fmtDay(startISO, r.s1)} → ${fmtDay(startISO, r.f1)}`}</td>
                <td>
                  <span className={'smw-pill ' + (r.moved > 0 ? 'warn' : r.moved < 0 ? 'ok' : 'acc')}>
                    {r.moved > 0 ? `+${r.moved}d` : `${r.moved}d`}
                  </span>
                </td>
                <td>
                  <div className="smw-cmp-bar-wrap">
                    <div className="smw-cmp-bar-now" style={{ left: `${(100 * r.s0) / span}%`, width: `${Math.max(2, (100 * (r.f0 - r.s0 + 1)) / span)}%` }} />
                    <div className={'smw-cmp-bar-lev' + (r.moved ? ' moved' : '')} style={{ left: `${(100 * r.s1) / span}%`, width: `${Math.max(2, (100 * (r.f1 - r.s1 + 1)) / span)}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {all.length > rows.length ? <p className="smw-cmp-muted">{tr('ws.simple.more_rows', { n: all.length - rows.length })}</p> : null}
    </div>
  );
}
