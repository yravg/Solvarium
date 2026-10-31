import React, { useEffect, useMemo, useState } from 'react';
import { reducedNow, stepFor } from '../workspace/logic/motion.js';
import { shiftDay, idxDate, k, baseOf, inputsFor, activeCrash } from '../analysis/timecost/model.js';
import { curveFor, defaultBasis, BASES, shiftRes } from '../analysis/timecost/playback.js';
import { priceProject } from '../analysis/timecost/costs.js';
import { usePlaySource } from './analysis/timecost/usePlaySource.js';
import { tr } from '../i18n/index.js';

// Time-lapse playback bar on the Gantt tab (F23, T-44-01). It drives the same ctx.an.timecost play state as the
// Time–Cost Playback panel; App's clock advances playT by playStep days every playMs and stops at playEnd,
// and the Gantt draws its dashed date line from that state.
// ponytail: playT is written on this Gantt's day grid (playDay0 = project start); if Time–Cost ever uses another day0 the two bars disagree by that shift.
export const GANTT_SPEEDS = [['day', 1], ['week', 7], ['month', 30]];

export function playState(ctx) {
  const P = ctx.project, cpm = ctx.cpm;
  if (!P || !cpm || !P.activities || !P.activities.length) return null;
  const tc = ctx.an.timecost || {}, t0 = P.dataDate | 0, t1 = cpm.makespan;
  const cur = tc.playT == null ? null : shiftDay(tc.playT, tc.playDay0, ctx.startDate) ?? tc.playT;
  const step = tc.playStep || 7;
  const t = cur == null ? t0 : Math.max(t0, Math.min(t1, cur));
  const put = patch => ctx.setAn('timecost', { playDay0: ctx.startDate, playEnd: t1, playMs: 1000, ...patch });
  return {
    t, t0, t1, step, playing: !!tc.playing, on: cur != null, keep: tc.keepPlaying !== false,
    date: idxDate(ctx.startDate, t, { time: false }),
    play: () => put(tc.playing ? { playing: false, playT: t } : { playing: true, playT: t >= t1 ? t0 : t, playStep: step }),
    back: () => put({ playing: false, playT: Math.max(t0, t - step) }),
    fwd: () => put({ playing: false, playT: Math.min(t1, t + step) }),
    reset: () => ctx.setAn('timecost', { playing: false, playT: null }),
    speed: s => put({ playStep: s }),
    // F39: a scrub slider moves the date line (manual scrub is never blocked by reduced motion) and the rate is any whole number of days per second
    scrub: x => put({ playT: Math.max(t0, Math.min(t1, Math.round(x))) }),
    rate: n => put({ playStep: stepFor(n) }),
    // T-44-11 owner decision: on by default (playback keeps running on any tab); off = App pauses it on a tab switch
    setKeep: on => ctx.setAn('timecost', { keepPlaying: on }),
  };
}

const btn = { fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 5, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--text-2)', cursor: 'pointer' };

