import React, { useMemo, useState } from 'react';
import { curveFor, defaultBasis, BASES, tick, PERIOD, loadPlayPrefs, savePlayPrefs } from '../../../analysis/timecost/playback.js';
import { idxDate, k } from '../../../analysis/timecost/model.js';
import { usePlaySource } from './usePlaySource.js';
import { tr } from '../../../i18n/index.js';

// Time-lapse playback + S-curve strip (F23). The playback day lives in ctx.an.timecost.playT, which the
// network above reads for its date line and bar fill, so the strip's cursor and that line always match.
// Source (US-CC05 / US-CC06): the strip and the bars play the crash state on show, the baseline, or any saved crash scenario
// (usePlaySource; the choice is ctx.an.timecost.playSrc, shared with the Gantt strip). Basis: cost, else labour-hours, else
// activity count when nothing is costed.
// Baseline (T-44-10): the earliest saved Projects-store version other than the open one (pickBaseline), its own
// schedule moved onto this grid. The demo keeps the normal-duration run as its baseline; no saved version →
// the plan alone with a plain note, never an empty or invented curve. Playing the baseline itself greys the crash state instead.
// ponytail: cost per activity is the normal-duration price spread over the crashed span; add crash cost per day when asked.
const RED = '#D9482B', INK = '#14332C', MUTED = '#8A8264';
const SPEEDS = [[1, 900], [2, 450], [4, 220]];

export const playDay = (ctx, net) => {
  const t = ctx.an.timecost && ctx.an.timecost.playT;
  return t == null ? null : Math.max(net.t0, Math.min(net.t1, t));
};

