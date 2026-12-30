// F117 Vessel movement (XLG-9): the imported vessel Gantt on a field map (inline SVG, platforms from the workbook's FIELD COORDINATES sheet,
// projected lat / lon, no tiles) with a day slider and the vessel markers, and a time-location chart (platforms in visit order across, spaced by
// straight-line nmi; days down) with the SIMOPS circles (dashed and lighter when one vessel works and the others stand by). The coordinates
// ride on the project (project.fieldCoords), so a saved version keeps the map. Numbers: analysis/xlg/tracks.ts through engineApi.xlgTracks (Rust when loaded).
// XLG-232 add-in host: props.cmd 'map' (board 16) shows the map only, 'linear' (board 17) the time-location chart with its SIMOPS windows; none shows both.
import React, { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { vesselTracks } from '../../analysis/xlg/tracks.ts';
import { simopsWindows } from '../../analysis/xlg/vesselUse.ts';
import { engineApi } from '../../engine/engineApi.js';
import { tracksInput, projector, chainX } from '../logic/xlgMap.ts';
import { useAppRev, Sec, Kpi } from './c04kit.tsx';
import { addStrings } from '../../i18n/index.js';
import xlgvessel from '../../i18n/ws/xlgvessel.json' with { type: 'json' };
addStrings(xlgvessel);

const MW = 520, MH = 380, CW = 520, ROW = 6, NONE: unknown[] = [];

interface TrackDay {
  day: number;
  lat: number | null;
  lon: number | null;
  state: string;
  at?: string;
  from?: string;
  to?: string;
}

interface VesselTrack {
  id: string;
  days: TrackDay[];
  transits: { from: string; to: string; slackH: number }[];
}

interface SimopsEvent {
  day: number;
  platform: string;
  kind: string;
  vessels: string[];
  standby: string[];
}

interface SimopsWindowRow {
  id: string | number;
  platform: string;
  from: number;
  to: number;
  vessels: string[];
  standby: string[];
}

interface TrackPlatform {
  code: string;
  lat: number;
  lon: number;
}

interface TrackResult {
  error?: string;
  vessels: VesselTrack[];
  platforms: TrackPlatform[];
  simops: SimopsEvent[];
  unlocated: number;
  chain: { code: string; nmi: number }[];
}

export interface F117WindowProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    prefs: (id: string) => { get: <T>(k: string, fb: T) => T; set: (k: string, v: unknown) => void };
    project: () => { fieldCoords?: unknown[]; resources?: { id: string; color?: string; name?: string }[]; [k: string]: unknown } | null;
    cpm: () => unknown;
    app: { day0ISO?: () => string | null };
  };
  props?: { cmd?: string };
}

