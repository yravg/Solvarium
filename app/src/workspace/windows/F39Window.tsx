// F39 Motion and feedback: the motion layer of the Gantt in one place. The behaviours themselves are in the Gantt (views/GanttTab.jsx,
// views/GanttPlay.jsx, state/ganttMotion.ts, workspace/logic/motion.js); this window holds the reduced-motion switch, tries every behaviour,
// and shows the timings. Reduced motion stops the flash, the ghost, the row slide and auto-play; the CHANGE column and manual scrub stay.
import React, { useState } from 'react';
import { tr } from '../../i18n/index.js';
import { motionMode, reducedNow, systemReduced, FLASH_MS, GHOST_MS, ROW_MS, TOAST_MS, PROGRESS_DELAY_MS, ROW_LIMIT, FLASH_COLOR, stepFor } from '../logic/motion.js';
import { normalizeSettings } from '../../analysis/gantt/settings.js';
import { Seg, Badge, Section, WinFrame, NumInput, C, mono, useAppRev, tdStyle } from './c03ui.tsx';
import type { C03Api } from './c03ui.tsx';

type CollapseCmd = string | { level: number; selected?: boolean };
const KEYS: [string, string, CollapseCmd][] = [['expand', 'Ctrl +', 'expand'], ['collapse', 'Ctrl −', 'collapse'], ['expandNext', 'Ctrl Shift +', 'expandNext'], ['invert', 'Ctrl *', 'invert'], ['level3', 'Alt 1…9', { level: 3 }], ['level2sel', 'Shift Alt 1…9', { level: 2, selected: true }]];

export interface F39WindowProps {
  api: C03Api & {
    t: (k: string, v?: Record<string, unknown>) => string;
    goTab: (tab: string) => void;
    prefs: (id: string) => { set: (k: string, v: unknown) => void };
    cpm: () => { makespan: number; makespanWd: number } | null;
    app: C03Api['app'] & {
      state: { tab?: string; gantt?: Record<string, unknown>; startDate?: string; an?: { timecost?: { playStep?: number; playT?: number | null; playing?: boolean } } };
      baseline?: unknown;
      _gtFlash?: { n: number } | null;
      forceUpdate: () => void;
      gtCollapseCmd: (cmd: CollapseCmd) => void;
      setState: (fn: (s: { startDate?: string; an?: { timecost?: Record<string, unknown>; [k: string]: unknown } }) => Record<string, unknown>) => void;
      gtProgress: (title: string) => { start: () => void; update: (pct: number) => void; done: () => void };
      calcToast: (o: Record<string, unknown>) => void;
      gtReplayFlash: () => void;
      gtSet: (k: string, v: unknown) => void;
      gtSetZoom: (k: string) => void;
    };
  };
}

