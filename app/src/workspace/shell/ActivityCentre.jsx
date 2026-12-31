// Activity centre (U11), always-on part: the status-bar bell with its badge, the toast stack the header shows and the toast recorder. The popover
// itself (ActivityList) is a lazy chunk loaded when the bell is first opened.
import React, { Suspense, lazy, useEffect, useReducer, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.ts';
import { G } from './glyphs.jsx';
import { usePanels } from './adapter.js';
import { runningOf, notesOf } from './activityFeed.ts';
import { toasts } from './toastStore.ts';
import { jobs } from './jobStore.ts';
import * as AC from '../logic/activity.js';

const Centre = lazy(() => import('./ActivityList.tsx'));
const useToasts = () => { useSyncExternalStore(toasts.subscribe, toasts.version, toasts.version); return toasts.list(); };
const useJobs = () => { useSyncExternalStore(jobs.subscribe, jobs.version, jobs.version); return jobs.list(); };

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
  useJobs(); // a levelling search or an import joins the bell the moment it starts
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
  const P = usePanels(), log = useToasts(), jl = useJobs(), dnd = P.get('activity').dnd, [, tick] = useReducer(x => x + 1, 0), [more, setMore] = React.useState(false);
  const cur = v.toast, hide = cur && dnd && !AC.isErrorToast(cur.text);
  const earlier = log.filter(t => !cur || t.text !== cur.text).filter(t => Date.now() - t.at < 8000 && !(dnd && !t.error)), fold = AC.stackFold(earlier.length, 2), prev = earlier.slice(0, fold.shown);
  const due = AC.progressToasts(jl, Date.now());
  const em = cur ? AC.errorToastModel(cur.text, toasts.extra(cur.text)) : null;
  // re-render while an earlier toast ages out and while a job waits for its 300 ms
  useEffect(() => { if (!prev.length && !jl.length) return undefined; const id = setInterval(tick, jl.length ? 150 : 1500); return () => clearInterval(id); }, [prev.length, jl.length]);
  useEffect(() => { setMore(false); }, [cur && cur.text]);
  return (
    <>
      {due.map((j, i) => (
        <div className="toast progress" key={j.id} style={{ bottom: 30 + 44 * i }} data-testid="toast-progress" role="status">
          <span>{tr('ws.act.job_' + j.kind)}{j.label ? ' \u00b7 ' + j.label : ''}{j.pct != null ? ' ' + j.pct + ' %' : '\u2026'}</span>
          {j.pct != null ? <span className="bar" aria-hidden="true"><i style={{ width: j.pct + '%' }} /></span> : null}
          {j.cancel ? <button type="button" disabled={j.stopping} data-testid="toast-progress-cancel" onClick={() => jobs.cancel(j.id)}>{j.stopping ? tr('ws.act.stopping') : tr('ws.act.cancel')}</button> : null}
        </div>
      ))}
      {cur && !hide ? (
        <div className={'toast' + (AC.isErrorToast(cur.text) ? ' error' : '')} data-testid="toast" role="status">
          <span>{cur.text}</span>
          {cur.onUndo && !cur.plain ? <button onClick={cur.onUndo} data-testid="toast-undo">{cur.actionLabel || 'Undo'}</button> : null}
          {app && app.wsOpen && /Schedule calculated|View report/.test(String(cur.text || '')) ? <button type="button" className="lnk" data-testid="toast-view-report" onClick={() => app.wsOpen('F10')}>View report</button> : null}
          {cur.onReplay ? <button type="button" onClick={cur.onReplay} data-testid="toast-replay" title={tr('shell.level_replay_tip')}>{tr('shell.level_replay')}</button> : null}
          {em && em.details ? <button type="button" data-testid="toast-details" aria-expanded={more ? 'true' : 'false'} onClick={() => setMore(m => !m)}>{tr('ws.act.details')}</button> : null}
          {em && em.canRetry ? <button type="button" data-testid="toast-retry" onClick={() => { const x = toasts.extra(cur.text); cur.onClose(); x.retry(); }}>{tr('ws.act.retry')}</button> : null}
          {cur.plain ? null : <button type="button" className="lnk" data-testid="toast-centre" title={tr('ws.act.title')} onClick={() => app.setState({ menu: 'activity' })}>{tr('ws.act.title')}</button>}
          {cur.plain ? null : <button onClick={cur.onClose} className="x" aria-label="Dismiss">{'\u00d7'}</button>}
          {more && em.details ? <pre className="det" data-testid="toast-details-text">{em.details}</pre> : null}
        </div>
      ) : null}
      {cur && !hide ? prev.map((t, i) => <div className={'toast prev' + (t.error ? ' error' : '')} key={t.id} style={{ bottom: 72 + 46 * (i + 1) }} data-testid="toast-prev"><span>{t.text}</span></div>) : null}
      {cur && !hide && fold.more ? <button type="button" className="toast prev lnk" style={{ bottom: 72 + 46 * (fold.shown + 1) }} data-testid="toast-more" onClick={() => app.setState({ menu: 'activity' })}>{tr('ws.act.more_in_centre', { n: fold.more })}</button> : null}
    </>
  );
}
