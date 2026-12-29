// PLG-011: the window of an extension command (descriptor x:<key>:<command>, plugins/commands.js). Run = a dry run of the Spider script on a
// copy of the schedule; the result is a proposal (what changes, before -> after, the finish); only Accept writes it, as one undo step.
import React, { useState } from 'react';
import type { ReactElement } from 'react';
import { cmdRecordOf } from '../../plugins/commands.ts';
import { dryRun, accept } from '../../plugins/cmdRun.ts';
import { logLine } from '../logic/cmdSession.js';
import { useRev, Btn as RawBtn, Sec as RawSec, Callout as RawCallout } from './c11kit.tsx';

const Btn = RawBtn as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Sec = RawSec as unknown as (props: Record<string, unknown>) => ReactElement | null;
const Callout = RawCallout as unknown as (props: Record<string, unknown>) => ReactElement | null;

interface CommandExtMeta {
  pack: string;
  kind: string;
  author?: string;
  version: string;
  command: string;
}

interface CommandProposal {
  error?: string;
  changes: Array<{ id: string; name?: string; what: string; from: string; to: string }>;
  finish?: { before: string; after: string } | null;
  log?: unknown[];
}

export interface XCommandWindowProps {
  api: {
    t: (key: string, vars?: Record<string, unknown>) => string;
    app: { wsFeature?: (id: string) => { name: string; ext?: CommandExtMeta } | null; state?: { startDate?: string } };
    project: () => { activities: Array<{ id: string; name?: string }>; startDate?: string } | null;
    engine: () => unknown;
    role: () => string;
    toast: (msg: string) => void;
  };
  win: { id: string };
  props?: { activity?: string | null };
  close?: () => void;
}

export default function XCommandWindow({ api, win, props, close }: XCommandWindowProps) {
  useRev(api);
  const t = (k: string, v?: Record<string, unknown>) => api.t('ws.plg.' + k, v);
  const f = api.app.wsFeature ? api.app.wsFeature(win.id) : null;
  const ext = f && f.ext;
  const rec = ext ? cmdRecordOf(ext.pack) : null;
  const act = (props && props.activity) || null;
  const [prop, setProp] = useState<CommandProposal | null>(null);
  const [err, setErr] = useState<string>('');
  if (!rec || !ext || !f) return <div className="ws-failed" role="alert"><b>{t('frame_missing')}</b></div>;
  if (ext.kind !== 'spider-script') return <div className="c11" data-testid="x-cmd"><Callout kind="warn" testid="x-cmd-js">{t('cmd_js')}</Callout></div>;
  const P = api.project();
  const a = act && P ? P.activities.find((x) => x.id === act) : null;
  const label = f.name + (a ? ' (' + a.id + ')' : '');
  const run = () => {
    setErr('');
    const r = dryRun({ E: api.engine(), project: P, startDate: (api.app.state && api.app.state.startDate) || (P && P.startDate), role: api.role(), record: rec, command: ext.command, args: { activity: act } }) as CommandProposal;
    if (r.error) { setProp(null); setErr(r.error === 'js' ? t('cmd_js') : r.error); return; }
    setProp(r);
  };
  const ok = () => { const r = accept(api, prop, label) as { ok?: boolean; error?: string } | null; if (r && r.ok) { api.toast(t('cmd_done', { name: label })); close && close(); } else setErr((r && r.error) || t('cmd_refused')); };
  return (
    <div className="c11" data-testid="x-cmd">
      <div className="c11-head"><span className="c11-title">{f.name}</span><span className="c11-sub">{t('cmd_by', { author: ext.author || ext.pack, version: ext.version })}</span></div>
      <div className="c11-body">
        <Sec title={t('cmd_on')}><span data-testid="x-cmd-target">{a ? a.id + ' ' + (a.name || '') : t('cmd_whole')}</span></Sec>
        <div><Btn kind="primary" testid="x-cmd-run" onClick={run} disabled={!P}>{t('cmd_run')}</Btn> <span className="c11-note">{t('cmd_dry')}</span></div>
        {err ? <Callout kind="bad" testid="x-cmd-err">{err}</Callout> : null}
        {prop ? (prop.changes.length ? (
          <Sec title={t('cmd_prop', { n: prop.changes.length })} testid="x-cmd-prop">
            <table className="c11-tbl"><thead><tr><th>{t('cmd_act')}</th><th>{t('cmd_what')}</th><th>{t('cmd_before')}</th><th>{t('cmd_after')}</th></tr></thead>
              <tbody>{prop.changes.map((c, i) => <tr key={i} data-testid={'x-cmd-row-' + i}><td>{c.id} {c.name}</td><td>{c.what}</td><td>{c.from}</td><td>{c.to}</td></tr>)}</tbody></table>
            {prop.finish ? <div className="c11-note" data-testid="x-cmd-finish">{t('cmd_finish', { before: prop.finish.before, after: prop.finish.after })}</div> : null}
            <div><Btn kind="primary" testid="x-cmd-accept" onClick={ok} disabled={api.role() === 'viewer'}>{t('cmd_accept')}</Btn> <Btn testid="x-cmd-discard" onClick={() => setProp(null)}>{t('cmd_discard')}</Btn></div>
          </Sec>) : <Callout kind="info" testid="x-cmd-none">{t('cmd_none')}</Callout>) : null}
        {prop && prop.log && prop.log.length ? <Sec title={t('cmd_log')}><pre className="c11-code" data-testid="x-cmd-log">{prop.log.map(logLine).join('\n')}</pre></Sec> : null}
      </div>
    </div>
  );
}
