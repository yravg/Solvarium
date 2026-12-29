// F74, the parts added by the collaboration wave (same chunk as F74Window):
//   Groups  the user group editor of the project's organisation (COL-002): add / remove a group, its members, its grants per WBS node and field group.
//   Team    the organisation on the SchedMate server (logic/collab.js): who has the schedule open now and a notice when the stored version was saved
//           again (COL-001), access requests an owner approves or refuses and the form that asks for access (COL-004), comments on the schedule,
//           an activity or an agent chat with replies and delete (COL-006). Signed out, only the ask form works: the rest needs a membership.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/pl3c.json' with { type: 'json' };
import { auditOrg, auditUser } from '../../projects/auditLog.ts';
import { useRole } from '../../projects/role.ts';
import * as AC from '../logic/access.js';
import { mainTree } from '../logic/structures.js';
import { orgRequest, collabClient, targetOf, threads, liveChannel, savedByOther, phaseInfo, oldServerRefusal, commentCounts, commentStamp, hereChip } from '../logic/collab.ts';
import { Chip, Btn, Sec, Row, Lab, Check } from './c11kit.tsx';
import type { WinApi, WinWindowProps } from './winApi.ts';
addStrings(strings);

const POLL_MS = 20000;
// G-06: the mock's small mono capitals over a field (Comment on, Phase, Comment); colours and fonts come from the c11 variables
const capStyle = { fontFamily: 'var(--font-mono, monospace)', fontSize: 10, letterSpacing: '.08em', textTransform: 'uppercase', fontWeight: 400 };
const Cap = ({ label, children }: any) => <label className="c11-lab"><span style={capStyle}>{label}</span>{children}</label>;
const card = { border: '1px solid var(--l)', borderRadius: 8, padding: '8px 12px', background: 'var(--card)', margin: '6px 0' };
const when = (iso: any) => String(iso || '').slice(0, 16).replace('T', ' ');
const slug = (s: any) => String(s).trim().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);

export function Groups({ api, org, actorId, save, nodes }: any) {
  const p = (k: any, v?: any) => api.t('ws.pl3c.' + k, v), c = (k: any, v?: any) => api.t('ws.c11.' + k, v);
  const [name, setName] = React.useState(''), [node, setNode] = React.useState('*');
  const groups = org.groups || [];
  const grantOf = (gid: any, group?: any) => (org.grants.find((x: any) => x.user === gid && x.node === node && x.group === group) || {}).level || '';
  const setLevel = (gid: any, group?: any, level?: any) => save(level ? AC.setGrant(org, { user: gid, node, group, level }, actorId) : AC.clearGrant(org, { user: gid, node, group }, actorId), c('f74_l_grant'));
  const member = (g: any, uid?: any, on?: any) => save(AC.setGroup(org, { ...g, members: on ? [...g.members, uid] : g.members.filter((m: any) => m !== uid) }, actorId), p('l_group'));
  return (
    <Sec title={p('groups')} testid="f74-groups" right={<label className="c11-lab" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><span>{c('f74_node')}</span>
      <select value={node} onChange={(e: any) => setNode(e.target.value)} data-testid="f74-group-node"><option value="*">{c('f74_all_nodes')}</option>{nodes.map((n: any) => <option key={n} value={n}>{n}</option>)}</select></label>}>
      <div className="c11-note">{p('groups_note')}</div>
      <Row><Lab label={p('group_name')}><input type="text" value={name} onChange={(e: any) => setName(e.target.value)} data-testid="f74-group-name" /></Lab>
        <Btn kind="primary" disabled={!slug(name)} onClick={() => { if (save(AC.setGroup(org, { id: 'g:' + slug(name), name: name.trim(), members: [] }, actorId), p('l_group'))) setName(''); }} testid="f74-group-add">{p('group_add')}</Btn></Row>
      {groups.map((g: any) => (
        <div key={g.id} className="c11-kpi" style={{ margin: '6px 0' }} data-testid={'f74-group-' + g.id}>
          <Row><b>{g.name}</b><span className="c11-mono">{g.id}</span><span className="c11-grow" />
            <Btn onClick={() => save(AC.removeGroup(org, g.id, actorId), p('l_group'))} testid={'f74-group-remove-' + g.id}>{p('group_remove')}</Btn></Row>
          <Row>{org.users.map((u: any) => <Check key={u.id} checked={g.members.includes(u.id)} onChange={(v: any) => member(g, u.id, v)} label={u.name} testid={'f74-group-' + g.id + '-' + u.id} />)}</Row>
          <Row>{AC.GROUPS.map((fg: any) => (
            <Lab key={fg} label={c('f74_g_' + fg)}><select value={grantOf(g.id, fg)} onChange={(e: any) => setLevel(g.id, fg, e.target.value)} data-testid={'f74-group-' + g.id + '-lv-' + fg}>
              <option value="">-</option>{AC.LEVELS.map((l: any) => <option key={l} value={l}>{c('f74_lv_' + l)}</option>)}</select></Lab>))}</Row>
        </div>))}
    </Sec>
  );
}

