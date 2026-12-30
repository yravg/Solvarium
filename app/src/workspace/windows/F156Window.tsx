// F156 Vessel utilisation (XLG-234, board 18): days on hire per state (working / transit / standby between bars / idle off hire) per vessel,
// week by week, and the cost at the resource day rate. Numbers: analysis/xlg/vesselUse.js vesselUtilisation over the F117 tracks
// (workspace/logic/xlgVessel.js tracksOf); the synthetic sample campaign when no vessel workbook with coordinates is linked.
import React, { useMemo, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { vesselUtilisation } from '../../analysis/xlg/vesselUse.ts';
import { vesselSource, tracksOf, rates } from '../logic/xlgVessel.ts';
import { useAppRev, Sec as RawSec, Kpi as RawKpi, Btn as RawBtn } from './c04kit.tsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgvessel.json' with { type: 'json' };
addStrings(strings);

const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Kpi = RawKpi as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;

type VesselStateKey = 'work' | 'transit' | 'standby' | 'idle';
const STATE_COLOR: Record<VesselStateKey, string> = { work: '#2F6FB0', transit: '#7A8CA0', standby: '#D9A441', idle: '#E4E7EB' };
const STATES: VesselStateKey[] = ['work', 'transit', 'standby', 'idle'];

interface VesselPeriodCounts {
  work: number;
  transit: number;
  standby: number;
  idle: number;
}

interface VesselRow {
  id: string;
  total: VesselPeriodCounts & { cost: number; onHire: number; workPct: number };
  periods: VesselPeriodCounts[];
}

interface VesselUseResult {
  error?: string;
  vessels: VesselRow[];
  periods: Array<{ from: number; to: number }>;
}

export interface F156WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    app: { fmtDate?: (d: number) => string };
    project: () => unknown;
    cpm: () => unknown;
    open: (id: string, props?: Record<string, unknown>) => void;
  };
}

