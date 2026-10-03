// Activity centre (U11): the status-bar bell, its badge and the popover with the save state, running jobs (progress, Cancel), finished
// jobs (Undo, Open report), notifications with deep links, Do not disturb and Clear all; plus the toast stack the header shows.
// Jobs are read from the App where they already live (Monte Carlo state, the Spider RSC drag job, the AIRL search, the updates feed),
// so no other module changes to report into it.
import React, { useEffect, useReducer, useState, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.js';
import { G } from './glyphs.jsx';
import { usePanels, overloadDays, unsavedEdits } from './adapter.js';
import { problemsOf } from './problemsFeed.js';
import { stamp } from './InspectorPanel.jsx';
import { toasts } from './toastStore.js';
import * as AC from '../logic/activity.js';
import * as PB from '../logic/problems.js';

const hhmm = (ms) => (ms ? stamp(ms).slice(11) : '');
const useToasts = () => { useSyncExternalStore(toasts.subscribe, toasts.version, toasts.version); return toasts.list(); };

function runningOf(app) {
  const st = app.state, mc = st.an && st.an.risk && st.an.risk.running ? st.an.risk.running : null;
  const dj = app._spDragJob ? app._spDragJob.get() : null;
  let workers = 0;
  try { workers = mc ? (navigator.hardwareConcurrency ? Math.min(8, navigator.hardwareConcurrency) : 4) : 0; } catch { workers = 0; }
  const opt = { running: st.anim && st.anim.phase === 'searching', paused: !(st.anim && st.anim.playing), iter: app._opt && app._opt.iter };
  return AC.runningJobs({ mc, drag: dj, opt, workers });
}

function notesOf(app, dismissed) {
  const problems = PB.counts(problemsOf(app)), msgs = (app.state.agent && app.state.agent.msgs) || [];
  const last = [...msgs].reverse().find(m => m.role === 'agent' && m.proposal);
  const upd = (app.state.updates || []).find(u => u.kind === 'import' && Date.now() - +new Date(u.when) < 120000);
  return AC.notifications({
    problems, over: overloadDays(app), proposal: last ? { status: last.proposal.status, summary: last.proposal.summary } : null, dismissed,
    imports: upd ? [{ id: String(upd.t), title: upd.title, detail: upd.detail }] : [], stale: !!(app.agentSpiderStale && app.agentSpiderStale()),
  });
}

function link(app, P, l) {
  const view = app.state.tab;
  if (l.kind === 'problems') { P.patchView('bottom', view, { tab: 'problems' }); P.patch('bottom', { open: true }); }
  else if (l.kind === 'agent') { P.patchView('insp', view, { tab: 'agent' }); P.patch('insp', { open: true, folded: false }); }
  else app.setState({ tab: l.kind });
  app.setState({ menu: null });
}

function Centre({ app, v }) {
  const P = usePanels(), act = P.get('activity'), pref = app.wsApi().prefs('U11'), log = useToasts();
  const [, tick] = useReducer(x => x + 1, 0);
  const [dismissed, setDismissed] = useState(() => new Set(pref.get('dismissed', [])));
  useEffect(() => (app._spDragJob ? app._spDragJob.subscribe(tick) : undefined), [app._spDragJob]);
  const running = runningOf(app), notes = notesOf(app, dismissed);
  const done = AC.doneItems(app.state.updates, { clearedAt: act.clearedAt, canUndo: !!app._undo });
  const a = app.projActive ? app.projActive() : null;
  const sv = AC.saveState({ unsaved: unsavedEdits(app), updates: app.state.updates, canSave: !!a });
  const dismiss = (ids) => { const next = new Set([...dismissed, ...ids]); setDismissed(next); pref.set('dismissed', [...next].slice(-60)); };
  const cancel = (j) => {
    if (j.id === 'mc') import('../../views/analysis/risk/common.jsx').then(m => m.cancelRun(app.analysisCtx(v)));
    else if (j.id === 'drag') app.spiderRscDragCancel();
    else if (j.id === 'opt') app.runOptimize();
  };
  const report = () => { P.patchView('bottom', app.state.tab, { tab: 'report' }); P.patch('bottom', { open: true }); app.setState({ menu: null }); };
  return (
    <div className="ws-act" role="dialog" aria-label={tr('ws.act.title')} data-testid="act-centre" onPointerDown={e => e.stopPropagation()}>
      <div className="hd">
        <b>{tr('ws.act.title')}</b>
        <label className="dnd" title={tr('ws.act.dnd_title')}><input type="checkbox" checked={act.dnd} data-testid="act-dnd" onChange={e => P.patch('activity', { dnd: e.target.checked })} />{tr('ws.act.dnd')}</label>
        <button type="button" className="btn sm ghost" data-testid="act-clear" onClick={() => { P.patch('activity', { clearedAt: Date.now() }); dismiss(notes.map(n => n.id)); toasts.clear(); }}>{tr('ws.act.clear')}</button>
        <button type="button" className="ib" aria-label={tr('ws.nav.close')} title={tr('ws.nav.close')} data-testid="act-close" onClick={() => app.setState({ menu: null })}><G n="close" s={14} /></button>
      </div>
      <div className={'save ' + sv.state} data-testid="act-save">
        <span className="it" data-testid="act-save-unsaved"><i className={'dot' + (sv.unsaved ? ' dirty' : '')} />{sv.unsaved ? tr('ws.act.unsaved', { n: sv.unsaved }) : tr('ws.act.clean')}</span>
        <span className="it">{sv.lastSaved ? tr('ws.act.saved_at', { t: hhmm(sv.lastSaved) }) : tr('ws.act.not_saved')}</span>
        {sv.lastExport ? <span className="it">{tr('ws.act.export_at', { t: hhmm(sv.lastExport) })}</span> : null}
        <button type="button" className="btn sm primary" disabled={!sv.canSave} data-testid="act-save-now" title={sv.canSave ? '' : tr('ws.act.save_why')} onClick={() => a && app.projSaveVersion(a.cutoff.id)}>{tr('ws.act.save_now')}</button>
        <div className="note">{tr('ws.act.autosave_note')}</div>
      </div>
      <div className="sec"><div className="sh">{tr('ws.act.running')}<span>{running.length}</span></div>
        {!running.length ? <div className="empty" data-testid="act-running-empty">{tr('ws.act.none_running')}</div> : null}
        {running.map(j => (
          <div className="job" key={j.id} data-testid={'act-job-' + j.id}>
            <div className="l1"><b>{tr('ws.act.job_' + j.kind)}</b><span className="m">{j.total ? j.done.toLocaleString('en-GB') + ' / ' + j.total.toLocaleString('en-GB') : j.done ? j.done.toLocaleString('en-GB') : ''}{j.detail ? ' · ' + j.detail : ''}</span>
              {j.cancel || j.pause ? <button type="button" className="btn sm" data-testid={'act-cancel-' + j.id} disabled={j.stopping} title={j.keepsPartial ? tr('ws.act.cancel_keeps') : ''} onClick={() => cancel(j)}>{j.pause ? tr('ws.act.pause') : j.stopping ? tr('ws.act.stopping') : tr('ws.act.cancel')}</button> : null}</div>
            {j.pct != null ? <div className="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={j.pct} data-testid={'act-bar-' + j.id}><i style={{ width: j.pct + '%' }} /><span>{j.pct}%</span></div> : <div className="bar ind" />}
          </div>
        ))}
      </div>
      <div className="sec"><div className="sh">{tr('ws.act.done')}<span>{done.length}</span></div>
        {!done.length ? <div className="empty">{tr('ws.act.none_done')}</div> : null}
        {done.slice(0, 6).map(d => (
          <div className="item" key={d.id} data-testid="act-done"><div className="tx"><b>{d.title}</b><span>{d.detail}</span></div><time>{hhmm(d.at)}</time>
            {d.undo ? <button type="button" className="btn sm" data-testid="act-undo" onClick={() => app.undo()}>{tr('ws.bp.undo')}</button> : null}
            {d.report ? <button type="button" className="btn sm ghost" data-testid="act-report" onClick={report}>{tr('ws.act.open_report')}</button> : null}</div>
        ))}
      </div>
      <div className="sec"><div className="sh">{tr('ws.act.notifications')}<span>{notes.length}</span></div>
        {!notes.length ? <div className="empty" data-testid="act-notes-empty">{tr('ws.act.none_notes')}</div> : null}
        {notes.map(n => (
          <div className={'item n ' + n.sev} key={n.id} data-testid={'act-note-' + n.key}>
            <div className="tx"><b>{tr('ws.act.n_' + n.key, { n: n.n, over: n.over, summary: n.summary, title: n.title })}</b>{n.detail ? <span>{n.detail}</span> : null}</div>
            <button type="button" className="btn sm" data-testid={'act-open-' + n.key} onClick={() => link(app, P, n.link)}>{tr('ws.act.open')}</button>
            <button type="button" className="ib" aria-label={tr('ws.act.dismiss')} title={tr('ws.act.dismiss')} onClick={() => dismiss([n.id])}><G n="close" s={12} /></button>
          </div>
        ))}
        {log.slice(0, 4).map(t => <div className={'item msg' + (t.error ? ' error' : '')} key={t.id} data-testid="act-msg"><div className="tx"><span>{t.text}</span></div><time>{hhmm(t.at)}</time></div>)}
      </div>
    </div>
  );
}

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
      {open ? <Centre app={app} v={v} /> : null}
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
