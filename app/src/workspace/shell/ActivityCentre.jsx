// Activity centre (U11), always-on part: the status-bar bell with its badge, the toast stack the header shows and the toast recorder. The popover
// itself (ActivityList) is a lazy chunk loaded when the bell is first opened.
import React, { Suspense, lazy, useEffect, useReducer, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels } from './adapter.js';
import { runningOf, notesOf } from './activityFeed.js';
import { toasts } from './toastStore.js';
import * as AC from '../logic/activity.js';

const Centre = lazy(() => import('./ActivityList.jsx'));
const useToasts = () => { useSyncExternalStore(toasts.subscribe, toasts.version, toasts.version); return toasts.list(); };

// The bell in the status bar: badge = running jobs + notifications + a persistent error; also records every toast.
export function ActivityBell({ app, v }) {
  const open = app.state.menu === 'activity';
  const toast = app.state.toast;
  // every toast goes through app.toastUndo: record it (also two in one event, or one muted by Do not disturb); an error stays until dismissed
  useEffect(() => {
    const orig = app.toastUndo;
    app.toastUndo = (text, ms) => { toasts.push(text); const r = orig(text, ms); if (AC.isErrorToast(text)) clearTimeout(app._toastT); return r; };
    return () => { app.toastUndo = orig; };
  }, []);
  const pref = app.wsApi().prefs('U11');
  const running = runningOf(app), notes = notesOf(app, new Set(pref.get('dismissed', [])));
  const errToast = !!(toast && AC.isErrorToast(toast));
  const n = AC.badgeCount({ running: running.length, notes: notes.length, errorToast: errToast });
  return (
    <>
      <button type="button" className={'it lnk ws-bell' + (open ? ' open' : '') + (running.length ? ' busy' : '')} data-testid="act-bell" aria-haspopup="dialog" aria-expanded={open ? 'true' : 'false'}
        title={tr('ws.act.title')} aria-label={tr('ws.act.bell', { n })} onClick={() => app.setState(s => ({ menu: s.menu === 'activity' ? null : 'activity', exportOpen: false, twOpen: false }))}>
        <G n="bell" s={13} />{n ? <b className={'bd' + (notes.some(x => x.sev === 'error') || errToast ? ' bad' : '')} data-testid="act-badge">{n}</b> : null}
        {running.length ? <span className="run" data-testid="act-running-text">{tr('ws.act.job_' + running[0].kind)}{running[0].pct != null ? ' ' + running[0].pct + '%' : ''}</span> : null}
      </button>
      {open ? <Suspense fallback={null}><Centre app={app} v={v} /></Suspense> : null}
    </>
  );
}

// Toasts in the header: the current one with Undo (testids unchanged), up to two earlier ones beneath, a link into the centre;
// Do not disturb mutes everything but errors; an error stays until dismissed.
export function ToastStack({ app, v }) {
  const P = usePanels(), log = useToasts(), dnd = P.get('activity').dnd, [, tick] = useReducer(x => x + 1, 0);
  const cur = v.toast, hide = cur && dnd && !AC.isErrorToast(cur.text);
  const prev = log.filter(t => !cur || t.text !== cur.text).filter(t => Date.now() - t.at < 8000 && !(dnd && !t.error)).slice(0, 2);
  useEffect(() => { if (!prev.length) return undefined; const id = setInterval(tick, 1500); return () => clearInterval(id); }, [prev.length]);
  return (
    <>
      {cur && !hide ? (
        <div className={'toast' + (AC.isErrorToast(cur.text) ? ' error' : '')} data-testid="toast" role="status">
          <span>{cur.text}</span>
          {cur.onUndo ? <button onClick={cur.onUndo} data-testid="toast-undo">Undo</button> : null}
          <button type="button" className="lnk" data-testid="toast-centre" title={tr('ws.act.title')} onClick={() => app.setState({ menu: 'activity' })}>{tr('ws.act.title')}</button>
          <button onClick={cur.onClose} className="x" aria-label="Dismiss">{'×'}</button>
        </div>
      ) : null}
      {cur && !hide ? prev.map((t, i) => <div className={'toast prev' + (t.error ? ' error' : '')} key={t.id} style={{ bottom: 72 + 46 * (i + 1) }} data-testid="toast-prev"><span>{t.text}</span></div>) : null}
    </>
  );
}