export default function F117Window({ api, props }: F117WindowProps) {
  useAppRev(api);
  const t = api.t, pf = api.prefs('F117');
  const [opt, setOpt] = useState(() => ({ speedKn: pf.get('speed', 8), zone: pf.get('zone', 47), south: pf.get('south', false) }));
  const [day, setDay] = useState(0);
  const view = props && props.cmd, showMap = view !== 'linear', showChart = view !== 'map';
  const set = (k: 'speedKn' | 'zone' | 'south', v: number | boolean, pk: string) => { pf.set(pk, v); setOpt(o => ({ ...o, [k]: v })); };
  const project = api.project(), cpm = api.cpm(), coords = (project && project.fieldCoords) || NONE;
  const res = useMemo<TrackResult | { error: string } | null>(() => {
    if (!project || !coords.length || !cpm) return null;
    try { return engineApi.xlgTracks(tracksInput(project, cpm, coords, opt), vesselTracks) as TrackResult; } catch (e) { return { error: (e instanceof Error && e.message) || String(e) }; }
  }, [project, cpm, coords, opt]);
  const wrap = (body: ReactNode) => <div className="c4" data-testid="f117"><div className="c4-body">{body}</div></div>;
  if (!project) return wrap(<div className="c4-note">{t('ws.xlgmap.no_project')}</div>);
  if (!coords.length) return wrap(<div className="c4-note" data-testid="f117-empty">{t('ws.xlgmap.empty')}</div>);
  if (!cpm) return wrap(<div className="c4-note">{t('ws.xlgmap.no_dates')}</div>);

  const ok = !!(res && !res.error), okRes = ok ? (res as TrackResult) : null;
  const vs = okRes ? okRes.vessels : [], nDays = vs.length ? Math.max(0, ...vs.map(v => v.days.length)) : 0;
  const d = Math.min(day, Math.max(0, nDays - 1)), d0 = vs.length && vs[0].days.length ? vs[0].days[0].day : 0;
  const color = new Map((project.resources || []).map(r => [r.id, r.color || '#2F6FB0']));
  const name = new Map((project.resources || []).map(r => [r.id, r.name || r.id]));
  const date = (k: number) => { const iso = api.app.day0ISO ? api.app.day0ISO() : null; return iso ? new Date(Date.parse(iso + 'T00:00:00Z') + (d0 + k) * 86400000).toISOString().slice(0, 10) : 'd' + (d0 + k); };
  const at = okRes && okRes.platforms.length ? (projector(okRes.platforms, MW, MH) as (lat: number, lon: number) => [number, number]) : null;
  const byCode = okRes ? new Map(okRes.platforms.map(p => [p.code, p])) : new Map<string, TrackPlatform>();
  const simopsToday = okRes ? okRes.simops.filter(s => s.day === d0 + d) : [];
  const short = okRes ? vs.reduce((n, v) => n + v.transits.filter(x => x.slackH < 0).length, 0) : 0;
  const ring = (s: { kind: string }) => (s.kind === 'work' ? { stroke: '#B4532A' } : { stroke: '#B4532A', strokeOpacity: 0.45, strokeDasharray: '2 2' });
  const who = (s: { vessels: string[]; standby: string[] }) => s.vessels.map(id => name.get(id)).join(', ') + (s.standby.length ? '; ' + t('ws.xlgmap.standby_by', { v: s.standby.map(id => name.get(id)).join(', ') }) : '');
  const stateText = (x: TrackDay | undefined) => (!x || x.lat == null ? t('ws.xlgmap.st_none') : x.state === 'transit' ? t('ws.xlgmap.st_transit', { a: x.from, b: x.to }) : t('ws.xlgmap.st_' + x.state, { p: x.at }));
  const num = (v: string) => (v === '' ? NaN : +v);
  return (
    <div className="c4" data-testid="f117">
      <div className="c4-head">
        <span className="c4-title">{t('ws.xlgmap.title')}</span>
        <span className="c4-grow" />
        <label className="c4-field">{t('ws.xlgmap.speed')}<input type="number" min="0.1" step="0.5" value={Number.isFinite(opt.speedKn) ? opt.speedKn : ''} onChange={e => set('speedKn', num(e.target.value), 'speed')} data-testid="f117-speed" style={{ width: 70 }} /></label>
        <label className="c4-field">{t('ws.xlgmap.zone')}<input type="number" min="1" max="60" step="1" value={Number.isFinite(opt.zone) ? opt.zone : ''} onChange={e => set('zone', num(e.target.value), 'zone')} data-testid="f117-zone" style={{ width: 56 }} /></label>
        <label className="c4-field">{t('ws.xlgmap.hemi')}<select value={opt.south ? 's' : 'n'} onChange={e => set('south', e.target.value === 's', 'south')} data-testid="f117-hemi">
          <option value="n">{t('ws.xlgmap.north')}</option><option value="s">{t('ws.xlgmap.south')}</option></select></label>
      </div>
      <div className="c4-body">
        {res && res.error ? <div className="c4-note c4-bad" role="alert" data-testid="f117-error">{res.error}</div> : null}
        {okRes ? (<>
          <div className="c4-kpis">
            <Kpi label={t('ws.xlgmap.platforms')} value={okRes.platforms.length} testid="f117-platforms" />
            <Kpi label={t('ws.xlgmap.simops')} value={new Set(okRes.simops.filter(s => s.kind === 'work').map(s => s.day)).size} sub={t('ws.xlgmap.simops_sub')} testid="f117-simops" />
            <Kpi label={t('ws.xlgmap.standby')} value={new Set(okRes.simops.filter(s => s.kind === 'standby').map(s => s.day)).size} sub={t('ws.xlgmap.standby_sub')} testid="f117-standby" />
            <Kpi label={t('ws.xlgmap.short')} value={short} sub={t('ws.xlgmap.short_sub')} testid="f117-short" />
            <Kpi label={t('ws.xlgmap.unlocated')} value={okRes.unlocated} testid="f117-unlocated" />
          </div>
          <div className="c4-row" style={{ gap: 8, alignItems: 'center' }}>
            <button type="button" className="c4-btn" aria-label={t('ws.xlgmap.prev')} title={t('ws.xlgmap.prev')} disabled={d <= 0} onClick={() => setDay(Math.max(0, d - 1))} data-testid="f117-prev">{'<'}</button>
            <label className="c4-field" style={{ flex: 1 }}>{t('ws.xlgmap.day')} <b className="c4-mono" data-testid="f117-date">{date(d)}</b>
              <input type="range" min="0" max={Math.max(0, nDays - 1)} value={d} onChange={e => setDay(+e.target.value)} data-testid="f117-day" style={{ width: '100%' }} /></label>
            <button type="button" className="c4-btn" aria-label={t('ws.xlgmap.next')} title={t('ws.xlgmap.next')} disabled={d >= nDays - 1} onClick={() => setDay(Math.min(nDays - 1, d + 1))} data-testid="f117-next">{'>'}</button>
          </div>
          {showMap && at ? <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Sec title={t('ws.xlgmap.map')} testid="f117-map">
              <svg viewBox={`0 0 ${MW} ${MH}`} width={MW} height={MH} role="img" aria-label={t('ws.xlgmap.map_aria', { d: date(d), n: okRes.platforms.length })} style={{ background: '#EAF2F8', maxWidth: '100%' }}>
                {vs.flatMap(v => v.transits.map((x, i) => { const fa = byCode.get(x.from), fb = byCode.get(x.to); if (!fa || !fb) return null; const [ax, ay] = at(fa.lat, fa.lon), [bx, by] = at(fb.lat, fb.lon); return <line key={v.id + i} x1={ax} y1={ay} x2={bx} y2={by} stroke={color.get(v.id)} strokeOpacity="0.25" strokeDasharray="4 3" />; }))}
                {okRes.platforms.map(p => { const [x, y] = at(p.lat, p.lon), so = simopsToday.find(s => s.platform === p.code); return (
                  <g key={p.code}>{so ? <circle cx={x} cy={y} r="9" fill="none" {...ring(so)} strokeWidth="2" data-testid={so.kind === 'work' ? 'f117-map-simops' : 'f117-map-standby'}><title>{p.code + ': ' + who(so)}</title></circle> : null}
                    <rect x={x - 3} y={y - 3} width="6" height="6" fill="#4A5563" /><text x={x + 6} y={y - 5} fontSize="9" fill="#334">{p.code}</text></g>); })}
                {vs.map(v => { const x = v.days[d]; if (!x || x.lat == null || x.lon == null) return null; const [px, py] = at(x.lat, x.lon); return (
                  <circle key={v.id} cx={px} cy={py} r="5" fill={color.get(v.id)} stroke="#fff" strokeWidth="1.5" data-testid="f117-marker"><title>{name.get(v.id) + ': ' + stateText(x)}</title></circle>); })}
              </svg>
            </Sec>
            <Sec title={t('ws.xlgmap.legend')} testid="f117-legend">
              <table className="c4-tbl"><thead><tr><th>{t('ws.xlgmap.vessel')}</th><th>{t('ws.xlgmap.state')}</th></tr></thead>
                <tbody>{vs.map(v => <tr key={v.id}><td><i aria-hidden="true" style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: color.get(v.id), marginRight: 6 }} />{name.get(v.id)}</td><td>{stateText(v.days[d])}</td></tr>)}</tbody></table>
              <div className="c4-note"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="var(--bad)" strokeWidth="2" /></svg> {t('ws.xlgmap.simops')}: {t('ws.xlgmap.simops_sub')}</div>
              <div className="c4-note"><svg width="14" height="14" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" {...ring({ kind: 'standby' })} strokeWidth="2" /></svg> {t('ws.xlgmap.standby')}: {t('ws.xlgmap.standby_sub')}</div>
              <div className="c4-note" data-testid="f117-idle-rule">{t('ws.xlgmap.idle_rule')}</div>
            </Sec>
          </div> : null}
          {showChart ? <Sec title={t('ws.xlgmap.chart')} testid="f117-chart">
            <svg viewBox={`0 0 ${CW} ${nDays * ROW + 40}`} width={CW} height={nDays * ROW + 40} role="img" aria-label={t('ws.xlgmap.chart_aria')} style={{ maxWidth: '100%' }}>
              <g transform="translate(0,30)">
                {okRes.chain.map(c => { const x = chainX({ state: 'work', at: c.code, lat: 0 }, okRes.chain, byCode, CW) as number; return (
                  <g key={c.code}><line x1={x} y1={0} x2={x} y2={nDays * ROW} stroke="#CBD2DA" /><text x={x} y={-16} fontSize="8" textAnchor="middle">{c.code}</text><text x={x} y={-6} fontSize="7" textAnchor="middle" fill="#667">{t('ws.xlgmap.nmi', { n: Math.round(c.nmi) })}</text></g>); })}
                <rect x={0} y={d * ROW} width={CW} height={ROW} fill="#2F6FB0" fillOpacity="0.12" />
                {vs.map(v => { const pts = v.days.map((x, k) => { const cx = chainX(x, okRes.chain, byCode, CW) as number | null; return cx == null ? null : cx + ',' + (k * ROW + ROW / 2); }).filter(Boolean); return pts.length ? <polyline key={v.id} points={pts.join(' ')} fill="none" stroke={color.get(v.id)} strokeWidth="2" /> : null; })}
                {okRes.simops.map((s, i) => <circle key={i} cx={chainX({ state: 'work', at: s.platform, lat: 0 }, okRes.chain, byCode, CW) as number} cy={(s.day - d0) * ROW + ROW / 2} r="5" fill="none" {...ring(s)} strokeWidth="1.5" data-testid={s.kind === 'work' ? 'f117-chart-simops' : 'f117-chart-standby'}><title>{date(s.day - d0) + ' ' + s.platform + ': ' + who(s)}</title></circle>)}
              </g>
            </svg>
          </Sec> : null}
          {view === 'linear' ? <Sec title={t('ws.xlgvessel.simops_list')} testid="f117-windows">
            <table className="c4-tbl"><thead><tr><th>#</th><th>{t('ws.xlgvessel.platform')}</th><th>{t('ws.xlgvessel.dates')}</th><th>{t('ws.xlgvessel.vessels')}</th></tr></thead>
              <tbody>{(simopsWindows(okRes.simops) as SimopsWindowRow[]).map(w => <tr key={w.id}><td>{w.id}</td><td>{w.platform}</td><td>{date(w.from - d0)} - {date(w.to - d0)}</td><td>{who(w)}</td></tr>)}</tbody></table>
          </Sec> : null}
        </>) : null}
      </div>
    </div>
  );
}
