// A helpful empty state (U12 SP-UX-12-03): instead of a blank panel, say what is missing and offer the next action. Any screen adopts it:
//     import EmptyState from '../EmptyState.jsx';   <EmptyState kind="resources" app={app} />
// kind: 'resources' (Add resource, Import), 'baseline' (Set baseline), 'risks' (Run Monte Carlo); or pass title, body and actions yourself.
// Strings are ws.dc.es_<kind>_*. The look is the `.w3 .empty` rule of windows/w3win.css (a window that adopts it wraps itself in `.w3`).
import React from 'react';
import { tr } from '../i18n/index.js';

// What each action of a kind does (the App instance is duck-typed).
export const ES_ACTIONS = {
  resources: [
    { id: 'add', run: (app) => { if (app.wsFeature && app.wsFeature('F17')) app.wsOpen('F17'); else app.setState({ tab: 'data' }); } },
    { id: 'import', run: (app) => { if (app.smFileRef && app.smFileRef.current) app.smFileRef.current.click(); } },
  ],
  baseline: [{ id: 'set', run: (app) => { app.setChangeBaselineNow(); } }],
  risks: [{ id: 'mc', run: (app) => { app.setState({ tab: 'risk' }); } }],
};

export default function EmptyState({ kind, app, title, body, actions }) {
  const acts = actions || (ES_ACTIONS[kind] || []).map(a => ({ id: a.id, label: tr('ws.dc.es_' + kind + '_' + a.id), onClick: () => a.run(app) }));
  const key = kind || 'custom';
  return (
    <div className="empty" role="status" data-testid={'es-' + key}>
      <b>{title || tr('ws.dc.es_' + kind + '_title')}</b>
      <span>{body || tr('ws.dc.es_' + kind + '_body')}</span>
      <div>{acts.map(a => <button type="button" key={a.id || a.label} className="btn sm" data-testid={'es-' + key + '-' + (a.id || a.label)} onClick={a.onClick}>{a.label}</button>)}</div>
    </div>
  );
}