const reducedMotion = () => { try { return !!(globalThis.matchMedia && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { return false; } };

// The clock itself runs in App (playClock) so playback keeps going, and the main Gantt follows it, on other tabs.
export default function Playback({ ctx, C, net }) {
  const tc = ctx.an.timecost || {};
  const reduced = tc.reducedMotion ?? reducedMotion();
  const playing = !!tc.playing && !reduced, speed = tc.playSpeed || loadPlayPrefs().speed;
  const DD = net.proj.dataDate | 0, { t0, t1 } = net;
  const t = playDay(ctx, net) ?? DD;
  const [pick, setMode] = useState(null);
  const set = (v) => ctx.setAn('timecost', { playT: v });
  const setPlaying = (on) => ctx.setAn('timecost', { playing: on, playEnd: t1, playMs: SPEEDS.find(s => s[0] === speed)[1], playDay0: C.mo.day0 });
  const setSpeed = (s) => { savePlayPrefs({ speed: s }); ctx.setAn('timecost', { playSpeed: s, playMs: SPEEDS.find(x => x[0] === s)[1] }); };

  const PS = usePlaySource(ctx, C.mo, { cur: { project: C.cur.m.p, res: C.cur.m.res, label: tr('timecost.src_crash', { step: C.cur.log.length - 1 }) }, hist0: C.hist[0] });
  const src = PS.src, ref = PS.ref;
  const per = C.mo.price ? C.mo.price.per : null;
  // cost first when anything is priced, else labour-hours, else the activity count, until the viewer picks one
  const mode = pick || defaultBasis(per, src ? src.project : C.cur.m.p);
  const empty = !net.proj.activities || !net.proj.activities.length;
  const cur = useMemo(() => (empty || !src ? [] : curveFor(mode, src.project, src.res, per, t0, t1)), [src, per, t0, t1, mode, empty]);
  const base = useMemo(() => {
    if (empty || !ref) return null;
    try { return curveFor(mode, ref.project, ref.res, per, t0, t1); } catch { return null; }
  }, [ref, per, t0, t1, mode, empty]);
  const has = cur[0] && cur[0].v != null;
  const hasBase = !!(has && base && base[0] && base[0].v != null);
  const W = Math.round((t1 - t0 + 2) * net.PX + 40), H = 92, TOP = 8, BOT = 18;
  const x = (d) => 20 + (d - t0) * net.PX;
  const vmax = Math.max(1, ...cur.map(r => r.v || 0), ...(hasBase ? base.map(r => r.v || 0) : []));
  const y = (v) => H - BOT - (v / vmax) * (H - BOT - TOP);
  const line = (rows) => rows.map((r, i) => (i ? 'L' : 'M') + x(r.t).toFixed(1) + ',' + y(r.v).toFixed(1)).join(' ');
  const at = (rows) => { const r = rows && rows.find(q => q.t === t); return r ? r.v : null; };
  const fmtV = v => (v == null ? '—' : mode === 'hours' ? Math.round(v).toLocaleString('en-GB') + ' h' : mode === 'count' ? String(Math.round(v)) : k(v));
  const date = idxDate(C.mo.day0, t, { time: false });
  const baseLabel = ref ? (PS.refIsBaseline ? ref.label : tr('timecost.ref_crash')) : '';

  // plain-words state instead of an empty strip (T-44-05)
  const note = empty ? tr('timecost.play_empty')
    : !has ? (mode === 'hours' ? tr('timecost.play_no_hours') : mode === 'count' ? tr('timecost.play_no_count') : tr('timecost.no_cost_set_in_project_setup'))
      : !hasBase ? tr('timecost.play_no_baseline') : null;

  if (empty) return (
    <div className="panel" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', flex: 'none' }} data-testid="tc-playback">
      <span className="lbl">{tr('timecost.playback_s_curve')}</span><span className="cap" data-testid="tc-play-note">{note}</span>
    </div>);

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flex: 'none', overflow: 'hidden' }} data-testid="tc-playback">
      <div className="ph" style={{ gap: 8, flexWrap: 'wrap' }}>
        <span className="lbl">{tr('timecost.playback_s_curve')}</span>
        <button className="btn ghost sm" type="button" data-testid="tc-play-back" aria-label={tr('timecost.step_back')} onClick={() => set(Math.max(DD, t - PERIOD))}>◂</button>
        {reduced ? null : <button className="btn sm" type="button" data-testid="tc-play" onClick={() => { if (!playing && t >= t1) set(DD); else if (!playing && tc.playT == null) set(t); setPlaying(!playing); }}>{playing ? tr('timecost.pause') : tr('timecost.play')}</button>}
        <button className="btn ghost sm" type="button" data-testid="tc-play-fwd" aria-label={tr('timecost.step_forward')} onClick={() => set(tick(t, t1))}>▸</button>
        {reduced ? null : <div className="seg">{SPEEDS.map(([s]) => <button key={s} type="button" className={'pill' + (speed === s ? ' on' : '')} onClick={() => setSpeed(s)}>{s}×</button>)}</div>}
        <button className="btn ghost sm" type="button" data-testid="tc-play-reset" onClick={() => ctx.setAn('timecost', { playing: false, playT: null })}>{tr('timecost.reset')}</button>
        <span className="mono" style={{ fontSize: 11, color: playing ? RED : INK }} data-testid="tc-play-date">{date}</span>
        <span className="cap" data-testid={reduced ? 'tc-play-reduced' : undefined}>{reduced ? tr('timecost.play_reduced_motion') : tr('timecost.one_week_per_tick')}</span>
        <div className="seg" data-testid="tc-curve-mode">{BASES.map(m => <button key={m} type="button" className={'pill' + (mode === m ? ' on' : '')} onClick={() => setMode(m)}>{tr('timecost.curve_' + m)}</button>)}</div>
        <select aria-label={tr('timecost.play_source')} title={tr('timecost.play_source_title')} data-testid="tc-play-source" value={PS.sel} onChange={e => PS.set(e.target.value)} style={{ fontSize: 11, padding: '2px 4px', border: '1px solid var(--line-2)', borderRadius: 5, background: 'var(--panel)', maxWidth: 220 }}>
          {PS.options.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
        <div style={{ flexGrow: 1 }} />
        <span className="mono" style={{ fontSize: 10.5, color: 'var(--muted)' }} data-testid="tc-play-values">{has ? (hasBase ? tr('timecost.planned_baseline_of', { v0: fmtV(at(cur)), v1: fmtV(at(base)), v2: fmtV(cur[cur.length - 1].v) }) + ' · Δ ' + fmtV((at(cur) ?? 0) - (at(base) ?? 0)) : tr('timecost.planned_of', { v0: fmtV(at(cur)), v1: fmtV(cur[cur.length - 1].v) })) : ''}</span>
      </div>
      {note ? <div className="cap" style={{ padding: '0 14px 4px' }} data-testid="tc-play-note">{note}</div> : null}
      {has ? <div style={{ overflowX: 'auto', padding: '0 8px 6px' }}>
        <svg width={W} height={H} style={{ display: 'block', fontFamily: "var(--font-mono)" }} data-testid="tc-scurve">
          {hasBase && <path d={line(base)} fill="none" stroke="var(--line-2)" strokeWidth="1.5" data-curve="baseline" />}
          <path d={line(cur)} fill="none" stroke={INK} strokeWidth="2" data-curve="planned" />
          <line x1={x(DD)} y1={TOP} x2={x(DD)} y2={H - BOT} stroke={RED} strokeDasharray="3 3" />
          <line x1={x(t)} y1={TOP - 4} x2={x(t)} y2={H - BOT} stroke={RED} strokeWidth="1.5" data-cursor={t} />
          <text x={Math.min(x(t) + 3, W - 60)} y={H - 5} fontSize="9" fill="var(--bad)">{date}</text>
          <text x={W - 220} y={TOP + 8} fontSize="9">{hasBase ? <tspan fill="#B3A88C">{baseLabel}{' '}</tspan> : null}<tspan fill={INK}>{src && src.key !== 'crash' ? tr('timecost.planned_src', { name: String(src.label).replace(/^—\s*/, '') }) : tr('timecost.planned')}</tspan></text>
        </svg>
      </div> : null}
    </div>);
}
