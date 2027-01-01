// F158 Transit calculator (XLG-234, board 20): the single-leg view of the F117 straight-line numbers. From / To with swap, the distance from
// the field distance table (or typed over it), vessel speed, weather allowance, departure; sailing time, with weather, ETA, days on the Gantt
// and the day-rate spread (analysis/xlg/tracks.ts transitLeg / distanceTable); input errors block Apply. Apply adds the transit bar to the vessel
// row through api.commit (logic/xlgVessel.js transitBar). The synthetic sample field without a linked workbook (no Apply there).
import React, { useMemo, useState } from 'react';
import { transitLeg, distanceTable } from '../../analysis/xlg/tracks.ts';
import { vesselSource, rates, transitBar } from '../logic/xlgVessel.ts';
import { useAppRev, Sec, Btn } from './c04kit.tsx';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/xlgvessel.json' with { type: 'json' };
addStrings(strings);

interface CoordPoint {
  code: string;
}

interface TransitForm {
  a: number;
  b: number;
  vessel: string;
  speed: number;
  allow: number;
  day: number;
  hour: number;
  nmi: number | null;
}

interface VesselSrc {
  sample?: boolean;
  coords: CoordPoint[];
  project: { resources?: { id: string; name?: string }[] };
  plan: unknown;
}

interface LegResult {
  nmi: number;
  hours: number | null;
  wxHours: number | null;
  totalH: number | null;
  days: number | null;
  errors: string[];
}

export interface F158WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    project: () => unknown;
    cpm: () => unknown;
    prefs: (id: string) => { get: <T>(k: string, def: T) => T };
    commit: (project: unknown, label?: string) => void;
    open: (id: string, props?: Record<string, unknown>) => void;
    app: { fmtDate?: (d: number) => string };
  };
}

const hm = (h: number) => { const m = Math.round(h * 60); return Math.floor(m / 60) + ' h ' + String(m % 60).padStart(2, '0') + ' min'; };
const num = (v: string) => (v === '' ? NaN : +v);

