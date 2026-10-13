// I-06 hosted web viewer, planner side (F67 Web tab): publish the round to /view/<slug> (app/webviewer.mjs), give each manager a user name and an access code, and
// take the submitted entries back as F67 returns. The codes live in this component only while the window is open; the server keeps a hash. Nothing here changes the schedule.
import React from 'react';
import { Btn, Chip, Sec, copyToClipboard } from './c08kit.jsx';
import { call } from './F67Targets.jsx';
import * as M from '../logic/measure.js';
import { siteFrom, siteSlug, accessCode, returnFor } from '../logic/webSite.js';

const userOf = (m) => (String(m.name || m.id).toLowerCase().replace(/[^a-z0-9._@-]+/g, '.').replace(/^\.+|\.+$/g, '') || m.id.toLowerCase()).padEnd(2, 'x').slice(0, 40);

export default function F67Viewer({ api, project, round, mgrs, startDate, plan, stage, setOk }) {
  const t = api.t, viewer = api.role() === 'viewer';
  const [data, setData] = React.useState(null);        // null = loading, { off } = no server layer, { sites } = loaded
  const [slug, setSlug] = React.useState(siteSlug(project.name));
  const [users, setUsers] = React.useState({});         // managerId -> { user, code }
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');
  const [notes, setNotes] = React.useState([]);
  const [ask, setAsk] = React.useState(false);
  React.useEffect(() => { call('GET', '/api/web-viewer').then(setData, () => setData({ off: true })); }, []);
  const site = data && data.sites ? data.sites.find(s => s.slug === slug && s.round.id === round.id) : null;
  const u = (m) => ({ user: userOf(m), code: '', ...(users[m.id] || {}) });
  const set = (m, p) => setUsers(x => ({ ...x, [m.id]: { ...u(m), ...p } }));
  const published = (m) => (site ? site.users.find(x => x.managerId === m.id) : null);
  const run = async (fn) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };

  const publish = () => run(async () => {
    const list = mgrs.map(m => ({ m, ...u(m), old: published(m) })).filter(x => x.user && (x.code || x.old));
    if (!list.length) throw new Error(t('ws.imx.hv_need_user'));
    const o = siteFrom(project, round, mgrs, list.map(x => ({ user: x.user, password: x.code, managerId: x.m.id, name: x.m.name || x.m.id, access: x.m.access })), { startDate, plan, title: project.name + ' · ' + round.id });
    setData(await call('PUT', '/api/web-viewer/' + encodeURIComponent(slug), o)); setOk(t('ws.imx.hv_published', { n: list.length }));
  });
  const fetchReturns = () => run(async () => {
    const o = await call('GET', '/api/web-viewer/' + encodeURIComponent(slug) + '/returns');
    let n = 0, ns = [];
    for (const m of mgrs) {
      const ret = o.returns[m.id]; if (!ret) continue;
      const { entries, notes: nn } = returnFor(ret), allowed = new Set(M.openActivities(project, m).map(a => a.id));
      const errors = entries.filter(e => !allowed.has(e.id)).map(e => ({ id: e.id, code: 'phase', text: t('ws.imx.hv_outside') }));
      if (m.access === 'view') errors.push({ code: 'access', text: (m.name || m.id) + ' has view-only access: a return cannot be taken' });
      if (stage(m, { entries: entries.filter(e => allowed.has(e.id)), errors }, 'web')) { n++; ns = ns.concat(nn.map(x => ({ ...x, who: m.name || m.id }))); }
    }
    setNotes(ns); setOk(n ? t('ws.imx.hv_fetched', { n }) : t('ws.imx.hv_none'));
  });
  const unpublish = () => { if (!ask) { setAsk(true); return; } run(async () => { setData(await call('DELETE', '/api/web-viewer/' + encodeURIComponent(slug))); setAsk(false); }); };
  const gen = (m) => set(m, { code: accessCode() });
  const url = location.origin + '/view/' + slug;
  const copyList = async () => { await copyToClipboard([url, ...mgrs.filter(m => u(m).code).map(m => u(m).user + '  ' + u(m).code)].join('\n')); setOk(t('ws.imx.hv_copied')); };
  const state = (m) => { const p = published(m); if (!p) return t('ws.imx.hv_s_none'); if (p.submittedAt) return t('ws.imx.hv_s_sub', { n: p.count }); return p.drafted ? t('ws.imx.hv_s_draft') : t('ws.imx.hv_s_wait'); };

  if (!data) return <Sec title={t('ws.imx.hv_title')} testid="f67-hv"><div className="c4-note">{t('ws.imx.tg_loading')}</div></Sec>;
  if (data.off) return <Sec title={t('ws.imx.hv_title')} testid="f67-hv"><div className="c8-banner warn" data-testid="f67-hv-noserver"><Chip kind="warn">{t('ws.imx.tg_disabled')}</Chip> <span>{t('ws.imx.hv_no_server')}</span></div></Sec>;
  return (
    <Sec title={t('ws.imx.hv_title')} testid="f67-hv">
      <div className="c4-note">{t('ws.imx.hv_intro')}</div>
      <div className="c8-bar">
        <label className="c4-sub" htmlFor="f67-hv-slug">{t('ws.imx.hv_slug')}</label>
        <input id="f67-hv-slug" type="text" value={slug} disabled={viewer || busy} onChange={e => setSlug(e.target.value.toLowerCase())} data-testid="f67-hv-slug" />
        <span className="c4-mono" data-testid="f67-hv-url">{url}</span>
        {site ? <a className="c4-btn" href={'/view/' + slug} target="_blank" rel="noopener noreferrer" data-testid="f67-hv-open">{t('ws.imx.hv_open')}</a> : null}
      </div>
      <table className="c4-tbl" data-testid="f67-hv-users">
        <thead><tr><th>{t('ws.round.manager')}</th><th>{t('ws.round.access')}</th><th>{t('ws.imx.tg_user')}</th><th>{t('ws.imx.hv_code')}</th><th>{t('ws.round.state')}</th></tr></thead>
        <tbody>{mgrs.map(m => (
          <tr key={m.id} data-testid={'f67-hv-mgr-' + m.id}>
            <td>{m.name || m.id} <span className="c4-note">{m.phase}</span></td>
            <td><Chip kind={m.access === 'view' ? 'warn' : 'info'}>{t('ws.round.a_' + m.access)}</Chip></td>
            <td><input type="text" value={u(m).user} disabled={viewer || busy} aria-label={t('ws.imx.tg_user') + ' ' + (m.name || m.id)} onChange={e => set(m, { user: e.target.value })} data-testid={'f67-hv-user-' + m.id} /></td>
            <td><input type="text" autoComplete="off" value={u(m).code} placeholder={published(m) ? t('ws.imx.tg_kept') : ''} disabled={viewer || busy} aria-label={t('ws.imx.hv_code') + ' ' + (m.name || m.id)} onChange={e => set(m, { code: e.target.value })} data-testid={'f67-hv-code-' + m.id} />
              <Btn onClick={() => gen(m)} disabled={viewer || busy} data-testid={'f67-hv-gen-' + m.id}>{t('ws.imx.hv_gen')}</Btn></td>
            <td data-testid={'f67-hv-state-' + m.id}>{state(m)}</td>
          </tr>))}</tbody>
      </table>
      <div className="c4-note" data-testid="f67-hv-codes-note">{t('ws.imx.hv_codes_note')}</div>
      <div className="c8-bar">
        <Btn kind="primary" onClick={publish} disabled={viewer || busy || !mgrs.length} data-testid="f67-hv-publish">{site ? t('ws.imx.hv_republish') : t('ws.imx.hv_publish')}</Btn>
        <Btn onClick={fetchReturns} disabled={viewer || busy || !site} data-testid="f67-hv-fetch">{t('ws.imx.hv_fetch')}</Btn>
        <Btn onClick={copyList} disabled={!mgrs.some(m => u(m).code)} data-testid="f67-hv-copy">{t('ws.imx.hv_copy')}</Btn>
        <span className="c4-grow" />
        {site ? <Btn kind={ask ? 'danger' : ''} onClick={unpublish} disabled={viewer || busy} data-testid="f67-hv-unpublish">{ask ? t('ws.imx.hv_unpublish_ask') : t('ws.imx.hv_unpublish')}</Btn> : null}
      </div>
      {err ? <div className="c8-banner bad" role="alert" data-testid="f67-hv-error"><span>{err}</span></div> : null}
      {notes.length ? <div className="c4-note" data-testid="f67-hv-notes"><b>{t('ws.imx.hv_notes')}</b>{notes.map((n, i) => <div key={i}>{n.who} · {n.id}: {n.note}</div>)}</div> : null}
      <div className="c4-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.hv_assumed')}</div>
    </Sec>
  );
}