// COL-001: the saves that wait because the planner and a colleague changed the same field (projects/live.js, remoteStorage.js conflicts()).
// ponytail: the field is named by its path in the record (rows/A2/dur); a column label per path if planners ask for it.
function Conflicts({ api }: any) {
  const p = (k: any, v?: any) => api.t('ws.pl3c.' + k, v), live = api.app._live, open = live ? live.conflicts() : [];
  const [picks, setPicks] = React.useState({}), [, redo] = React.useState(0);
  if (!open.length) return null;
  const val = (v: any) => (v == null || v.gone ? p('conf_gone') : typeof v === 'object' ? v.name || JSON.stringify(v) : String(v));
  return (
    <Sec title={p('conf_title')} testid="f74-conflicts">
      <div className="c11-note" role="alert">{p('conf_note')}</div>
      {open.map((o: any) => { const id = (c: any) => o.key + '|' + c.path; return (
        <div key={o.key} className="c11-kpi" style={{ margin: '6px 0' }}>
          {o.conflicts.map((c: any) => (
            <fieldset key={c.path} style={{ border: 0, padding: 0, margin: '4px 0' }}><legend><b>{c.path}</b> <span className="c11-note">{p('conf_was', { v: val(c.base) })}</span></legend>
              {['mine', 'theirs'].map((w: any) => <label key={w} style={{ marginRight: 12 }}><input type="radio" name={id(c)} checked={(picks as any)[id(c)] === w} onChange={() => setPicks((s: any) => ({ ...s, [id(c)]: w }))} data-testid={'f74-conf-' + w} /> {p('conf_' + w, { v: val(c[w]) })}</label>)}
            </fieldset>))}
          <Btn kind="primary" disabled={o.conflicts.some((c: any) => !(picks as any)[id(c)])} testid="f74-conf-apply"
            onClick={() => live.resolve(o.key, Object.fromEntries(o.conflicts.map((c: any) => [c.path, (picks as any)[id(c)]]))).then(() => redo((n: any) => n + 1))}>{p('conf_apply')}</Btn>
        </div>); })}
    </Sec>
  );
}