export default function F158Window({ api }: F158WindowProps) {
  useAppRev(api);
  const t = api.t;
  const app = api.app;
  const project = api.project();
  const cpm = api.cpm();
  const src = useMemo<VesselSrc>(() => vesselSource(project, cpm) as VesselSrc, [project, cpm]);
  const ps = src.coords;
  const vs = src.project.resources || [];
  const defSpeed = api.prefs('F117').get('speed', 8);
  const [f, setF] = useState<TransitForm>(() => ({ a: 0, b: Math.min(1, ps.length - 1), vessel: vs.length ? vs[0].id : '', speed: defSpeed, allow: 15, day: 0, hour: 8, nmi: null }));
  const set = <K extends keyof TransitForm>(k: K, v: TransitForm[K]) => setF((o) => ({ ...o, [k]: v }));
  const table = useMemo<number[][]>(() => distanceTable(ps) as number[][], [ps]);
  const [done, setDone] = useState<{ id?: string; error?: string } | null>(null);
  if (ps.length < 2) return <div className="c4" data-testid="f158"><div className="c4-body"><div className="c4-note" role="status">{t('ws.xlgvessel.transit_few')}</div></div></div>;
  const A = ps[f.a] || ps[0];
  const B = ps[f.b] || ps[1];
  const tableNmi = table[f.a][f.b];
  // a typed distance scales the leg: transitLeg works on coordinates, so the hours are taken from the table leg and scaled
  const leg = transitLeg({ a: A, b: B, speedKn: f.speed, allowPct: f.allow, departH: f.day * 24 + f.hour }) as LegResult;
  const k = f.nmi != null && tableNmi ? f.nmi / tableNmi : 1;
  const sc = (x: number | null) => (x == null ? null : x * k);
  const nmi = f.nmi != null ? f.nmi : leg.nmi;
  const hours = sc(leg.hours);
  const wx = sc(leg.wxHours);
  const total = sc(leg.totalH);
  const days = sc(leg.days);
  const errors = leg.errors.concat(f.nmi != null && !(f.nmi > 0) ? ['zero'] : []).filter((e, i, l) => l.indexOf(e) === i);
  const arrive = total == null ? null : f.day * 24 + f.hour + total;
  const rate = (rates(src.project) as Record<string, number>)[f.vessel] || 0;
  const at = (h: number) => (src.sample || !app.fmtDate ? t('ws.xlgvessel.day_n', { n: Math.floor(h / 24) }) : app.fmtDate(Math.floor(h / 24))) + ' ' + String(Math.floor(h % 24)).padStart(2, '0') + ':' + String(Math.round((h % 1) * 60) % 60).padStart(2, '0');
  const win = api.prefs('F155').get<{ from: number; to: number } | null>('window', null);
  const monsoon = win && arrive != null && f.day < win.to && Math.ceil(arrive / 24) > win.from;
  const apply = () => {
    const r = transitBar(src.project, src.plan, { vessel: f.vessel, from: A.code, to: B.code, departDay: f.day, days }) as { error?: string; project?: unknown; id?: string };
    if (r.error) { setDone({ error: t('ws.xlgvessel.err_nopred') }); return; }
    api.commit(r.project, t('ws.xlgvessel.transit_label', { a: A.code, b: B.code }));
    setDone({ id: r.id });
  };
  const sel = (k2: 'a' | 'b', v: number) => <select value={v} onChange={(e) => { set(k2, +e.target.value); set('nmi', null); }} data-testid={'f158-' + k2}>{ps.map((p, i) => <option key={p.code} value={i}>{p.code}</option>)}</select>;
  return (
    <div className="c4" data-testid="f158" data-help="F158">
      <div className="c4-head"><span className="c4-title">{t('ws.xlgvessel.transit_title')}</span></div>
      <div className="c4-body">
        {src.sample ? <div className="c4-note" role="status" data-testid="f158-sample">{t('ws.xlgvessel.sample')}</div> : null}
        <Sec title={t('ws.xlgvessel.leg')} testid="f158-leg">
          <div className="c4-row" style={{ flexWrap: 'wrap' }}>
            <label className="c4-field">{t('ws.xlgvessel.from')} {sel('a', f.a)}</label>
            <Btn aria-label={t('ws.xlgvessel.swap')} title={t('ws.xlgvessel.swap')} onClick={() => setF((o) => ({ ...o, a: o.b, b: o.a }))} data-testid="f158-swap">{'<>'}</Btn>
            <label className="c4-field">{t('ws.xlgvessel.to')} {sel('b', f.b)}</label>
            <label className="c4-field">{t('ws.xlgvessel.distance')}<input type="number" min="0" step="0.1" value={Math.round(nmi * 10) / 10} onChange={(e) => set('nmi', num(e.target.value))} data-testid="f158-nmi" style={{ width: 80 }} /></label>
            {f.nmi != null ? <Btn kind="link" onClick={() => set('nmi', null)} data-testid="f158-usetable">{t('ws.xlgvessel.use_table')}</Btn> : <span className="c4-note">{t('ws.xlgvessel.from_table')}</span>}
          </div>
          <div className="c4-row" style={{ flexWrap: 'wrap' }}>
            <label className="c4-field">{t('ws.xlgvessel.vessel')}<select value={f.vessel} onChange={(e) => set('vessel', e.target.value)} data-testid="f158-vessel">{vs.map((v) => <option key={v.id} value={v.id}>{v.name || v.id}</option>)}</select></label>
            <label className="c4-field">{t('ws.xlgvessel.speed')}<input type="number" min="0.1" step="0.5" value={Number.isFinite(f.speed) ? f.speed : ''} onChange={(e) => set('speed', num(e.target.value))} data-testid="f158-speed" style={{ width: 64 }} /></label>
            {f.speed !== defSpeed ? <Btn kind="link" onClick={() => set('speed', defSpeed)} data-testid="f158-reset">{t('ws.xlgvessel.reset')}</Btn> : null}
            <label className="c4-field">{t('ws.xlgvessel.allow')}<input type="number" min="0" max="100" step="5" value={Number.isFinite(f.allow) ? f.allow : ''} onChange={(e) => set('allow', num(e.target.value))} data-testid="f158-allow" style={{ width: 64 }} /></label>
            <label className="c4-field">{t('ws.xlgvessel.depart_day')}<input type="number" step="1" value={f.day} onChange={(e) => set('day', Math.trunc(num(e.target.value)) || 0)} data-testid="f158-day" style={{ width: 64 }} /></label>
            <label className="c4-field">{t('ws.xlgvessel.depart_hour')}<input type="number" min="0" max="23" step="1" value={f.hour} onChange={(e) => set('hour', Math.max(0, Math.min(23, Math.trunc(num(e.target.value)) || 0)))} data-testid="f158-hour" style={{ width: 56 }} /></label>
          </div>
        </Sec>
        {errors.length ? <ul className="c4-note c4-bad" role="alert" data-testid="f158-errors">{errors.map((e) => <li key={e}>{t('ws.xlgvessel.err_' + e)}</li>)}</ul> : null}
        <Sec title={t('ws.xlgvessel.result')} testid="f158-result">
          <table className="c4-tbl"><tbody>
            <tr><td>{t('ws.xlgvessel.sailing')}</td><td data-testid="f158-hours">{hours == null ? '-' : hours.toFixed(2) + ' h · ' + hm(hours)}</td></tr>
            <tr><td>{t('ws.xlgvessel.with_wx')}</td><td data-testid="f158-total">{total == null || wx == null ? '-' : total.toFixed(2) + ' h · +' + wx.toFixed(2) + ' h'}</td></tr>
            <tr><td>{t('ws.xlgvessel.eta', { p: B.code })}</td><td data-testid="f158-eta">{arrive == null ? '-' : at(arrive)}</td></tr>
            <tr><td>{t('ws.xlgvessel.on_gantt')}</td><td data-testid="f158-days">{days == null ? '-' : days.toFixed(2) + ' d · ' + (days * rate).toLocaleString('en-GB', { maximumFractionDigits: 1 })}</td></tr>
            <tr><td>{t('ws.xlgvessel.fuel')}</td><td className="c4-note">{t('ws.xlgvessel.fuel_need')}</td></tr>
          </tbody></table>
          <div className="c4-note" role="status" data-testid="f158-monsoon">{monsoon && win ? t('ws.xlgvessel.monsoon_in', { from: win.from, to: win.to }) : t('ws.xlgvessel.monsoon_out')}</div>
          {total != null ? <div role="img" aria-label={t('ws.xlgvessel.strip_aria', { a: A.code, b: B.code })} style={{ display: 'flex', height: 10, marginTop: 6 }}><i style={{ flex: hours ?? 0, background: '#2F6FB0' }} /><i style={{ flex: wx || 0, background: 'repeating-linear-gradient(45deg,#7A8CA0 0 3px,#fff 3px 6px)' }} /></div> : null}
        </Sec>
        <Sec title={t('ws.xlgvessel.dist_table')} testid="f158-table">
          <div style={{ overflowX: 'auto' }}>
            <table className="c4-tbl"><thead><tr><th scope="col" aria-label={t('ws.xlgvessel.platform')} />{ps.map((p) => <th key={p.code}>{p.code}</th>)}</tr></thead>
              <tbody>{ps.map((p, i) => <tr key={p.code}><th>{p.code}</th>{ps.map((q, j) => <td key={q.code}>{i === j ? '·' : <button type="button" className="c4-btn link" aria-label={t('ws.xlgvessel.use_leg', { a: p.code, b: q.code })} onClick={() => setF((o) => ({ ...o, a: i, b: j, nmi: null }))} data-testid={'f158-cell-' + i + '-' + j}>{table[i][j].toFixed(1)}</button>}</td>)}</tr>)}</tbody></table>
          </div>
          <div className="c4-note">{t('ws.xlgvessel.straight')}</div>
        </Sec>
        {done ? <div className={'c4-note' + (done.error ? ' c4-bad' : '')} role={done.error ? 'alert' : 'status'} data-testid="f158-done">{done.error || t('ws.xlgvessel.applied', { id: done.id })}</div> : null}
        <div className="c4-row" style={{ flexWrap: 'wrap' }}>
          <Btn onClick={() => api.open('F117', { cmd: 'map' })} data-testid="f158-map">{t('ws.xlgvessel.open_map')}</Btn>
          <span className="c4-grow" />
          <Btn kind="primary" disabled={src.sample || errors.length > 0 || !f.vessel} onClick={apply} data-testid="f158-apply">{t('ws.xlgvessel.apply_transit')}</Btn>
        </div>
      </div>
    </div>
  );
}