export function PlayBar({ ctx }) {
  const p = playState(ctx);
  const reduced = reducedNow(); // F39: under reduced motion auto-play stops, the scrub slider stays
  useEffect(() => { if (reduced && p && p.playing) p.play(); }, [reduced, p && p.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return ctx.project ? <div data-testid="gantt-playbar" style={{ padding: '5px 14px', borderBottom: '1px solid var(--line)', flex: 'none', fontSize: 11, color: 'var(--muted)' }}>{tr('timecost.play_empty')}</div> : null;
  const curveOn = !!(ctx.an.timecost || {}).ganttCurve;
  const crashOn = !!activeCrash(ctx.an.timecost, ctx.project); // only offered while the Crash tab holds an applied step or an opened scenario
  return (
    <div data-testid="gantt-playbar" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 14px', borderBottom: '1px solid var(--line)', flex: 'none', fontSize: 11 }}>
      <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: '.12em', color: 'var(--muted)' }}>{tr('gantt.play_title')}</span>
      <button type="button" style={btn} data-testid="gantt-play-back" onClick={p.back} aria-label={tr('gantt.play_back')}>⏮</button>
      <button type="button" disabled={reduced} title={reduced ? tr('ws.f39.reduced_hint') : undefined} style={{ ...btn, background: p.playing ? 'var(--bad)' : 'var(--ink)', borderColor: 'transparent', color: 'var(--on-ink)', opacity: reduced ? 0.45 : 1 }} data-testid="gantt-play" onClick={p.play}>{p.playing ? tr('timecost.pause') : tr('timecost.play')}</button>
      <button type="button" style={btn} data-testid="gantt-play-fwd" onClick={p.fwd} aria-label={tr('gantt.play_fwd')}>⏭</button>
      <button type="button" style={btn} data-testid="gantt-play-reset" onClick={p.reset}>{tr('timecost.reset')}</button>
      <select aria-label={tr('gantt.play_speed')} data-testid="gantt-play-speed" value={p.step} onChange={e => p.speed(+e.target.value)} style={{ fontSize: 11, padding: '2px 4px', border: '1px solid var(--line-2)', borderRadius: 5, background: 'var(--panel)' }}>
        {GANTT_SPEEDS.map(([k, s]) => <option key={k} value={s}>{tr('gantt.play_speed_' + k)}</option>)}
      </select>
      <input type="range" data-testid="gantt-play-scrub" aria-label={tr('ws.f39.scrub')} min={p.t0} max={p.t1} step={1} value={p.t} onChange={e => p.scrub(+e.target.value)} style={{ width: 150 }} />
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--muted)' }} title={tr('ws.f39.rate_title')}>
        <input type="number" data-testid="gantt-play-rate" min={1} max={365} value={p.step} onChange={e => p.rate(e.target.value)} style={{ width: 46, fontSize: 11, padding: '2px 4px', border: '1px solid var(--line-2)', borderRadius: 5, background: 'var(--panel)' }} />{tr('ws.f39.days_per_s')}
      </label>
      {reduced ? <span data-testid="gantt-play-reduced" style={{ fontSize: 10.5, color: 'var(--muted)' }}>{tr('ws.f39.reduced_on')}</span> : null}
      <span className="mono" data-testid="gantt-play-date" style={{ fontSize: 11, color: p.playing ? 'var(--bad-ink)' : 'var(--text)' }}>{p.on ? p.date : '—'}</span>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 8, color: 'var(--muted)', cursor: 'pointer' }}>
        <input type="checkbox" data-testid="gantt-play-keep" checked={p.keep} onChange={e => p.setKeep(e.target.checked)} />
        {tr('gantt.play_keep')}
      </label>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 8, color: 'var(--muted)', cursor: 'pointer' }}>
        <input type="checkbox" data-testid="gantt-play-curve" checked={curveOn} onChange={e => ctx.setAn('timecost', { ganttCurve: e.target.checked })} />
        {tr('gantt.play_curve')}
      </label>
      {crashOn ? (
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 8, color: 'var(--muted)', cursor: 'pointer' }} title={tr('gantt.show_crashed_title')}>
          <input type="checkbox" data-testid="gantt-show-crashed" checked={!!(ctx.an.timecost || {}).showCrashed} onChange={e => ctx.setAn('timecost', { showCrashed: e.target.checked })} />
          {tr('gantt.show_crashed')}
        </label>
      ) : null}
    </div>
  );
}

// S-curve strip under the Gantt (T-44-04): cumulative planned cost of the open schedule and, in grey, of the baseline
// (the earliest other saved version, as on Time–Cost). Drawn on the Gantt's own day axis (x = day × px per day), so the
// playback line and the strip cursor sit at the same x. No activities, no cost or no baseline → a plain note, never a blank strip.
// Project-setup pricing when it prices anything, else the resources' day rates (the same rates behind the Total cost KPI):
// units × rate × remaining duration per activity. {} when neither gives a cost.
export function pricedOrRated(P, priced) {
  if (priced && Object.values(priced).some(c => (c.td || 0) + (c.fixed || 0))) return priced;
  const rate = Object.fromEntries((P.resources || []).map(r => [r.id, +r.rate || 0])), per = {};
  for (const a of P.activities) {
    if (a.status === 'Complete') continue;
    const d = a.status === 'Active' ? (a.remain ?? a.dur) : a.dur;
    const c = Object.entries(a.req || {}).reduce((s, [k2, u]) => s + (+u || 0) * (rate[k2] || 0) * d, 0);
    if (c > 0) per[a.id] = { td: c / 1000 }; // setup prices are in thousands (k)
  }
  return per;
}

