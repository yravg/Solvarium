// FEAT-21 comments on the selected activity, in the inspector's Notebooks tab.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { auditOrg } from '../../projects/auditLog.ts';
import { orgRequest, collabClient, targetOf, threads, liveChannel, scheduleKey } from '../logic/collab.ts';

export interface ActivityCommentRow {
  id: string;
  author: string;
  at?: string;
  body: string;
  mentions?: string[];
  replies?: ActivityCommentRow[];
}

export interface ActivityCommentsProps {
  app: any;
  id: string;
  client?: any;
  org?: string | null;
}

const when = (iso: string | undefined): string => String(iso || '').slice(0, 16).replace('T', ' ');

export default function ActivityComments({ app, id, client: given, org = auditOrg() }: ActivityCommentsProps) {
  const client = useMemo(() => given || (org != null ? collabClient(orgRequest(), org) : null), [given, org]);
  const schedule = scheduleKey(app), target = targetOf('activity', id), ro = app.wsApi().role() === 'viewer';
  const [rows, setRows] = useState<ActivityCommentRow[]>([]);
  const [text, setText] = useState('');
  const [parent, setParent] = useState<ActivityCommentRow | null>(null);
  const [err, setErr] = useState('');
  const cur = useRef<{ target: string }>({ target });
  cur.current = { target };
  const load = async (): Promise<void> => {
    if (!client) return;
    const r = await client.comments(schedule, cur.current.target);
    if (r.ok) { setRows(r.rows); setErr(''); } else setErr(r.error);
  };
  useEffect(() => { setRows([]); setParent(null); load(); }, [client, schedule, target]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!client || !client.streamUrl) return undefined;
    const ch = liveChannel({ url: client.streamUrl(schedule), poll: load, on: (type: string) => { if (type === 'comment') load(); } });
    return () => ch.close();
  }, [client, schedule]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!client) return <div className="ws-ins-note" data-testid="insp-com-off">{tr('ws.insp.com_off')}</div>;
  const post = async (): Promise<void> => {
    const body = text.trim();
    if (!body) return;
    const r = await client.post({ project: schedule, target, body, parentId: parent ? parent.id : undefined });
    if (r.ok) { setText(''); setParent(null); load(); } else setErr(r.error);
  };
  const remove = async (cid: string): Promise<void> => {
    const r = await client.removeComment(cid);
    if (r.ok) load(); else setErr(r.error);
  };
  const line = (c: ActivityCommentRow, reply: boolean) => (
    <div className="note" key={c.id} style={reply ? { marginLeft: 16 } : undefined} data-testid={'insp-com-' + c.id}>
      <div className="meta"><b>{c.author}</b> <time>{when(c.at)}</time>{(c.mentions || []).length ? <small> · @{c.mentions!.length}</small> : null}</div>
      <div>{c.body}</div>
      <div>
        {reply || ro ? null : <button type="button" className="btn sm ghost" onClick={() => setParent(c)} data-testid={'insp-com-reply-' + c.id}>{tr('ws.insp.com_reply')}</button>}
        <button type="button" className="btn sm ghost" onClick={() => remove(c.id)} data-testid={'insp-com-del-' + c.id}>{tr('ws.insp.com_delete')}</button>
      </div>
    </div>
  );
  return (
    <div data-testid="insp-comments">
      <div className="ws-ins-h">{tr('ws.insp.com_title', { n: rows.length })}</div>
      {err ? <div className="ws-ins-note" role="alert" data-testid="insp-com-err">{err}</div> : null}
      {(threads(rows) as Array<ActivityCommentRow & { replies: ActivityCommentRow[] }>).map((c) => <React.Fragment key={c.id}>{line(c, false)}{c.replies.map((r) => line(r, true))}</React.Fragment>)}
      {!rows.length && !err ? <div className="ws-ins-note" data-testid="insp-com-none">{tr('ws.insp.com_none')}</div> : null}
      {parent ? <div className="ws-ins-note" data-testid="insp-com-parent">{tr('ws.insp.com_replying', { a: parent.author })} <button type="button" className="btn sm ghost" onClick={() => setParent(null)}>×</button></div> : null}
      {ro ? null : (
        <>
          <textarea value={text} maxLength={4000} rows={2} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); post(); } }}
            placeholder={tr('ws.insp.com_ph')} aria-label={tr('ws.insp.com_ph')} data-testid="insp-com-input" style={{ width: '100%', boxSizing: 'border-box' }} />
          <button type="button" className="btn sm primary" disabled={!text.trim()} onClick={post} data-testid="insp-com-post">{tr('ws.insp.com_post')}</button>
        </>
      )}
    </div>
  );
}
