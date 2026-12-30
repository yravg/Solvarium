// The activity centre popover (U11): save state strip, running jobs, finished jobs, notifications.
import React, { useEffect, useReducer, useState, useSyncExternalStore } from 'react';
import { tr } from '../../i18n/index.ts';
import { G as RawG } from './glyphs.jsx';
import { usePanels, unsavedEdits } from './adapter.js';
import { runningOf, notesOf, cancelJob } from './activityFeed.ts';
import type { RunningJobLike } from './activityFeed.ts';
import { stamp } from './bits.tsx';
import { toasts } from './toastStore.ts';
import { jobs } from './jobStore.ts';
import * as AC from '../logic/activity.js';

const G = RawG as unknown as (props: { n: string; s?: number; cls?: string; style?: any }) => React.ReactElement | null;

export interface ActivityCentreProps {
  app: any;
  v: unknown;
}

const hhmm = (ms: number | string | null | undefined): string => (ms ? stamp(ms).slice(11) : '');
const useToasts = () => { useSyncExternalStore(toasts.subscribe, toasts.version, toasts.version); return toasts.list(); };

function link(app: any, P: any, l: { kind: string }): void {
  const view = app.state.tab;
  if (l.kind === 'problems') { P.patchView('bottom', view, { tab: 'problems' }); P.patch('bottom', { open: true }); }
  else if (l.kind === 'agent') { P.patchView('insp', view, { tab: 'agent' }); P.patch('insp', { open: true, folded: false }); }
  else app.setState({ tab: l.kind });
  app.setState({ menu: null });
}

