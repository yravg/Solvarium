import React from 'react'; // F205 People & Access (port of Clausarium C110, 30842169 + the per-member AI part of 6598775e): the people of the active organisation, their role, last sign-in, projects granted and AI access; invite, change role, remove (second click confirms; DELETE /api/admin/people/:id), grant / revoke a project, AI chat on/off and which providers; the access log (90 days) with CSV export. Owners and server admins only: the server answers 403 to anyone else and this window says so. Server: server/peopleAccess.mjs (twin engine-rs src/people.rs); invite / role / remove / grant use their /api/orgs routes. Pure part: logic/peopleAccess.js.
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/people.js';
import { Table, Th, ExpandRow, Select, Input, StatusPill, EmptyState, Skeleton, Section } from '../../design/ui/index.jsx';
import { readAccount, pickOrg, savedOrg } from '../../projects/account.js';
import { PROVIDER_PRESETS } from '../../agent/models.js';
import { ROLES, AI_ROLES, roleLabel, aiSummary, toggleProvider, lastSeen, logCsvName, rowsForView } from '../logic/peopleAccess.js';
import { downloadText } from './c08kit.jsx';
import './people-access.css';
addStrings(strings);

const LIMIT = 50;
const EVENTS = ['sign-in', 'sign-in-failed', 'invite', 'role', 'deactivate', 'reactivate', 'remove', 'grant', 'revoke', 'ai-access', 'password'];
const errText = (e) => String((e && e.message) || e);
async function call(method, path, body) {
  const r = await fetch(path, { method, credentials: 'same-origin', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { status: r.status }); }
  return r;
}
const getJson = (path) => call('GET', path).then(r => r.json());
const projectsOf = (d) => { const a = Array.isArray(d) ? d : Array.isArray(d && d.projects) ? d.projects : []; return a.filter(p => p && p.id != null).map(p => ({ id: String(p.id), name: String(p.name || p.label || p.id) })); };

