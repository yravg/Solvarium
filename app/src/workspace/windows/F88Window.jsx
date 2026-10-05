// F88 Workspace panes (UI-003). Right pane: pick one of the seven views; the one with a window opens docked right (it replaces the view shown there).
// Panes: close / reopen the left pane (grid + Gantt), the right pane and the agent pane. Logic: workspace/logic/rightViews.js.
import React from 'react';
import { addStrings } from '../../i18n/index.js';
import S from '../../i18n/ws/pl9.js';
import * as R from '../logic/rightViews.js';
addStrings(S);

export default function F88Window({ api }) {
  const app = api.app, t = api.t, [, tick] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    let last = [app.state.ws, app.state.panes];
    const h = setInterval(() => { const s = [app.state.ws, app.state.panes]; if (s[0] !== last[0] || s[1] !== last[1]) { last = s; tick(); } }, 200);
    return () => clearInterval(h);
  }, [app]);
  const panes = app.panesNow(), front = R.frontRight(app.state.ws), rightOn = R.rightKeys(app.state.ws).length > 0;
  const pick = (id, props) => { app.panesCloseRight(); app.wsOpen(id, props, 'dock-right'); };
  const frontWin = R.frontRightWin(app.state.ws), frontKey = R.viewOf(frontWin);
  const sw = (k, on, label) => (
    <label className="f88-sw"><input type="checkbox" data-testid={'f88-pane-' + k} checked={on} onChange={e => k === 'right' ? (e.target.checked ? pick(front || 'F72', frontWin && frontWin.props) : app.panesCloseRight()) : app.panesSet(k, e.target.checked)} /> {label}</label>
  );
  return (
    <div className="f88" style={{ padding: 12, display: 'grid', gap: 12, fontSize: 13 }}>
      <section>
        <b>{t('ws.pl9.panes')}</b>
        <div style={{ display: 'grid', gap: 4, marginTop: 6 }}>
          {sw('left', panes.left, t('ws.pl9.left'))}
          {sw('right', rightOn, t('ws.pl9.right'))}
          {sw('agent', panes.agent, t('ws.pl9.agent'))}
        </div>
      </section>
      <section>
        <b>{t('ws.pl9.views')}</b>
        <div role="listbox" aria-label={t('ws.pl9.views')} style={{ display: 'grid', gap: 4, marginTop: 6 }}>
          {R.shownRightRows(id => app.wsFeature(id)).map(r => (
            <button key={r.key} type="button" role="option" aria-selected={r.key === frontKey} disabled={!r.available} data-testid={'f88-view-' + r.key}
              title={r.available ? t('ws.pl9.v_' + r.key) : t('ws.pl9.none')} onClick={() => pick(r.id, r.props)}
              style={{ textAlign: 'left', padding: '6px 10px', border: '1px solid #E0D6C2', borderRadius: 6, background: r.key === frontKey ? '#E8DFC9' : '#FBF7EE', opacity: r.available ? 1 : 0.55, cursor: r.available ? 'pointer' : 'not-allowed' }}>
              {t('ws.pl9.v_' + r.key)}{r.available ? '' : ' — ' + t('ws.pl9.none')}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