export default function Centre({ app, v }: ActivityCentreProps) {
  const P = usePanels(), act = P.get('activity'), pref = app.wsApi().prefs('U11'), log = useToasts();
  const [, tick] = useReducer((x: number) => x + 1, 0);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set(pref.get('dismissed', [])));
  useEffect(() => (app._spDragJob ? app._spDragJob.subscribe(tick) : undefined), [app._spDragJob]);
  useEffect(() => jobs.subscribe(tick), []);
  const running = runningOf(app), notes = notesOf(app, dismissed);
  const done = AC.doneItems(app.state.updates, { clearedAt: act.clearedAt, canUndo: !!app._undo }) as Array<{ id: string; title: string; detail: string; at: number; undo?: boolean; report?: boolean }>;
  const a = app.projActive ? app.projActive() : null;
  const [bak, setBak] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    import('../logic/versions.ts').then((m) => {
      const l = m.listBackups(localStorage, a ? a.project.id : null);
      if (on) setBak(l.length ? l[0].at : null);
    }).catch(() => {});
    return () => { on = false; };
  }, [a && a.cutoff && a.cutoff.id, app.state.editRev, (app.state.updates || []).length]);
  const sv = AC.saveState({ unsaved: unsavedEdits(app), updates: app.state.updates, canSave: !!a, autosave: app._auto, lastBackup: bak as any });
  const dismiss = (ids: string[]): void => { const next = new Set([...dismissed, ...ids]); setDismissed(next); pref.set('dismissed', [...next].slice(-60)); };
  const cancel = (j: RunningJobLike): void => cancelJob(app, v, j);
  const report = (): void => { P.patchView('bottom', app.state.tab, { tab: 'report' }); P.patch('bottom', { open: true }); app.setState({ menu: null }); };
  return (
    <div className="ws-act" role="dialog" aria-label={tr('ws.act.title')} data-testid="act-centre" onPointerDown={(e) => e.stopPropagation()}>
      <div className="hd">
        <b>{tr('ws.act.title')}</b>
        <label className="dnd" title={tr('ws.act.dnd_title')}><input type="checkbox" checked={act.dnd} data-testid="act-dnd" onChange={(e) => P.patch('activity', { dnd: e.target.checked })} />{tr('ws.act.dnd')}</label>
        <button type="button" className="btn sm ghost" data-testid="act-clear" onClick={() => { P.patch('activity', { clearedAt: Date.now() }); dismiss(notes.map((n) => n.id)); toasts.clear(); }}>{tr('ws.act.clear')}</button>
        <button type="button" className="ib" aria-label={tr('ws.nav.close')} title={tr('ws.nav.close')} data-testid="act-close" onClick={() => app.setState({ menu: null })}><G n="close" s={14} /></button>
      </div>
      <div className={'save ' + sv.state} data-testid="act-save">
        <span className="it" data-testid="act-save-unsaved"><i className={'dot' + (sv.unsaved ? ' dirty' : '')} />{sv.unsaved ? tr('ws.act.unsaved', { n: sv.unsaved }) : tr('ws.act.clean')}</span>
        <span className="it">{sv.lastSaved ? tr('ws.act.saved_at', { t: hhmm(sv.lastSaved) }) : tr('ws.act.not_saved')}</span>
        <span className="it" data-testid="act-save-auto" title={tr('ws.act.autosave_every', { s: AC.AUTOSAVE_S })}>{sv.lastAuto ? tr('ws.act.autosaved', { t: hhmm(sv.lastAuto) }) : tr('ws.act.autosave_next')} {'\u00b7'} {tr('ws.act.autosave_every', { s: AC.AUTOSAVE_S })}</span>
        <span className="it" data-testid="act-save-backup">{sv.lastBackup ? tr('ws.act.backup_at', { t: hhmm(sv.lastBackup) }) : tr('ws.act.no_backup')}</span>
        {sv.lastExport ? <span className="it">{tr('ws.act.export_at', { t: hhmm(sv.lastExport) })}</span> : null}
        <button type="button" className="btn sm primary" disabled={!sv.canSave} data-testid="act-save-now" title={sv.canSave ? '' : tr('ws.act.save_why')} onClick={() => a && app.projSaveVersion(a.cutoff.id)}>{tr('ws.act.save_now')}</button>
      </div>
      <div className="sec"><div className="sh">{tr('ws.act.running')}<span>{running.length}</span></div>
        {!running.length ? <div className="empty" data-testid="act-running-empty">{tr('ws.act.none_running')}</div> : null}
        {running.map((j) => (
          <div className="job" key={j.id} data-testid={'act-job-' + j.id}>
            <div className="l1"><b>{tr('ws.act.job_' + j.kind)}</b><span className="m">{j.total ? j.done.toLocaleString('en-GB') + ' / ' + j.total.toLocaleString('en-GB') : j.done ? j.done.toLocaleString('en-GB') : ''}{j.detail ? ' · ' + j.detail : ''}</span>
              {j.cancel || j.pause ? <button type="button" className="btn sm" data-testid={'act-cancel-' + j.id} disabled={j.stopping} title={j.keepsPartial ? tr('ws.act.cancel_keeps') : ''} onClick={() => cancel(j)}>{j.pause ? tr('ws.act.pause') : j.stopping ? tr('ws.act.stopping') : tr('ws.act.cancel')}</button> : null}</div>
            {j.pct != null ? <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={j.pct} data-testid={'act-bar-' + j.id}><i style={{ width: j.pct + '%' }} /><span>{j.pct}%</span></div> : <div className="bar ind" />}
          </div>
        ))}
      </div>
      <div className="sec"><div className="sh">{tr('ws.act.done')}<span>{done.length}</span></div>
        {!done.length ? <div className="empty">{tr('ws.act.none_done')}</div> : null}
        {done.slice(0, 6).map((d) => (
          <div className="item" key={d.id} data-testid="act-done"><div className="tx"><b>{d.title}</b><span>{d.detail}</span></div><time>{hhmm(d.at)}</time>
            {d.undo ? <button type="button" className="btn sm" data-testid="act-undo" onClick={() => app.undo()}>{tr('ws.bp.undo')}</button> : null}
            {d.report ? <button type="button" className="btn sm ghost" data-testid="act-report" onClick={report}>{tr('ws.act.open_report')}</button> : null}</div>
        ))}
      </div>
      <div className="sec"><div className="sh">{tr('ws.act.notifications')}<span>{notes.length}</span></div>
        {!notes.length ? <div className="empty" data-testid="act-notes-empty">{tr('ws.act.none_notes')}</div> : null}
        {notes.map((n) => (
          <div className={'item n ' + n.sev} key={n.id} data-testid={'act-note-' + n.key}>
            <div className="tx"><b>{tr('ws.act.n_' + n.key, { n: n.n, over: n.over, summary: n.summary, title: n.title })}</b>{n.detail ? <span>{n.detail}</span> : null}</div>
            {n.key === 'proposal' && n.msgT != null ? (
              <span className="acts"><button type="button" className="btn sm primary" data-testid="act-proposal-accept" onClick={() => { app.agentDecide(n.msgT, true); app.setState({ menu: null }); }}>{tr('ws.act.accept')}</button>
                <button type="button" className="btn sm" data-testid="act-proposal-reject" onClick={() => app.agentDecide(n.msgT, false)}>{tr('ws.act.reject')}</button></span>
            ) : null}
            <button type="button" className="btn sm" data-testid={'act-open-' + n.key} onClick={() => link(app, P, n.link)}>{tr('ws.act.open')}</button>
            <button type="button" className="ib" aria-label={tr('ws.act.dismiss')} title={tr('ws.act.dismiss')} onClick={() => dismiss([n.id])}><G n="close" s={12} /></button>
          </div>
        ))}
        {log.slice(0, 4).map((t) => <div className={'item msg' + (t.error ? ' error' : '')} key={t.id} data-testid="act-msg"><div className="tx"><span>{t.text}</span></div><time>{hhmm(t.at)}</time></div>)}
      </div>
      <div className="foot" data-testid="act-foot"><span>{tr('ws.act.footer')}</span><span style={{ flex: 1 }} />
        <button type="button" className="btn sm ghost" data-testid="act-notify-settings" onClick={() => { app.setState({ menu: null }); if (app.wsFeature('F74')) app.wsOpen('F74', { tab: 'notify' }); else P.patch('activity', { dnd: !act.dnd }); }}>{tr('ws.act.notify_settings')}</button></div>
    </div>
  );
}