function Person({ t, p, org, allowed, projects, onDone }) {
  const [chat, setChat] = React.useState(!!p.ai.chat);
  const [prov, setProv] = React.useState(p.ai.providers || []);
  const [pick, setPick] = React.useState('');
  const [arm, setArm] = React.useState(false), [pw, setPw] = React.useState('');
  const [msg, setMsg] = React.useState(null);
  const aiRole = AI_ROLES.includes(p.role);
  const run = (fn) => { setMsg(null); fn().then(() => { setMsg({ ok: t('ws.pa.saved') }); onDone(); }, e => setMsg({ err: t('ws.pa.failed', { error: errText(e) }) })); };
  const o = encodeURIComponent(org), id = encodeURIComponent(p.id);
  const granted = new Set(p.projects.map(x => x.id));
  const name = (pid) => (projects.find(x => x.id === pid) || {}).name || pid;
  return (
    <div className="pa-person" data-testid={'f205-person-' + p.id}>
      {msg ? <div role={msg.err ? 'alert' : 'status'} data-testid="f205-msg">{msg.err || msg.ok}</div> : null}
      <label className="pa-line">{t('ws.pa.col_role')}
        <Select value={p.role} style={{ width: 'auto' }} aria-label={t('ws.pa.change_role', { email: p.email })} data-testid="f205-role"
          onChange={e => run(() => call('PUT', `/api/orgs/${o}/members/${id}`, { role: e.target.value }))}
          options={ROLES.map(r => ({ value: r, label: t('ws.pa.role_' + r) }))} />
      </label>
      <fieldset className="pa-box" data-testid="f205-ai">
        <legend>{t('ws.pa.ai_title')}</legend>
        {aiRole ? <>
          <label className="pa-line"><input type="checkbox" checked={chat} onChange={e => setChat(e.target.checked)} data-testid="f205-ai-chat" />{t('ws.pa.ai_chat')}</label>
          <div className="pa-muted">{t('ws.pa.ai_providers')}</div>
          <div className="pa-checks" data-testid="f205-ai-providers">
            {allowed.map(a => (
              <label key={a.id} className="pa-line"><input type="checkbox" disabled={!chat} checked={prov.includes(a.id)} data-testid={'f205-prov-' + a.id}
                onChange={() => setProv(l => toggleProvider(l, a.id, allowed.map(x => x.id)))} />{a.name}</label>
            ))}
          </div>
          <button type="button" className="btn sm primary" data-testid="f205-ai-save" onClick={() => run(() => call('PUT', `/api/admin/people/${id}/ai?org=${o}`, { chat, providers: chat ? prov : [] }))}>{t('ws.pa.ai_save')}</button>
        </> : <div className="pa-muted" data-testid="f205-ai-role-no">{t('ws.pa.ai_role_no')}</div>}
      </fieldset>
      <fieldset className="pa-box" data-testid="f205-projects">
        <legend>{t('ws.pa.projects_title')}</legend>
        {p.projects.length ? p.projects.map(x => (
          <div key={x.id} className="pa-line">
            <span>{name(x.id)}</span>
            {x.role === 'owner' ? <span className="pa-muted">{t('ws.pa.project_owner')}</span>
              : <button type="button" className="btn sm" data-testid={'f205-revoke-' + x.id} onClick={() => run(() => call('DELETE', `/api/orgs/${o}/projects/${encodeURIComponent(x.id)}/access/${id}`))}>{t('ws.pa.revoke', { project: name(x.id) })}</button>}
          </div>
        )) : <div className="pa-muted">{t('ws.pa.projects_none')}</div>}
        <div className="pa-line">
          <Select value={pick} style={{ width: 'auto' }} aria-label={t('ws.pa.grant_pick')} data-testid="f205-grant-pick" onChange={e => setPick(e.target.value)}
            options={[{ value: '', label: t('ws.pa.grant_pick') }, ...projects.filter(x => !granted.has(x.id)).map(x => ({ value: x.id, label: x.name }))]} />
          <button type="button" className="btn sm" disabled={!pick} data-testid="f205-grant" onClick={() => run(() => call('PUT', `/api/orgs/${o}/projects/${encodeURIComponent(pick)}/access/${id}`).then(() => setPick('')))}>{t('ws.pa.grant')}</button>
        </div>
      </fieldset>
      <div className="pa-line" data-testid="f205-setpw">
        <Input type="password" autoComplete="new-password" value={pw} placeholder={t('ws.pa.setpw_label')} aria-label={t('ws.pa.setpw_label')} onChange={e => setPw(e.target.value)} data-testid="f205-setpw-input" style={{ width: 'auto', minWidth: 0, flex: '1 1 160px' }} />
        <button type="button" className="btn sm" disabled={!pw} data-testid="f205-setpw-send" onClick={() => run(() => call('PUT', `/api/admin/people/${id}/password?org=${o}`, { password: pw }).then(() => setPw('')))}>{t('ws.pa.setpw_send')}</button>
      </div>
      <div className="pa-line">
        {p.active
          ? <button type="button" className={'btn sm' + (arm ? ' danger' : '')} data-testid="f205-remove" aria-pressed={arm ? 'true' : 'false'}
              onClick={() => { if (!arm) { setArm(true); return; } setArm(false); run(() => call('DELETE', `/api/admin/people/${id}?org=${o}`)); }}>{arm ? t('ws.pa.remove_confirm', { email: p.email }) : t('ws.pa.remove')}</button>
          : <button type="button" className="btn sm" data-testid="f205-restore" onClick={() => run(() => call('POST', `/api/orgs/${o}/members/${id}/reactivate`))}>{t('ws.pa.restore')}</button>}
      </div>
    </div>
  );
}

