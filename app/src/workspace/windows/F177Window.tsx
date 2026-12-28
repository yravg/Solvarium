// F177 Community moderation (admins; the server checks again): reported posts first with who reported and why, then every post, each with
// Hide / Show again, Lock / Unlock, Move to a channel, Merge as duplicate of another post and Set status (client.moderate, PRD 7.4).
import React, { useEffect, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { useT, useCommunity, errText, StatusChip as RawStatusChip, ModeBanner as RawModeBanner, useCmLook, lookProps } from './CommunityKit.jsx';
import { CHANNEL_IDS, STATUSES, ck } from '../../community/channels.js';
import { seedPosts } from '../../community/seed.js';

const StatusChip = RawStatusChip as unknown as (props: { status?: string | null; t: (k: string, v?: Record<string, unknown>) => string }) => ReactElement | null;
const ModeBanner = RawModeBanner as unknown as (props: { mode: string; t: (k: string, v?: Record<string, unknown>) => string }) => ReactElement | null;

interface CommunityPost {
  id: string;
  title: string;
  channel: string;
  status?: string | null;
  hidden?: boolean;
  locked?: boolean;
}

interface CommunityReport {
  postId: string;
  by: string;
  reason: string;
}

interface ModRowProps {
  p: CommunityPost;
  posts: CommunityPost[];
  t: (k: string, v?: Record<string, unknown>) => string;
  act: (p: CommunityPost, action: string, args?: Record<string, unknown>) => void;
  report?: CommunityReport;
}

function Row({ p, posts, t, act, report }: ModRowProps) {
  const [move, setMove] = useState<string>(p.channel);
  const [into, setInto] = useState<string>('');
  const others = posts.filter((x) => x.id !== p.id && !x.hidden);
  return (
    <li className="cm-modrow" data-testid={'cm-mod-' + p.id}>
      <div className="cm-row"><b className="cm-grow">{p.title}</b><span className="cm-chip type">{t('ch_' + ck(p.channel))}</span><StatusChip status={p.status} t={t} />
        {p.hidden ? <span className="cm-chip hidden">{t('hidden_chip')}</span> : null}{p.locked ? <span className="cm-chip">{t('locked')}</span> : null}</div>
      {report ? <p className="cm-muted">{t('reported_by', { by: report.by, reason: report.reason })}</p> : null}
      <div className="cm-row" role="group" aria-label={t('mod_actions', { title: p.title })}>
        <button type="button" className="cm-btn" onClick={() => act(p, p.hidden ? 'unhide' : 'hide')} data-testid={'cm-hide-' + p.id}>{p.hidden ? t('a_unhide') : t('a_hide')}</button>
        <button type="button" className="cm-btn" onClick={() => act(p, p.locked ? 'unlock' : 'lock')} data-testid={'cm-lock-' + p.id}>{p.locked ? t('a_unlock') : t('a_lock')}</button>
        <label className="cm-row"><span className="cm-vh">{t('move_to')}</span>
          <select value={move} onChange={(e: ChangeEvent<HTMLSelectElement>) => setMove(e.target.value)} aria-label={t('move_to')}>{(CHANNEL_IDS as string[]).filter((c) => c !== 'all').map((c) => <option key={c} value={c}>{t('ch_' + ck(c))}</option>)}</select></label>
        <button type="button" className="cm-btn" disabled={move === p.channel} onClick={() => act(p, 'move', { channel: move })}>{t('a_move')}</button>
        <label className="cm-row"><span className="cm-vh">{t('merge_into')}</span>
          <select value={into} onChange={(e: ChangeEvent<HTMLSelectElement>) => setInto(e.target.value)} aria-label={t('merge_into')}><option value="">{t('merge_into')}</option>{others.map((x) => <option key={x.id} value={x.id}>{x.title.slice(0, 60)}</option>)}</select></label>
        <button type="button" className="cm-btn" disabled={!into} onClick={() => act(p, 'merge', { into })}>{t('a_merge')}</button>
        <label className="cm-row"><span className="cm-vh">{t('a_status')}</span>
          <select value={p.status || ''} onChange={(e: ChangeEvent<HTMLSelectElement>) => act(p, 'status', { status: e.target.value || null })} aria-label={t('a_status')}>
            <option value="">{t('st_none')}</option>{(STATUSES as string[]).map((s) => <option key={s} value={s}>{t('st_' + s)}</option>)}
          </select></label>
      </div>
    </li>
  );
}

// a hidden post leaves the server's list; the moderator keeps it on screen to Show it again
const keepHidden = (ps: CommunityPost[], prev: CommunityPost[] | null): CommunityPost[] => {
  const m = new Map<string, CommunityPost>(ps.map((p) => [p.id, p]));
  for (const p of prev || []) if (p.hidden && !m.has(p.id)) m.set(p.id, p);
  return [...m.values()];
};

export interface F177WindowProps {
  api: unknown;
}

export default function F177Window({ api }: F177WindowProps) {
  const [cmLook] = useCmLook();
  const t = useT(api) as (k: string, v?: Record<string, unknown>) => string;
  const { client, mode, rev } = useCommunity() as {
    client: {
      list: (q: Record<string, unknown>) => Promise<{ posts: CommunityPost[] }>;
      reports: () => Promise<CommunityReport[]>;
      moderate: (id: string, action: string, args?: Record<string, unknown>) => Promise<{ post?: CommunityPost } | null>;
    };
    mode: string;
    rev: unknown;
  };
  const [posts, setPosts] = useState<CommunityPost[] | null>(null);
  const [reports, setReports] = useState<CommunityReport[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    // moderators see hidden posts too: the server lists them for an admin; offline the seeded copy shows them
    (mode === 'server' ? client.list({}).then((d) => d.posts) : Promise.resolve(seedPosts() as CommunityPost[])).then((ps) => { if (live) setPosts((prev) => keepHidden(ps, prev)); }, (e: unknown) => { if (live) setMsg(errText(e, t)); });
    client.reports().then((r) => { if (live) setReports(r); }, () => {});
    return () => { live = false; };
  }, [client, rev, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = (p: CommunityPost, action: string, args?: Record<string, unknown>) => client.moderate(p.id, action, args).then((r) => {
    setPosts((prev) => (prev || []).map((x) => (x.id === p.id && r && r.post ? r.post : x)));
    setMsg(t('mod_done', { action: t('a_' + action), title: p.title }));
  }, (e: unknown) => setMsg(t('mod_failed', { msg: errText(e, t) })));
  const byPost = new Map<string, CommunityReport>(reports.map((r) => [r.postId, r]));
  const list = posts || [];
  const reported = list.filter((p) => byPost.has(p.id));
  const rest = list.filter((p) => !byPost.has(p.id));
  return (
    <div className="cm" {...(lookProps(cmLook) as Record<string, unknown>)} data-testid="cm-modwin">
      <div className="cm-mod">
        <div><h1>{t('mod_h')}</h1><p className="cm-muted">{t('mod_lead')}</p></div>
        <ModeBanner mode={mode} t={t} />
        {mode !== 'server' ? <p className="cm-muted">{t('mod_offline')}</p> : null}
        {msg ? <p className="cm-banner" role="status" data-testid="cm-mod-msg">{msg}</p> : null}
        <h2>{t('reports_h')}</h2>
        {reported.length ? <ul className="cm-list">{reported.map((p) => <Row key={p.id} p={p} posts={list} t={t} act={act} report={byPost.get(p.id)} />)}</ul> : <p className="cm-muted">{t('mod_none')}</p>}
        <h2>{t('all_h')}</h2>
        <ul className="cm-list">{rest.map((p) => <Row key={p.id} p={p} posts={list} t={t} act={act} />)}</ul>
      </div>
    </div>
  );
}