export function Team({ api, client: given, org = auditOrg(), init }: any) {
  const p = (k: any, v?: any) => api.t('ws.pl3c.' + k, v), role = useRole();
  const client = React.useMemo(() => given || collabClient(orgRequest(), org), [given, org]);
  const active = api.app.projActive ? api.app.projActive() : null;
  const schedule = (active && active.project.code) || api.project().name || 'schedule';
  const acts = api.project().activities || [], chats = api.app.sessions ? api.app.sessions.list() : [];
  const [msg, setMsg] = React.useState<any>(null), [postErr, setPostErr] = React.useState<any>(null); // G-06: the older-server refusal shows inside the form, not in the top chip
  const [reqs, setReqs] = React.useState<any[]>([]), [grant, setGrant] = React.useState({});
  const [kind, setKind] = React.useState(init && init.kind === 'phase' && init.phase ? 'phase' : 'schedule'), [actId, setActId] = React.useState(''), [chatId, setChatId] = React.useState(''), [phaseId, setPhaseId] = React.useState(init && init.phase ? String(init.phase) : ''); // G-06: the Gantt phase row opens its own thread
  const phases = React.useMemo(() => mainTree(api.project()).nodes, [api.project()]); // GRP-004: the chat of a phase = the WBS node code
  const [counts, setCounts] = React.useState({}), cpm = api.cpm ? api.cpm() : null;
  const [rows, setRows] = React.useState<any[]>([]), [text, setText] = React.useState(''), [parent, setParent] = React.useState<any>(null);
  const [present, setPresent] = React.useState<any[]>([]), [changed, setChanged] = React.useState<any>(null), [live, setLive] = React.useState(false);
  const [askOrg, setAskOrg] = React.useState(''), [askRole, setAskRole] = React.useState('viewer'), [askNote, setAskNote] = React.useState('');
  const ref = kind === 'activity' ? actId || (acts[0] || {}).id : kind === 'phase' ? phaseId || (phases[0] || {}).code : kind === 'thread' ? chatId || (chats[0] || {}).id : '';
  const target = kind === 'schedule' || ref ? targetOf(kind, ref) : null;
  const said = (r: any, okText?: any) => { setMsg({ ok: r.ok, text: r.ok ? okText : r.error }); return r.ok; };

  const loadReqs = React.useCallback(async () => { const r = await client.requests(); if (r.ok) setReqs(r.rows); else setMsg({ ok: false, text: r.error }); }, [client]);
  const nPhases = phases.length; // G-06: the count per phase for the optional entry table (one list of the schedule's comments)
  const loadCounts = React.useCallback(async () => { if (!nPhases) return; const r = await client.comments(schedule); if (r.ok) setCounts(commentCounts(r.rows)); }, [client, schedule, nPhases]);
  const loadComments = React.useCallback(async () => { loadCounts(); if (!target) return setRows([]); const r = await client.comments(schedule, target); if (r.ok) setRows(r.rows); else setMsg({ ok: false, text: r.error }); }, [client, schedule, target, loadCounts]);
  React.useEffect(() => { if (org != null && role === 'owner') loadReqs(); }, [org, role, loadReqs]);
  // COL-001: the server pushes presence, comments and saved revisions over one event stream (logic/collab.js liveChannel). `poll` is the first
  // read and the fallback: while the stream is not open the panel says it is here, reloads the comments and reads the stored version's
  // revision every POLL_MS, as before.
  const cur = React.useRef({}); cur.current = { target, loadComments, loadReqs, role };
  const poller = React.useRef<any>(null), seen = React.useRef(target);
  React.useEffect(() => {
    if (org == null) return undefined;
    setChanged(null);
    let first: any = null, off = false, me: any = null;
    const poll = poller.current = async () => {
      const b = await client.beat(schedule, (cur.current as any).target); if (off) return; if (b.ok) setPresent(b.present);
      (cur.current as any).loadComments();
      if (!active) return;
      const v = await client.revision('version', active.cutoff.id); if (off || !v.ok) return;
      if (first == null) first = v.updatedAt; else if (v.updatedAt !== first) setChanged((c: any) => c || { t: v.updatedAt });
    };
    const ch = liveChannel({ url: client.streamUrl(schedule), poll, pollMs: POLL_MS, onMode: ((m: any) => { if (!off) setLive(m === 'push'); }) as any,
      on: (type: any, d?: any) => {
        if (type === 'hello') me = d.userId;
        else if (type === 'presence') setPresent(d.present);
        else if (type === 'comment') (cur.current as any).loadComments();
        else if (type === 'change' && d.area === 'access-requests' && (cur.current as any).role === 'owner') (cur.current as any).loadReqs();
        else if (type === 'record' && active && savedByOther(d, active.cutoff.id, me)) { first = d.updatedAt; setChanged({ t: d.updatedAt, by: d.by }); }
      } });
    return () => { off = true; poller.current = null; ch.close(); };
  }, [org, client, schedule, active && active.cutoff.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // another comment target: say where this person is now and load its comments (the stream stays open)
  React.useEffect(() => { if (seen.current !== target && poller.current) poller.current(); seen.current = target; }, [target]);

  const decide = async (q: any, approve?: any) => { if (said(await client.decide(q.id, approve, (grant as any)[q.id] || q.role), p('decided', { e: q.email, s: p(approve ? 'approve' : 'refuse') }))) loadReqs(); };
  const ask = async () => { if (said(await client.ask(askOrg.trim(), askRole, askNote), p('ask_sent'))) setAskNote(''); };
  const post = async () => {
    const r = await client.post({ project: schedule, target, body: text, parentId: parent ? parent.id : undefined });
    if (!r.ok && oldServerRefusal(kind, r.status, r.error)) { setPostErr(p('phase_old_server')); return; } // the text stays in the box
    if (said(r, p('post'))) { setText(''); setParent(null); setPostErr(null); loadComments(); }
  };
  const remove = async (id: any) => { if (said(await client.removeComment(id), p('delete'))) loadComments(); };
  const line = (cm: any, reply?: any) => (
    <div key={cm.id} style={{ ...card, marginLeft: reply ? 20 : 0 }} data-testid={'f74-com-' + cm.id}><b style={{ fontSize: 13.5 }}>{cm.author}</b> <span className="c11-mono c11-note" style={{ fontSize: 10.5 }}>{commentStamp(cm.at)}{cm.mentions.length ? ' · ' + p('mentions', { n: cm.mentions.length }) : ''}</span>
      <div style={{ margin: '4px 0 6px' }}>{cm.body}</div>
      <Row style={{ padding: 0 }}>{reply ? null : <Btn onClick={() => setParent(cm)} testid={'f74-com-reply-' + cm.id}>{p('reply')}</Btn>}<Btn onClick={() => remove(cm.id)} testid={'f74-com-del-' + cm.id}>{p('delete')}</Btn></Row></div>);
  // G-06: duration of a phase = its activities' first early start to last early finish (working days of the day grid). ASSUMED: the mock shows 15.9 d, a decimal the day grid does not have.
  const phaseDur = (x: any) => { const es = cpm && cpm.ES, ef = cpm && cpm.EF; if (!es || !ef) return '-'; const a = x.all.filter((id: any) => es[id] != null && ef[id] != null); return a.length ? Math.max(...a.map((id: any) => ef[id])) - Math.min(...a.map((id: any) => es[id])) : '-'; };

  return (
    <>
      {msg ? <Row><Chip kind={msg.ok ? 'good' : 'bad'} testid="f74-team-msg"><span role={msg.ok ? 'status' : 'alert'}>{msg.text}</span></Chip></Row> : null}
      <Sec title={p('title')} testid="f74-team">
        <div className="c11-note" data-testid="f74-team-who">{org == null ? p('none') : p('who', { o: org, u: auditUser(), r: role })}</div>
        {org != null ? <Row><b>{p('here')}</b>{present.length ? present.map((u: any) => <Chip key={u.userId} kind="info" testid={'f74-here-' + u.userId}>{hereChip(u, target)}</Chip>) : <span className="c11-note">{p('here_none')}</span>}<span className={'c11-chip ' + (live ? 'good' : 'warn')} data-testid="f74-live">{live ? p('live_on') : '⚠ ' + p('live_off')}</span></Row> : null}
        {org != null && !live ? <div className="c11-note" data-testid="f74-live-note">{p('live_off_note')}</div> : null}
        {changed ? <div className="c11-note" role="alert" data-testid="f74-changed">{changed.by ? p('changed_by', { u: changed.by, t: when(changed.t) }) : p('changed', { t: when(changed.t) })}</div> : null}
      </Sec>
      <Conflicts api={api} />

      {org != null ? (
        <Sec title={p('com')} testid="f74-comments">
          <div className="c11-note" data-testid="f74-com-sub">{p('com_sub')}</div>
          <Row style={{ alignItems: 'flex-end' }}><Cap label={p('on')}><select value={kind} onChange={(e: any) => { setKind(e.target.value); setParent(null); setPostErr(null); }} data-testid="f74-com-kind">{['schedule', 'activity', 'phase', 'thread'].map((k: any) => <option key={k} value={k} disabled={k === 'phase' && !phases.length}>{p('on_' + k)}{k === 'phase' && !phases.length ? ' ' + p('phase_off') : ''}</option>)}</select></Cap>
            {kind === 'activity' ? <Cap label={p('activity')}><select value={ref || ''} onChange={(e: any) => { setActId(e.target.value); setParent(null); }} data-testid="f74-com-act">{acts.map((a: any) => <option key={a.id} value={a.id}>{a.id} {a.name}</option>)}</select></Cap> : null}
            {kind === 'phase' ? <Cap label={p('phase')}><select value={ref || ''} onChange={(e: any) => { setPhaseId(e.target.value); setParent(null); }} data-testid="f74-com-phase">{phases.map((x: any) => <option key={x.code} value={x.code}>{x.code} {x.name}</option>)}</select></Cap> : null}
            {kind === 'thread' ? (chats.length ? <Cap label={p('thread')}><select value={ref || ''} onChange={(e: any) => { setChatId(e.target.value); setParent(null); }} data-testid="f74-com-chat">{chats.map((s: any) => <option key={s.id} value={s.id}>{s.title || s.id}</option>)}</select></Cap> : <span className="c11-note" data-testid="f74-com-nochat">{p('no_threads')}</span>) : null}
            {kind === 'phase' && ref && phases.some((x: any) => x.code === ref) ? <span className="c11-note" data-testid="f74-com-phase-info">{p('phase_is', phaseInfo(phases.find((x: any) => x.code === ref)))}</span> : null}</Row>
          {!phases.length ? <div className="c11-note" data-testid="f74-com-nophase">{p('phase_none')}</div> : null}
          {threads(rows).map((cm: any) => <React.Fragment key={cm.id}>{line(cm, false)}{cm.replies.map((r: any) => line(r, true))}</React.Fragment>)}
          {target && !rows.length ? <div className="c11-note" data-testid="f74-com-none">{p('com_empty')}</div> : null}
          {parent ? <Row><Chip kind="info" testid="f74-com-parent">{p('replying', { a: parent.author })}</Chip><Btn onClick={() => setParent(null)}>{p('cancel')}</Btn></Row> : null}
          <Row style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}><div style={{ flex: 1, minWidth: 0 }}><Cap label={p('com_text')}><textarea value={text} rows={2} maxLength={4000} onChange={(e: any) => { setText(e.target.value); setPostErr(null); }} data-testid="f74-com-text" /></Cap></div>
            <Btn kind="primary" onClick={post} disabled={!target || !text.trim()} testid="f74-com-post">{p('post')}</Btn></Row>
          {postErr ? <div className="c11-note" role="alert" data-testid="f74-com-err" style={{ color: 'var(--bad, #b3261e)', border: '1px solid currentColor', borderRadius: 6, padding: '6px 10px', margin: '6px 0' }}>{'⚠ '}<b>{postErr.split('. ')[0] + '.'}</b>{postErr.slice(postErr.indexOf('. ') + 1)}</div> : null}
          <div className="c11-note" data-testid="f74-com-foot">{!text.trim() ? p('post_help', { max: 4000 }) : (target ? p('post_to', { t: target.replace(':', ' ') }) + ' ' : '') + p('chars', { n: text.length, max: 4000 })}</div>
          {phases.length ? (
            <div data-testid="f74-where" style={{ marginTop: 12 }}>
              <div style={capStyle}>{p('where')} <span className="c11-note" style={{ textTransform: 'none', letterSpacing: 0, fontFamily: 'inherit' }}>{p('where_note')}</span></div>
              <div className="c11-scroll" style={{ marginTop: 6 }}><table className="c11-tbl"><thead><tr><th>{p('col_code')}</th><th>{p('phase')}</th><th className="n">{p('col_dur')}</th><th>{p('com')}</th></tr></thead>
                <tbody>{phases.slice(0, 60).map((x: any) => { const n = (counts as any)[targetOf('phase', x.code)] || 0; return (
                  <tr key={x.code} data-testid={'f74-where-' + x.code} style={{ verticalAlign: 'middle' }}><td className="c11-mono" style={{ verticalAlign: 'middle' }}>{x.code}</td><td style={{ verticalAlign: 'middle' }}>{x.name}</td><td className="n c11-mono" style={{ verticalAlign: 'middle' }}>{phaseDur(x)}</td>
                    <td style={{ verticalAlign: 'middle' }}><Btn onClick={() => { setKind('phase'); setPhaseId(x.code); setParent(null); }} testid={'f74-where-open-' + x.code} aria-label={p('where_open', { n, p: x.code })}>{n}</Btn></td></tr>); })}</tbody></table></div>
            </div>) : null}
        </Sec>) : null}

      {org != null ? (
        <Sec title={p('req')} testid="f74-requests" right={role === 'owner' ? <Btn onClick={loadReqs} testid="f74-req-refresh">{p('refresh')}</Btn> : null}>
          {role !== 'owner' ? <div className="c11-note">{p('req_owner')}</div> : !reqs.length ? <div className="c11-note" data-testid="f74-req-none">{p('req_empty')}</div> : (
            <table className="c11-tbl" data-testid="f74-req-table"><thead><tr><th>{p('email')}</th><th>{p('role')}</th><th>{p('note')}</th><th>{p('asked')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
              <tbody>{reqs.map((q: any) => (
                <tr key={q.id} data-testid={'f74-req-' + q.id}><td>{q.email}</td>
                  <td><select value={(grant as any)[q.id] || q.role} onChange={(e: any) => setGrant((g: any) => ({ ...g, [q.id]: e.target.value }))} aria-label={p('grant_as', { e: q.email })} data-testid={'f74-req-role-' + q.id}>{['editor', 'viewer'].map((r: any) => <option key={r} value={r}>{r}</option>)}</select></td>
                  <td>{q.note || '-'}</td><td className="c11-mono">{when(q.at)}</td>
                  <td><Btn kind="primary" onClick={() => decide(q, true)} testid={'f74-req-approve-' + q.id}>{p('approve')}</Btn><Btn onClick={() => decide(q, false)} testid={'f74-req-refuse-' + q.id}>{p('refuse')}</Btn></td></tr>))}</tbody></table>)}
        </Sec>) : null}

      <Sec title={p('ask')} testid="f74-ask">
        <Row><Lab label={p('ask_org')}><input type="text" inputMode="numeric" value={askOrg} onChange={(e: any) => setAskOrg(e.target.value)} style={{ width: 90 }} data-testid="f74-ask-org" /></Lab>
          <Lab label={p('role')}><select value={askRole} onChange={(e: any) => setAskRole(e.target.value)} data-testid="f74-ask-role">{['viewer', 'editor'].map((r: any) => <option key={r} value={r}>{r}</option>)}</select></Lab>
          <Lab label={p('note')}><input type="text" value={askNote} maxLength={500} onChange={(e: any) => setAskNote(e.target.value)} style={{ width: 260 }} data-testid="f74-ask-note" /></Lab>
          <Btn kind="primary" onClick={ask} disabled={!/^\d+$/.test(askOrg.trim())} testid="f74-ask-send">{p('ask_send')}</Btn></Row>
      </Sec>

    </>
  );
}