function Invite({ t, org, onDone }) {
  const [email, setEmail] = React.useState('');
  const [role, setRole] = React.useState('editor');
  const [pw, setPw] = React.useState('');
  const [msg, setMsg] = React.useState(null);
  const add = () => call('POST', `/api/admin/people?org=${encodeURIComponent(org)}`, { email: email.trim(), role, password: pw })
    .then(r => r.json()).then(r => { setMsg({ ok: t(r.existing ? 'ws.pa.added_existing' : 'ws.pa.added', { email: r.email }) }); setEmail(''); setPw(''); onDone(); }, e => setMsg({ err: t('ws.pa.failed', { error: errText(e) }) }));
  const send = () => call('POST', `/api/orgs/${encodeURIComponent(org)}/invites`, { email: email.trim(), role })
    .then(() => { setMsg({ ok: t('ws.pa.invited', { email: email.trim() }) }); setEmail(''); onDone(); }, e => setMsg({ err: t('ws.pa.failed', { error: errText(e) }) }));
  return (
    <div className="pa-line" data-testid="f205-invite">
      <Input type="email" value={email} placeholder={t('ws.pa.invite_email')} aria-label={t('ws.pa.invite_email')} onChange={e => setEmail(e.target.value)} data-testid="f205-invite-email" style={{ width: 'auto', minWidth: 0, flex: '1 1 160px' }} />
      <Select value={role} style={{ width: 'auto' }} aria-label={t('ws.pa.col_role')} onChange={e => setRole(e.target.value)} data-testid="f205-invite-role" options={ROLES.map(r => ({ value: r, label: t('ws.pa.role_' + r) }))} />
      <button type="button" className="btn sm" disabled={!/^\S+@\S+\.\S+$/.test(email.trim())} onClick={send} data-testid="f205-invite-send">{t('ws.pa.invite_send')}</button>
      <div className="pa-line" style={{ flexBasis: '100%' }}>
        <Input type="password" autoComplete="new-password" value={pw} placeholder={t('ws.pa.add_pw')} aria-label={t('ws.pa.add_pw')} onChange={e => setPw(e.target.value)} data-testid="f205-add-pw" style={{ width: 'auto', minWidth: 0, flex: '0 1 220px' }} />
        <button type="button" className="btn sm primary" disabled={!/^\S+@\S+\.\S+$/.test(email.trim()) || !pw} onClick={add} data-testid="f205-add-send">{t('ws.pa.add_send')}</button>
      </div>
      {msg ? <span role={msg.err ? 'alert' : 'status'} data-testid="f205-invite-msg">{msg.err || msg.ok}</span> : null}
    </div>
  );
}