export function GanttSCurve({ ctx, v }) {
  const p = playState(ctx);
  const P = ctx.project, cpm = ctx.cpm, t1 = p ? p.t1 : 0, ppd = v.gtPpd || 7;
  const base = baseOf(ctx), tc = ctx.an.timecost || {};
  const per = useMemo(() => { try { return p ? pricedOrRated(P, priceProject(P, cpm, inputsFor(base), null).per) : null; } catch { return null; } }, [P, cpm, !!p]); // eslint-disable-line react-hooks/exhaustive-deps
  // US-CC06: the strip draws the active scenario (the crash state / opened scenario on show, a saved crash scenario or the baseline),
  // not only the open schedule. 'current' = the schedule as loaded; the grey curve is the baseline (or the crash when the baseline plays).
  const ac = p ? activeCrash(tc, P) : null;
  const crash = useMemo(() => {
    if (!ac) return null;
    const shift = shiftDay(0, ac.day0, ctx.startDate) || 0, m = ac.state.m;
    return { project: shift ? { ...m.p, dataDate: (m.p.dataDate | 0) + shift } : m.p, res: shiftRes(m.res, shift), label: ac.name ? tr('timecost.src_scenario', { name: ac.name }) : tr('timecost.src_crash', { step: ac.state.log.length - 1 }) };
  }, [ac && ac.state]); // eslint-disable-line react-hooks/exhaustive-deps
  const open = useMemo(() => (p ? { project: P, res: cpm, label: tr('timecost.src_open') } : null), [P, cpm, !!p]);
  const PS = usePlaySource(ctx, { ...base, cpm }, { open, crash, scenariosOn: !ctx.isDemo && !!p });
  const src = p ? PS.src : null, ref = p ? PS.ref : null;
  const [pickB, setB] = useState(null);
  const basis = pickB || (src ? defaultBasis(per, src.project) : 'cost');
  const cur = useMemo(() => (p && src ? curveFor(basis, src.project, src.res, per, 0, t1) : null), [src, per, t1, basis]); // eslint-disable-line react-hooks/exhaustive-deps
  const refCurve = useMemo(() => { if (!p || !ref) return null; try { return curveFor(basis, ref.project, ref.res, per, 0, t1); } catch { return null; } }, [ref, per, t1, basis]); // eslint-disable-line react-hooks/exhaustive-deps
  const has = !!(cur && cur[0] && cur[0].v != null), hasBase = !!(has && refCurve && refCurve[0] && refCurve[0].v != null);
  const note = !p ? tr('timecost.play_empty') : !has ? (basis === 'cost' ? tr('timecost.no_cost_set_in_project_setup') : basis === 'hours' ? tr('timecost.play_no_hours') : tr('timecost.play_no_count')) : !hasBase ? tr('timecost.play_no_baseline') : null;
  const H = 84, TOP = 8, BOT = 14;
  const at = rows => (rows && p ? (rows[Math.max(0, Math.min(rows.length - 1, p.t))] || {}).v : null);
  const vmax = has ? Math.max(1, ...cur.map(r => r.v || 0), ...(hasBase ? refCurve.map(r => r.v || 0) : [])) : 1;
  const y = val => (H - BOT - (val / vmax) * (H - BOT - TOP)).toFixed(1);
  const line = rows => rows.map((r, i) => (i ? 'L' : 'M') + (r.t * ppd).toFixed(1) + ',' + y(r.v)).join(' ');
  const fmt = (x) => (basis === 'hours' ? Math.round(x).toLocaleString('en-GB') + ' h' : basis === 'count' ? String(Math.round(x)) : k(x));
  const values = !has ? '' : hasBase ? tr('gantt.curve_at', { plan: fmt(at(cur)), base: fmt(at(refCurve)), diff: fmt(at(cur) - at(refCurve)) }) : tr('gantt.curve_plan', { plan: fmt(at(cur)) });
  const sel = { fontSize: 10.5, padding: '1px 3px', border: '1px solid var(--line-2)', borderRadius: 4, background: 'var(--panel)', maxWidth: '100%' };
  return (
    <div data-testid="gantt-scurve" style={{ position: 'sticky', bottom: 0, zIndex: 25, display: 'flex', width: v.gtTotalW, height: H, background: 'var(--panel)', borderTop: '2px solid var(--line-2)' }}>
      <div style={{ position: 'sticky', left: 0, zIndex: 26, width: v.gtTableW, flex: 'none', boxSizing: 'border-box', padding: '6px 10px', background: 'var(--card)', borderRight: '2px solid var(--line-2)', fontSize: 11, color: 'var(--text-2)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 9.5, letterSpacing: '.12em', color: '#6B6B6B' }}>{tr(basis === 'cost' ? 'gantt.curve_title' : 'gantt.curve_title_' + basis)}</span>
          {p ? <select aria-label={tr('timecost.curve_basis')} data-testid="gantt-scurve-basis" value={basis} onChange={e => setB(e.target.value)} style={sel}>{BASES.map(b => <option key={b} value={b}>{tr('timecost.curve_' + b)}</option>)}</select> : null}
          {p && PS.options.length > 1 ? <select aria-label={tr('timecost.play_source')} title={tr('timecost.play_source_title')} data-testid="gantt-scurve-source" value={PS.sel} onChange={e => PS.set(e.target.value)} style={sel}>{PS.options.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select> : null}
        </div>
        {values ? <div className="mono" data-testid="gantt-scurve-values" style={{ marginTop: 4 }}>{values}</div> : null}
        {note ? <div data-testid="gantt-scurve-note" style={{ marginTop: 4, color: 'var(--muted)' }}>{note}</div> : null}
      </div>
      {has ? (
        <svg width={v.gtChartW} height={H} style={{ flex: 'none', display: 'block' }} data-testid="gantt-scurve-svg" data-source={src ? src.key : ''}>
          {hasBase ? <path d={line(refCurve)} fill="none" stroke="var(--line-2)" strokeWidth="1.5" data-curve="baseline" /> : null}
          <path d={line(cur)} fill="none" stroke="var(--ink)" strokeWidth="2" data-curve="planned" />
          {p.on ? <line x1={p.t * ppd} y1={TOP - 4} x2={p.t * ppd} y2={H - BOT} stroke="var(--bad)" strokeWidth="1.5" data-cursor={p.t} /> : null}
        </svg>
      ) : null}
    </div>
  );
}
