import React, { useMemo } from 'react';
import { sCurve, loadPlayPrefs, savePlayPrefs } from '../../../analysis/timecost/playback.js';
import { idxDate, k } from '../../../analysis/timecost/model.js';
import { tr } from '../../../i18n/index.js';

// Time-lapse playback + S-curve strip (F23). The playback day lives in ctx.an.timecost.playT, which the
// network above reads for its date line and bar fill, so the strip's cursor and that line always match.
// ponytail: cost per activity is the normal-duration price spread over the crashed span; add crash cost per day when asked.
const RED = '#D9482B', INK = '#14332C', MUTED = '#8A8264';
const SPEEDS = [[1, 900], [2, 450], [4, 220]];

export const playDay = (ctx, net) => {
  const t = ctx.an.timecost && ctx.an.timecost.playT;
  return t == null ? null : Math.max(net.t0, Math.min(net.t1, t));
};

// The clock itself runs in App (playClock) so playback keeps going, and the main Gantt follows it, on other tabs.
export default function Playback({ ctx, C, net }) {
  const tc = ctx.an.timecost || {};
  const playing = !!tc.playing, speed = tc.playSpeed || loadPlayPrefs().speed;
  const DD = net.proj.dataDate | 0, { t0, t1 } = net;
  const t = playDay(ctx, net) ?? DD;
  const set = (v) => ctx.setAn('timecost', { playT: v });
  const setPlaying = (on) => ctx.setAn('timecost', { playing: on, playEnd: t1, playMs: SPEEDS.find(s => s[0] === speed)[1], playDay0: C.mo.day0 });
  const setSpeed = (s) => { savePlayPrefs({ speed: s }); ctx.setAn('timecost', { playSpeed: s, playMs: SPEEDS.find(x => x[0] === s)[1] }); };

  const per = C.mo.price ? C.mo.price.per : null;
  const cur = useMemo(() => sCurve(C.cur.m.p, C.cur.m.res, per, t0, t1), [C.cur, per, t0, t1]);
  const base = useMemo(() => sCurve(C.hist[0].m.p, C.hist[0].m.res, per, t0, t1), [C.hist, per, t0, t1]);
  const priced = cur[0] && cur[0].v != null;
  const W = Math.round((t1 - t0 + 2) * net.PX + 40), H = 92, TOP = 8, BOT = 18;
  const x = (d) => 20 + (d - t0) * net.PX;
  const vmax = Math.max(1, ...cur.map(r => r.v || 0), ...base.map(r => r.v || 0));
  const y = (v) => H - BOT - (v / vmax) * (H - BOT - TOP);
  const line = (rows) => rows.map((r, i) => (i ? 'L' : 'M') + x(r.t).toFixed(1) + ',' + y(r.v).toFixed(1)).join(' ');
  const at = (rows) => { const r = rows.find(q => q.t === t); return r ? r.v : null; };
  const date = idxDate(C.mo.day0, t, { time: false });

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', flex: 'none', overflow: 'hidden' }} data-testid="tc-playback">
      <div className="ph" style={{ gap: 8 }}>
        <span className="lbl">{tr('timecost.playback_s_curve')}</span>
        <button className="btn sm" type="button" data-testid="tc-play" onClick={() => { if (!playing && t >= t1) set(DD); else if (!playing && tc.playT == null) set(t); setPlaying(!playing); }}>{playing ? tr('timecost.pause') : tr('timecost.play')}</button>
        <div className="seg">{SPEEDS.map(([s]) => <button key={s} type="button" className={'pill' + (speed === s ? ' on' : '')} onClick={() => setSpeed(s)}>{s}×</button>)}</div>
        <button className="btn ghost sm" type="button" data-testid="tc-play-reset" onClick={() => ctx.setAn('timecost', { playing: false, playT: null })}>{tr('timecost.reset')}</button>
        <span className="mono" style={{ fontSize: 11, color: playing ? RED : INK }} data-testid="tc-play-date">{date}</span>
        <span className="cap">{tr('timecost.one_week_per_tick')}</span>
        <div style={{ flexGrow: 1 }} />
        <span className="mono" style={{ fontSize: 10.5, color: '#5C6B60' }}>{priced ? tr('timecost.planned_baseline_of', { v0: k(at(cur)), v1: k(at(base)), v2: k(cur[cur.length - 1].v) }) : tr('timecost.no_cost_set_in_project_setup')}</span>
      </div>
      <div style={{ overflowX: 'auto', padding: '0 8px 6px' }}>
        <svg width={W} height={H} style={{ display: 'block', fontFamily: "'IBM Plex Mono', monospace" }} data-testid="tc-scurve">
          {priced && <>
            <path d={line(base)} fill="none" stroke="#B3A88C" strokeWidth="1.5" data-curve="baseline" />
            <path d={line(cur)} fill="none" stroke={INK} strokeWidth="2" data-curve="planned" />
          </>}
          <line x1={x(DD)} y1={TOP} x2={x(DD)} y2={H - BOT} stroke={RED} strokeDasharray="3 3" />
          <line x1={x(t)} y1={TOP - 4} x2={x(t)} y2={H - BOT} stroke={RED} strokeWidth="1.5" data-cursor={t} />
          <text x={Math.min(x(t) + 3, W - 60)} y={H - 5} fontSize="9" fill="#B23A20">{date}</text>
          <text x={W - 170} y={TOP + 8} fontSize="9"><tspan fill="#B3A88C">{tr('timecost.baseline_normal')}</tspan><tspan fill={INK}>{' '}{tr('timecost.planned')}</tspan></text>
        </svg>
      </div>
    </div>);
}