export default function F39Window({ api }: F39WindowProps) {
  const t = api.t, app = api.app;
  const [project] = useAppRev(api) as [{ dataDate?: number } | null, number];
  const [mode, setMode] = useState<string>(() => motionMode() as string);
  const [msg, setMsg] = useState('');
  const reduced = reducedNow() as boolean, sys = systemReduced() as boolean;
  const gs = normalizeSettings(app.state.gantt || {}) as { ppd?: number | null; zoom?: string };
  const tc = (app.state.an && app.state.an.timecost) || {};
  const cpm = api.cpm();
  const t1 = cpm ? cpm.makespan : 0, t0 = project ? (project.dataDate || 0) | 0 : 0, step = tc.playStep || 7;
  const cur = tc.playT == null ? t0 : Math.max(t0, Math.min(t1, tc.playT));
  const flash = app._gtFlash;

  const chooseMode = (m: string) => { api.prefs('F39').set('motion', m); setMode(m); app.forceUpdate(); };
  const key = (cmd: CollapseCmd) => { if (app.state.tab !== 'gantt') api.goTab('gantt'); setTimeout(() => app.gtCollapseCmd(cmd), app.state.tab !== 'gantt' ? 250 : 0); };
  const put = (patch: Record<string, unknown>) => app.setState(s => ({ an: { ...s.an, timecost: { ...(s.an?.timecost || {}), playDay0: s.startDate, playEnd: t1, playMs: 1000, ...patch } } }));
  const play = () => { if (reduced) return; put(tc.playing ? { playing: false, playT: cur } : { playing: true, playT: cur >= t1 ? t0 : cur, playStep: step }); };
  const demoProgress = () => {
    const pr = app.gtProgress(t('ws.f39.demo_progress'));
    pr.start(); let n = 0;
    const h = setInterval(() => { n += 20; pr.update(Math.min(100, n)); if (n >= 100) { clearInterval(h); pr.done(); app.calcToast({ before: app.baseline, after: app.baseline }); } }, 220);
  };
  const demoQuick = () => { const pr = app.gtProgress(t('ws.f39.demo_progress')); pr.start(); setTimeout(() => { pr.done(); setMsg(t('ws.f39.quick_done')); }, 120); };
  const demoSuccess = () => cpm && app.calcToast({ before: { makespanWd: cpm.makespanWd + 3, makespan: cpm.makespan + 3 }, after: cpm });
  const demoError = () => app.calcToast({ error: t('ws.f39.demo_error_text') });

  return (
    <WinFrame testid="f39-window">
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 14px', background: C.card, borderBottom: '1px solid ' + C.line, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: mono, fontSize: 9.5, letterSpacing: '.12em', color: C.muted }}>{t('ws.f39.motion')}</span>
        <Seg testid="f39-mode" value={mode} onChange={chooseMode} options={[{ value: 'auto', label: t('ws.f39.mode_auto') }, { value: 'reduce', label: t('ws.f39.mode_reduce') }, { value: 'full', label: t('ws.f39.mode_full') }]} />
        <Badge tone={reduced ? 'warn' : 'ok'} testid="f39-effective">{reduced ? t('ws.f39.effective_on') : t('ws.f39.effective_off')}</Badge>
        <span style={{ fontSize: 11, color: C.muted }}>{t('ws.f39.system', { v: sys ? t('ws.f39.reduce') : t('ws.f39.no_preference') })}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn ink" data-testid="f39-open-gantt" onClick={() => api.goTab('gantt')}>{t('ws.f39.open_gantt')}</button>
      </div>
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: '12px 14px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(420px,1fr))', gap: '6px 22px', alignContent: 'start' }}>
        <Section title={t('ws.f39.keys')} hint={t('ws.f39.keys_hint', { ms: ROW_MS, n: ROW_LIMIT })}>
          <table data-testid="f39-keys" style={{ borderCollapse: 'collapse', width: '100%' }}>
            <tbody>{KEYS.map(([id, k, cmd]) => (
              <tr key={id}><th scope="row" style={{ ...tdStyle, textAlign: 'left', fontWeight: 600 }}>{k}</th><td style={{ ...tdStyle, textAlign: 'left', fontFamily: 'inherit', color: C.soft }}>{t('ws.f39.k_' + id.toLowerCase())}</td>
                <td style={tdStyle}><button type="button" className="btn ghost" data-testid={'f39-try-' + id} onClick={() => key(cmd)}>{t('ws.f39.try')}</button></td></tr>
            ))}</tbody>
          </table>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>{t('ws.f39.keys_note')}</div>
        </Section>

        <Section title={t('ws.f39.highlight')} hint={t('ws.f39.highlight_hint', { a: FLASH_MS, b: GHOST_MS })}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ display: 'inline-block', width: 52, height: 22, background: FLASH_COLOR, border: '1px solid ' + C.line2, borderRadius: 4 }} />
            <span style={{ fontFamily: mono, fontSize: 11 }}>{FLASH_COLOR}</span>
            <span style={{ flex: 1 }} />
            <button type="button" className="btn" data-testid="f39-replay" disabled={!flash || reduced} onClick={() => { app.gtReplayFlash(); api.goTab('gantt'); }}>{t('ws.f39.replay')}</button>
          </div>
          <div style={{ fontSize: 11.5, color: C.soft, marginTop: 6 }} data-testid="f39-last-change">{flash ? t('ws.f39.last_change', { n: flash.n }) : t('ws.f39.no_change')}</div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 4 }}>{t('ws.f39.highlight_note')}</div>
        </Section>

        <Section title={t('ws.f39.toasts')} hint={t('ws.f39.toasts_hint', { a: PROGRESS_DELAY_MS, b: TOAST_MS / 1000 })}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn" data-testid="f39-toast-ok" onClick={demoSuccess}>{t('ws.f39.toast_ok')}</button>
            <button type="button" className="btn" data-testid="f39-toast-slow" onClick={demoProgress}>{t('ws.f39.toast_slow')}</button>
            <button type="button" className="btn" data-testid="f39-toast-quick" onClick={demoQuick}>{t('ws.f39.toast_quick')}</button>
            <button type="button" className="btn" data-testid="f39-toast-error" onClick={demoError}>{t('ws.f39.toast_error')}</button>
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }} data-testid="f39-toast-note">{msg || t('ws.f39.toasts_note')}</div>
        </Section>

        <Section title={t('ws.f39.zoom')} hint={t('ws.f39.zoom_hint')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="range" data-testid="f39-zoom" title={t('ws.tipfix.zoom')} min={Math.log(0.2)} max={Math.log(200)} step={0.02} value={Math.log(Math.max(0.2, gs.ppd || 8))} onChange={e => app.gtSet('ppd', +Math.exp(+e.target.value).toFixed(2))} style={{ flex: 1 }} />
            <span style={{ fontFamily: mono, fontSize: 11, width: 80 }} data-testid="f39-ppd">{gs.ppd == null ? t('ws.f39.auto') : gs.ppd + ' px/d'}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8 }} data-testid="f39-scale">
            {['day', 'week', 'month', 'quarter', 'whole'].map(k => <button key={k} type="button" className={'pill' + (gs.ppd == null && gs.zoom === k ? ' on' : '')} data-testid={'f39-z-' + k} onClick={() => app.gtSetZoom(k)}>{t('ws.f39.z_' + k)}</button>)}
            <button type="button" className="btn" data-testid="f39-zoom-out" aria-label={t('ws.f39.zoom_out')} onClick={() => app.gtSet('ppd', Math.max(0.2, +((gs.ppd || 8) / 1.25).toFixed(2)))}>-</button>
            <button type="button" className="btn" data-testid="f39-zoom-in" aria-label={t('ws.f39.zoom_in')} onClick={() => app.gtSet('ppd', Math.min(200, +((gs.ppd || 8) * 1.25).toFixed(2)))}>+</button>
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>{t('ws.f39.zoom_note')}</div>
        </Section>

        <Section title={t('ws.f39.playback')} hint={t('ws.f39.playback_hint')}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn ink" data-testid="f39-play" disabled={reduced} onClick={play}>{tc.playing ? t('ws.f39.pause') : t('ws.f39.play')}</button>
            <input type="range" aria-label={tr('ws.au.play_pos')} data-testid="f39-scrub" min={t0} max={t1} step={1} value={cur} onChange={e => put({ playT: +e.target.value })} style={{ flex: 1, minWidth: 140 }} />
            <NumInput label={tr('ws.au.play_rate')} testid="f39-rate" value={step} min={1} max={365} step={1} width={56} onCommit={(v) => put({ playStep: stepFor(v) })} /><span style={{ fontSize: 11, color: C.muted }}>{t('ws.f39.days_per_s')}</span>
          </div>
          <div style={{ fontSize: 11.5, color: reduced ? 'var(--warn-ink)' : C.soft, marginTop: 6 }} data-testid="f39-play-note">{reduced ? t('ws.f39.reduced_hint') : t('ws.f39.playback_note')}</div>
        </Section>
      </div>
    </WinFrame>
  );
}
