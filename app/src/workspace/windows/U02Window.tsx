// U02 Windows and layouts: the open windows (focus, dock, close), named layouts per user and project (save, restore, delete),
// Reset to default, and the keyboard path for every drag.
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import * as D from '../logic/dock.js';
import { Icon as RawIcon } from '../icons.jsx';
import css from './w1win.css?inline';
import { injectCss } from './injectCss.ts';

injectCss('w1win', css);

const Icon = RawIcon as (props: { n: string; s?: number }) => ReactElement | null;

const KEYS: [string, string][] = [
  ['Alt+Shift+Arrows', 'ws.wm.key_move'], ['Ctrl+Alt+1..9', 'ws.wm.key_focus'], ['Alt+Shift+Enter', 'ws.wm.key_max'],
  ['Esc', 'ws.wm.key_esc'], ['F2 · Ctrl+Alt+U', 'ws.wm.key_pw'], ['F6 · Shift+F6', 'ws.wm.key_views'],
];

interface WsState {
  wins: Record<string, { id: string }>;
}

interface WsGroup {
  max?: boolean;
  mode?: string;
  zone?: string;
  min?: boolean;
  keys: string[];
}

interface SavedLayout {
  name: string;
  at?: string;
  count: number;
}

export interface U02WindowProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    toast: (msg: string) => void;
    app: {
      state: { ws?: WsState };
      wsLayouts: () => SavedLayout[];
      wsSaveLayout: (name: string) => boolean;
      wsFeatureName: (id: string) => string;
      wsFocus: (k: string) => void;
      wsClose: (k: string) => void;
      wsRestoreLayout: (name: string) => void;
      wsDeleteLayout: (name: string) => void;
      wsResetLayout: () => void;
    };
  };
  props: { save?: boolean };
}

export default function U02Window({ api, props }: U02WindowProps) {
  const app = api.app;
  const t = api.t;
  const ws = (app.state.ws || D.emptyWs()) as WsState;
  const [name, setName] = useState('');
  const layouts = app.wsLayouts();
  const order = D.visibleOrder(ws) as string[];
  const where = (k: string) => {
    const g = D.groupOf(ws, k) as WsGroup | null;
    if (!g) return '';
    const parts = [g.max ? t('ws.wm.maximised') : g.mode === 'dock' ? t('ws.wm.docked', { zone: t('ws.wm.zone_' + g.zone) }) : t('ws.wm.floating')];
    if (g.min) parts.push(t('ws.wm.minimised'));
    if (g.keys.length > 1) parts.push(t('ws.wm.in_tabs', { i: g.keys.indexOf(k) + 1, n: g.keys.length }));
    return parts.join(' · ');
  };
  const save = () => {
    const n = name.trim();
    if (!n) return;
    if (app.wsSaveLayout(n)) { api.toast(t('ws.wm.saved_ok', { name: n })); setName(''); }
  };
  return (
    <div className="wsw" data-testid="wm">
      <section>
        <h4>{t('ws.wm.open_windows')}</h4>
        {order.length ? order.map((k, i) => (
          <div className="row" key={k} data-testid={'wm-win-' + k}>
            <span className="mono" style={{ width: 18 }}>{i + 1}</span>
            <span className="grow"><b>{app.wsFeatureName(ws.wins[k].id)}</b> <span className="mono">{ws.wins[k].id} · {where(k)}</span></span>
            <button type="button" className="btn sm" onClick={() => app.wsFocus(k)} data-testid={'wm-focus-' + k}>{t('ws.wm.focus')}</button>
            <button type="button" className="btn sm ghost" onClick={() => app.wsClose(k)} data-testid={'wm-close-' + k}>{t('ws.wm.close')}</button>
          </div>
        )) : <div className="note">{t('ws.wm.none_open')}</div>}
      </section>

      <section>
        <h4>{t('ws.wm.layouts')}</h4>
        <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
          <input type="text" value={name} autoFocus={!!props.save} placeholder={t('ws.wm.name_ph')} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(); }} style={{ flex: 1 }} data-testid="wm-name" />
          <button type="button" className="btn sm ink" onClick={save} disabled={!name.trim()} data-testid="wm-save">{t('ws.wm.save')}</button>
        </div>
        {layouts.length ? layouts.map((l) => (
          <div className="row" key={l.name} data-testid={'wm-layout-' + l.name}>
            <span className="grow"><b>{l.name}</b> <span className="mono">{(l.at || '').slice(0, 16).replace('T', ' ')} · {l.count}</span></span>
            <button type="button" className="btn sm" onClick={() => app.wsRestoreLayout(l.name)} data-testid={'wm-restore-' + l.name}>{t('ws.wm.restore')}</button>
            <button type="button" className="btn sm ghost" onClick={() => app.wsDeleteLayout(l.name)} data-testid={'wm-delete-' + l.name}>{t('ws.wm.delete')}</button>
          </div>
        )) : <div className="note">{t('ws.wm.none_saved')}</div>}
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
          <span className="grow note" style={{ flex: 1 }}>{t('ws.wm.reset_note')} {t('ws.wm.autosaved')}</span>
          <button type="button" className="btn sm" onClick={() => app.wsResetLayout()} data-testid="wm-reset">{t('ws.wm.reset')}</button>
        </div>
      </section>

      <section>
        <h4>{t('ws.wm.keys')}</h4>
        <table><tbody>
          {KEYS.map(([k, s]) => <tr key={k}><td><span className="ws-kbd">{k}</span></td><td>{t(s)}</td></tr>)}
          <tr><td><span className="ws-kbd">{t('ws.wm.middle_click')}</span></td><td>{t('ws.wm.key_tab')}</td></tr>
        </tbody></table>
        <div className="note" style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="float" s={12} />{t('ws.wm.popout')} · {t('ws.wm.later')}</div>
      </section>
    </div>
  );
}
