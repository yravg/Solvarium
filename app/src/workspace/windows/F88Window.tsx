// F88 Workspace panes (UI-003). Right pane: pick one of the seven views; the one with a window opens docked right (it replaces the view shown there).
// Panes: close / reopen the left pane (grid + Gantt), and the right pane. Logic: workspace/logic/rightViews.js.
import React, { useEffect, useReducer } from 'react';
import type { ChangeEvent } from 'react';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/pl9.json' with { type: 'json' };
import * as R from '../logic/rightViews.js';
addStrings(S);

interface RightViewRow {
  key: string;
  id: string;
  available: boolean;
  props?: Record<string, unknown>;
}

export interface F88WindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    app: {
      state: { ws: unknown; panes: unknown };
      panesNow: () => { left: boolean; right?: boolean };
      panesCloseRight: () => void;
      panesSet: (key: string, value: boolean) => void;
      wsOpen: (id: string, props?: Record<string, unknown>, dock?: string) => void;
      wsFeature: (id: string) => unknown;
    };
  };
}

export default function F88Window({ api }: F88WindowProps) {
  const app = api.app;
  const t = api.t;
  const [, tick] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let last = [app.state.ws, app.state.panes];
    const h = setInterval(() => { const s = [app.state.ws, app.state.panes]; if (s[0] !== last[0] || s[1] !== last[1]) { last = s; tick(); } }, 200);
    return () => clearInterval(h);
  }, [app]);
  const panes = app.panesNow();
  const front = R.frontRight(app.state.ws) as string | null;
  const rightOn = (R.rightKeys(app.state.ws) as unknown[]).length > 0;
  const pick = (id: string, props?: Record<string, unknown>) => { app.panesCloseRight(); app.wsOpen(id, props, 'dock-right'); };
  const frontWin = R.frontRightWin(app.state.ws) as { props?: Record<string, unknown> } | null;
  const frontKey = R.viewOf(frontWin) as string | null;
  const sw = (k: string, on: boolean, label: string) => (
    <label className="f88-sw"><input type="checkbox" data-testid={'f88-pane-' + k} checked={on} onChange={(e: ChangeEvent<HTMLInputElement>) => k === 'right' ? (e.target.checked ? pick(front || 'F72', frontWin && frontWin.props ? frontWin.props : undefined) : app.panesCloseRight()) : app.panesSet(k, !!e.target.checked)} /> {label}</label>
  );
  return (
    <div className="f88" style={{ padding: 12, display: 'grid', gap: 12, fontSize: 13 }}>
      <section>
        <b>{t('ws.pl9.panes')}</b>
        <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
          {sw('left', panes.left, t('ws.pl9.left'))}
          {sw('right', rightOn, t('ws.pl9.right'))}
        </div>
      </section>
      <section>
        <b>{t('ws.pl9.views')}</b>
        <div role="listbox" aria-label={t('ws.pl9.views')} style={{ display: 'grid', gap: 4, marginTop: 6 }}>
          {(R.shownRightRows((id: string) => app.wsFeature(id)) as RightViewRow[]).map((r) => (
            <button key={r.key} type="button" role="option" aria-selected={r.key === frontKey} disabled={!r.available} data-testid={'f88-view-' + r.key}
              title={r.available ? t('ws.pl9.v_' + r.key) : t('ws.pl9.none')} onClick={() => pick(r.id, r.props)}
              style={{ textAlign: 'left', padding: '6px 10px', border: '1px solid #E5E5E5', borderRadius: 6, background: r.key === frontKey ? '#E8DFC9' : '#FFFFFF', opacity: r.available ? 1 : 0.55, cursor: r.available ? 'pointer' : 'not-allowed' }}>
              {t('ws.pl9.v_' + r.key)}{r.available ? '' : ' — ' + t('ws.pl9.none')}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