export default function F156Window({ api }: F156WindowProps) {
  useAppRev(api);
  const t = api.t;
  const app = api.app;
  const project = api.project();
  const cpm = api.cpm();
  const [period, setPeriod] = useState<number>(7);
  const src = useMemo(() => vesselSource(project, cpm) as { sample?: boolean; project: { resources?: Array<{ id: string; name?: string }> } }, [project, cpm]);
  const res = useMemo<VesselUseResult>(() => {
    try { return vesselUtilisation({ tracks: tracksOf(src), period, rates: rates(src.project) }) as VesselUseResult; }
    catch (e) { return { error: e instanceof Error ? e.message : String(e), vessels: [], periods: [] }; }
  }, [src, period]);
  const dt = (d: number) => (src.sample || !app.fmtDate ? t('ws.xlgvessel.day_n', { n: d }) : app.fmtDate(d));
  const name = new Map((src.project.resources || []).map((r) => [r.id, r.name || r.id]));
  const rate = rates(src.project) as Record<string, number>;
  const cost = (v: VesselRow, s: VesselStateKey) => v.total[s] * (rate[v.id] || 0);
  if (res.error) return <div className="c4" data-testid="f156"><div className="c4-body"><div className="c4-note c4-bad" role="alert">{res.error}</div></div></div>;
  const vs = res.vessels;
  const total = vs.reduce((n, v) => n + v.total.cost, 0);
  const stby = vs.reduce((n, v) => n + cost(v, 'standby'), 0);
  const worst = vs.slice().sort((a, b) => b.total.standby - a.total.standby)[0];
  const top = (p: VesselPeriodCounts): VesselStateKey => STATES.reduce((m, s) => (p[s] > p[m] ? s : m), 'work' as VesselStateKey);
  return (
    <div className="c4" data-testid="f156" data-help="F156">
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgvessel.util_title')}</span>
        <span className="c4-grow" />
        <label className="c4-field">{t('ws.xlgvessel.period')}<select value={period} onChange={(e: ChangeEvent<HTMLSelectElement>) => setPeriod(+e.target.value)} data-testid="f156-period">
          <option value={1}>{t('ws.xlgvessel.p_day')}</option><option value={7}>{t('ws.xlgvessel.p_week')}</option><option value={14}>{t('ws.xlgvessel.p_fortnight')}</option></select></label>
      </div>
      <div className="c4-body">
        {src.sample ? <div className="c4-note" role="status" data-testid="f156-sample">{t('ws.xlgvessel.sample')}</div> : null}
        <div className="c4-kpis">
          <Kpi label={t('ws.xlgvessel.k_cost')} value={total.toLocaleString('en-GB')} sub={t('ws.xlgvessel.k_cost_sub')} testid="f156-cost" />
          <Kpi label={t('ws.xlgvessel.k_standby')} value={stby.toLocaleString('en-GB')} sub={t('ws.xlgvessel.k_share', { pct: total ? Math.round((100 * stby) / total) : 0 })} testid="f156-standby" />
          {worst ? <Kpi label={t('ws.xlgvessel.k_worst')} value={t('ws.xlgvessel.n_days', { n: worst.total.standby })} sub={name.get(worst.id)} testid="f156-worst" /> : null}
        </div>
        <Sec title={t('ws.xlgvessel.by_state')} testid="f156-bars">
          {vs.map((v) => (
            <div key={v.id} className="c4-row" style={{ flexWrap: 'wrap' }}>
              <b style={{ minWidth: 90 }}>{name.get(v.id)}</b>
              <div role="img" aria-label={t('ws.xlgvessel.bar_aria', { v: name.get(v.id), w: v.total.work, tr: v.total.transit, s: v.total.standby, i: v.total.idle })} style={{ display: 'flex', flex: '1 1 200px', height: 12, borderRadius: 3, overflow: 'hidden' }}>
                {STATES.map((s) => (v.total[s] ? <i key={s} style={{ flex: v.total[s], background: STATE_COLOR[s] }} title={t('ws.xlgvessel.st_' + s) + ': ' + v.total[s]} /> : null))}
              </div>
              <span className="c4-note">{t('ws.xlgvessel.work_pct', { pct: v.total.workPct, n: v.total.onHire })}</span>
            </div>))}
          <div className="c4-note">{STATES.map((s) => <span key={s} style={{ marginRight: 10 }}><i aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, background: STATE_COLOR[s], marginRight: 4 }} />{t('ws.xlgvessel.st_' + s)}</span>)}</div>
        </Sec>
        <Sec title={t('ws.xlgvessel.heat')} testid="f156-heat">
          <div style={{ overflowX: 'auto' }}>
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgvessel.vessel')}</th>{res.periods.map((p) => <th key={p.from} title={dt(p.from) + ' - ' + dt(p.to)}>{dt(p.from)}</th>)}</tr></thead>
              <tbody>{vs.map((v) => <tr key={v.id}><td>{name.get(v.id)}</td>{v.periods.map((p, i) => { const s = top(p); return <td key={i} title={t('ws.xlgvessel.st_' + s)} style={{ background: STATE_COLOR[s], minWidth: 18 }}><span className="sr-only">{t('ws.xlgvessel.st_' + s)}</span></td>; })}</tr>)}</tbody></table>
          </div>
          <div className="c4-note">{t('ws.xlgvessel.heat_rule')}</div>
        </Sec>
        <Sec title={t('ws.xlgvessel.table')} testid="f156-table">
          <div style={{ overflowX: 'auto' }}>
            <table className="c4-tbl"><thead><tr><th>{t('ws.xlgvessel.vessel')}</th><th>{t('ws.xlgvessel.rate')}</th><th>{t('ws.xlgvessel.on_hire')}</th>{STATES.slice(0, 3).map((s) => <th key={s}>{t('ws.xlgvessel.st_' + s)}</th>)}<th>{t('ws.xlgvessel.total_cost')}</th></tr></thead>
              <tbody>{vs.map((v) => <tr key={v.id} data-testid="f156-row"><td>{name.get(v.id)}</td><td>{rate[v.id] || 0}</td><td>{v.total.onHire}</td>{STATES.slice(0, 3).map((s) => <td key={s}>{v.total[s]} <span className="c4-note">{cost(v, s).toLocaleString('en-GB')}</span></td>)}<td><b>{v.total.cost.toLocaleString('en-GB')}</b></td></tr>)}</tbody></table>
          </div>
          <div className="c4-note">{t('ws.xlgvessel.util_rule')}</div>
        </Sec>
        {!src.sample ? <div className="c4-row"><Btn onClick={() => api.open('F117', { cmd: 'map' })} data-testid="f156-map">{t('ws.xlgvessel.open_map')}</Btn></div> : null}
      </div>
    </div>
  );
}
