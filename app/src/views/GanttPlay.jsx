import React from 'react';
import { shiftDay, idxDate } from '../analysis/timecost/model.js';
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
    // T-44-11 owner decision: on by default (playback keeps running on any tab); off = App pauses it on a tab switch
    setKeep: on => ctx.setAn('timecost', { keepPlaying: on }),
  };
}

const btn = { fontSize: 11, fontWeight: 600, padding: '3px 9px', borderRadius: 5, border: '1px solid #D8CDB8', background: 'transparent', color: '#3E4B41', cursor: 'pointer' };

export function PlayBar({ ctx }) {
  const p = playState(ctx);
  if (!p) return null;
  return (
    <div data-testid="gantt-playbar" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 14px', borderBottom: '1px solid #EAE0CC', flex: 'none', fontSize: 11 }}>
      <span style={{ fontFamily: "'IBM Plex Mono',monospace", fontSize: 9.5, letterSpacing: '.12em', color: '#8A8264' }}>{tr('gantt.play_title')}</span>
      <button type="button" style={btn} data-testid="gantt-play-back" onClick={p.back} aria-label={tr('gantt.play_back')}>⏮</button>
      <button type="button" style={{ ...btn, background: p.playing ? '#D9482B' : '#14332C', borderColor: 'transparent', color: '#F2EBDD' }} data-testid="gantt-play" onClick={p.play}>{p.playing ? tr('timecost.pause') : tr('timecost.play')}</button>
      <button type="button" style={btn} data-testid="gantt-play-fwd" onClick={p.fwd} aria-label={tr('gantt.play_fwd')}>⏭</button>
      <button type="button" style={btn} data-testid="gantt-play-reset" onClick={p.reset}>{tr('timecost.reset')}</button>
      <select aria-label={tr('gantt.play_speed')} data-testid="gantt-play-speed" value={p.step} onChange={e => p.speed(+e.target.value)} style={{ fontSize: 11, padding: '2px 4px', border: '1px solid #D8CDB8', borderRadius: 5, background: '#FBF7EE' }}>
        {GANTT_SPEEDS.map(([k, s]) => <option key={k} value={s}>{tr('gantt.play_speed_' + k)}</option>)}
      </select>
      <span className="mono" data-testid="gantt-play-date" style={{ fontSize: 11, color: p.playing ? '#D9482B' : '#14332C' }}>{p.on ? p.date : '—'}</span>
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginLeft: 8, color: '#5C6B60', cursor: 'pointer' }}>
        <input type="checkbox" data-testid="gantt-play-keep" checked={p.keep} onChange={e => p.setKeep(e.target.checked)} />
        {tr('gantt.play_keep')}
      </label>
    </div>
  );
}