function Log({ t, org, wapi }) {
  const [event, setEvent] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [data, setData] = React.useState(null);
  const load = React.useCallback(() => {
    setData(null);
    const q = new URLSearchParams({ org: String(org), page: String(page), limit: String(LIMIT), ...(event ? { event } : {}) });
    getJson('/api/admin/access-log?' + q).then(setData, e => setData({ error: errText(e) }));
  }, [org, event, page]);
  React.useEffect(load, [load]);
  const pages = data && data.rows ? Math.max(1, Math.ceil(data.total / LIMIT)) : 1;
  const exportCsv = () => call('GET', logCsvName(org) + (event ? '&event=' + event : '')).then(r => r.text())
    .then(text => downloadText(wapi, 'solvarium-access-log.csv', text, 'text/csv'), e => setData({ error: errText(e) }));
  return (
    <Section title={t('ws.pa.tab_log')} testid="f205-log"
      actions={<span className="pa-line">
        <Select aria-label={t('ws.pa.log_event')} value={event} style={{ width: 'auto' }} data-testid="f205-log-event" onChange={e => { setEvent(e.target.value); setPage(1); }}
          options={[{ value: '', label: t('ws.pa.log_all') }, ...EVENTS.map(v => ({ value: v, label: t('ws.pa.ev_' + v) }))]} />
        <button type="button" className="btn sm" onClick={load} data-testid="f205-log-refresh">{t('ws.pa.refresh')}</button>
        <button type="button" className="btn sm" onClick={exportCsv} disabled={!(data && data.total)} data-testid="f205-log-export">{t('ws.pa.export_csv')}</button>
      </span>}>
      <div className="pa-muted">{t('ws.pa.log_lead')}</div>
      {!data ? <Skeleton lines={4} label={t('ws.pa.loading')} testid="f205-log-loading" /> : null}
      {data && data.error ? <div role="alert" data-testid="f205-log-error">{t('ws.pa.load_failed', { error: data.error })}</div> : null}
      {data && data.rows && !data.rows.length ? <EmptyState title={t('ws.pa.log_empty')} testid="f205-log-empty" /> : null}
      {data && data.rows && data.rows.length ? <div className="pa-scroll"><Table label={t('ws.pa.tab_log')} testid="f205-log-table">
        <thead><tr><Th>{t('ws.pa.log_when')}</Th><Th>{t('ws.pa.log_event')}</Th><Th>{t('ws.pa.log_who')}</Th><Th>{t('ws.pa.log_by')}</Th><Th>{t('ws.pa.log_detail')}</Th></tr></thead>
        <tbody>{data.rows.map(r => (
          <tr key={r.id} data-testid="f205-log-row">
            <td className="pa-nowrap">{lastSeen(r.at)}</td>
            <td><StatusPill tone={r.event === 'sign-in-failed' ? 'bad' : undefined} dot={false}>{t('ws.pa.ev_' + r.event)}</StatusPill></td>
            <td>{r.email}</td><td>{r.actor}</td><td>{r.detail}</td>
          </tr>
        ))}</tbody>
      </Table></div> : null}
      {data && data.rows && data.total ? <div className="pa-line pa-end">
        <span className="pa-muted" data-testid="f205-log-page">{t('ws.pa.page', { page, pages, total: data.total })}</span>
        {pages > 1 ? <><button type="button" className="btn sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{t('ws.pa.prev')}</button>
          <button type="button" className="btn sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>{t('ws.pa.next')}</button></> : null}
      </div> : null}
    </Section>
  );
}

export default function F205Window({ api: wapi }) {
  const t = wapi.t;
  const [org, setOrg] = React.useState(undefined); // undefined reading the account | null no server | id
  const [tab, setTab] = React.useState('people');
  const [data, setData] = React.useState(null); // null loading | { people, invites } | { error } | { denied }
  const [allowed, setAllowed] = React.useState([]);
  const [projects, setProjects] = React.useState([]);
  const [find, setFind] = React.useState('');
  const [openId, setOpenId] = React.useState(null);

  React.useEffect(() => {
    readAccount().then(a => setOrg(a.state === 'signed-in' ? ((pickOrg(a.me, savedOrg(globalThis.localStorage)) || {}).id ?? null) : null));
  }, []);
  const load = React.useCallback(() => {
    if (org == null) return;
    getJson('/api/admin/people?org=' + encodeURIComponent(org)).then(setData, e => setData(e.status === 403 ? { denied: true } : { error: errText(e) }));
  }, [org]);
  React.useEffect(() => {
    if (org == null) return;
    load();
    getJson('/api/ai/setup?org=' + encodeURIComponent(org)).then(s => {
      const list = s && s.egress && Array.isArray(s.egress.allowedProviders) ? s.egress.allowedProviders : null;
      setAllowed(PROVIDER_PRESETS.filter(p => !list || list.includes(p.id)).map(p => ({ id: p.id, name: p.name })));
    }, () => setAllowed(PROVIDER_PRESETS.map(p => ({ id: p.id, name: p.name }))));
    getJson(`/api/orgs/${encodeURIComponent(org)}/records/project/index`).then(r => setProjects(projectsOf(r && r.data)), () => setProjects([]));
  }, [org, load]);

  if (org === null) return <div className="pa" data-testid="f205" data-help="F205"><div role="status" data-testid="f205-no-server">{t('ws.pa.no_server')}</div></div>;
  if (data && data.denied) return <div className="pa" data-testid="f205" data-help="F205"><div role="status" data-testid="f205-denied">{t('ws.pa.only_owners')}</div></div>;
  const people = data && data.people ? rowsForView(data.people, find) : [];
  return (
    <div className="pa" data-testid="f205" data-help="F205">
      <div className="pa-muted">{t('ws.pa.lead')}</div>
      <div className="pa-line" role="group">
        {['people', 'log'].map(k => (
          <button key={k} type="button" className={'btn sm' + (tab === k ? ' on' : '')} aria-pressed={tab === k ? 'true' : 'false'} data-testid={'f205-tab-' + k} onClick={() => setTab(k)}>{t('ws.pa.tab_' + k)}</button>
        ))}
      </div>
      {tab === 'log' && org != null ? <Log t={t} org={org} wapi={wapi} /> : (
        <Section title={t('ws.pa.tab_people') + (data && data.people ? ' ' + data.people.length : '')} testid="f205-people"
          actions={<span className="pa-line">
            <Input value={find} placeholder={t('ws.pa.search')} aria-label={t('ws.pa.search')} onChange={e => setFind(e.target.value)} data-testid="f205-search" style={{ width: 'auto', minWidth: 0, flex: '1 1 120px' }} />
            <button type="button" className="btn sm" onClick={load} data-testid="f205-refresh">{t('ws.pa.refresh')}</button>
          </span>}>
          {!data ? <Skeleton lines={4} label={t('ws.pa.loading')} testid="f205-loading" /> : null}
          {data && data.error ? <div role="alert" data-testid="f205-error">{t('ws.pa.load_failed', { error: data.error })} <button type="button" className="btn sm" onClick={load}>{t('ws.pa.retry')}</button></div> : null}
          {data && data.people ? <>
            <div className="pa-scroll"><Table label={t('ws.pa.tab_people')} testid="f205-table">
              <thead><tr><th aria-hidden="true" /><Th>{t('ws.pa.col_person')}</Th><Th>{t('ws.pa.col_role')}</Th><Th>{t('ws.pa.col_last')}</Th><Th num>{t('ws.pa.col_projects')}</Th><Th>{t('ws.pa.col_ai')}</Th></tr></thead>
              <tbody>{people.map(p => {
                const ai = aiSummary(p);
                return (
                  <ExpandRow key={p.id} cols={6} testid={'f205-row-' + p.id} open={openId === p.id} onToggle={() => setOpenId(id => (id === p.id ? null : p.id))}
                    label={t('ws.pa.open_person', { email: p.email })} panel={<Person t={t} p={p} org={org} allowed={allowed} projects={projects} onDone={load} />}>
                    <td><b>{p.name || p.email}</b><div className="pa-muted">{p.email}</div></td>
                    <td><StatusPill tone={p.active ? undefined : 'warn'} dot={false}>{t('ws.pa.role_' + roleLabel(p.role))}{p.active ? '' : ' · ' + t('ws.pa.inactive')}</StatusPill></td>
                    <td className="pa-nowrap">{lastSeen(p.lastSignInAt) || t('ws.pa.never')}</td>
                    <td className="num">{p.projects.length}</td>
                    <td data-testid={'f205-ai-' + p.id}>{ai === 'off' ? t('ws.pa.ai_off') : ai === 'all' ? t('ws.pa.ai_all') : ai}</td>
                  </ExpandRow>
                );
              })}</tbody>
            </Table></div>
            {data.invites && data.invites.length ? <div className="pa-muted" data-testid="f205-pending">{t('ws.pa.pending', { list: data.invites.map(i => i.email).join(', ') })}</div> : null}
            <Section title={t('ws.pa.invite_title')} testid="f205-invite-box"><Invite t={t} org={org} onDone={load} /></Section>
          </> : null}
        </Section>
      )}
    </div>
  );
}
