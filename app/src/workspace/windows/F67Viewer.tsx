// I-06 hosted web viewer, planner side (F67 Web tab): publish the round to /view/<slug> (app/webviewer.mjs), give each manager a user name and an access code, and
// take the submitted entries back as F67 returns. Sign-in switch (per site, kept on this device): Access codes, or Product users (the e-mail of an account of the product, checked by the product server; no code is stored). The codes live in this component only while the window is open; the server keeps a hash. Nothing here changes the schedule.
import React, { useEffect, useMemo, useState } from 'react';
import { Btn, Chip, Sec, copyToClipboard } from './c08kit.tsx';
import { call } from './F67Targets.jsx';
import * as M from '../logic/measure.js';
import { flagLock } from '../logic/editions.js';
import { siteFrom, siteSlug, accessCode, returnFor } from '../logic/webSite.js';

interface Manager {
  id: string;
  name?: string;
  phase?: string;
  access: string;
}

interface SiteUser {
  managerId: string;
  user: string;
  submittedAt?: string;
  count?: number;
  drafted?: boolean;
}

interface ViewerSite {
  slug: string;
  round: { id: string };
  auth: string;
  users: SiteUser[];
}

interface ViewerData {
  off?: boolean;
  productUsers?: boolean;
  sites?: ViewerSite[];
}

interface UserDraft {
  user: string;
  mail: string;
  code: string;
}

interface ReturnNote {
  who: string;
  id: string;
  note?: string;
  rem?: number | null;
}

export interface F67ViewerProps {
  api: {
    t: (k: string, v?: Record<string, unknown>) => string;
    role: () => string;
    prefs: (id: string) => { get: (k: string, fb: string) => string; set: (k: string, v: string) => void };
  };
  project: { name: string; [k: string]: unknown };
  round: { id: string; [k: string]: unknown };
  mgrs: Manager[];
  startDate: string;
  plan: unknown;
  stage: (m: Manager, data: { entries: unknown[]; errors: { id?: string; code: string; text: string }[] }, src: string) => boolean;
  setOk: (msg: string) => void;
}

const userOf = (m: Manager): string => (String(m.name || m.id).toLowerCase().replace(/[^a-z0-9._@-]+/g, '.').replace(/^\.+|\.+$/g, '') || m.id.toLowerCase()).padEnd(2, 'x').slice(0, 40);

export default function F67Viewer({ api, project, round, mgrs, startDate, plan, stage, setOk }: F67ViewerProps) {
  const t = api.t, viewer = api.role() === 'viewer';
  const [data, setData] = useState<ViewerData | null>(null);        // null = loading, { off } = no server layer, { sites } = loaded
  const [slug, setSlug] = useState<string>(() => siteSlug(project.name) as string);
  const [users, setUsers] = useState<Record<string, UserDraft>>({});         // managerId -> { user, mail, code }
  const prefs = useMemo(() => api.prefs('F67'), [api]);
  const [pick, setPick] = useState<string>(() => prefs.get('hvAuth', ''));   // '' = not chosen on this device: the site's own, else Access codes
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [notes, setNotes] = useState<ReturnNote[]>([]);
  const [ask, setAsk] = useState(false);
  useEffect(() => { call('GET', '/api/web-viewer').then((d: ViewerData) => setData(d), () => setData({ off: true })); }, []);
  const site = data && data.sites ? data.sites.find(s => s.slug === slug && s.round.id === round.id) || null : null;
  const hosted = !!(data && data.productUsers);   // the server names a product server (SCHEDMATE_API_URL)
  const auth = hosted && (pick || (site ? site.auth : 'codes')) === 'users' ? 'users' : 'codes';   // default: access codes (today); product users is the recommendation when hosted (helper text)
  const byMail = auth === 'users';
  const setAuth = (a: string) => { setPick(a); prefs.set('hvAuth', a); };
  const published = (m: Manager): SiteUser | null => (site ? site.users.find(x => x.managerId === m.id) || null : null);
  const u = (m: Manager): UserDraft => {
    const pub = published(m), ov = users[m.id];
    return {
      user: ov?.user ?? userOf(m),
      mail: ov?.mail ?? (site && site.auth === 'users' && pub ? pub.user : ''),
      code: ov?.code ?? '',
    };
  };
  const set = (m: Manager, p: Partial<UserDraft>) => setUsers(x => ({ ...x, [m.id]: { ...u(m), ...p } }));
  const run = async (fn: () => Promise<void>) => { setErr(''); setBusy(true); try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); } };

  const publish = () => run(async () => {
    const list = mgrs.map(m => ({ m, ...u(m), old: published(m) })).filter(x => (byMail ? x.mail.trim() : x.user && (x.code || (x.old && site?.auth === 'codes'))));
    if (!list.length) throw new Error(t(byMail ? 'ws.imx.hv_need_mail' : 'ws.imx.hv_need_user'));
    const o = siteFrom(project, round, mgrs, list.map(x => ({ user: byMail ? x.mail.trim() : x.user, password: byMail ? '' : x.code, managerId: x.m.id, name: x.m.name || x.m.id, access: x.m.access })), { startDate, plan: plan as Record<string, unknown> | undefined, title: project.name + ' · ' + round.id, auth } as unknown as Parameters<typeof siteFrom>[4]);
    setData(await call('PUT', '/api/web-viewer/' + encodeURIComponent(slug), o) as ViewerData); setOk(t('ws.imx.hv_published', { n: list.length }));
  });
  const fetchReturns = () => run(async () => {
    const o = await call('GET', '/api/web-viewer/' + encodeURIComponent(slug) + '/returns') as { returns: Record<string, unknown> };
    let n = 0; let ns: ReturnNote[] = [];
    for (const m of mgrs) {
      const ret = o.returns[m.id]; if (!ret) continue;
      const { entries, notes: nn } = returnFor(ret) as { entries: { id: string }[]; notes: { id: string; note?: string; rem?: number | null }[] };
      const allowed = new Set((M.openActivities(project, m) as { id: string }[]).map(a => a.id));
      const errors: { id?: string; code: string; text: string }[] = entries.filter(e => !allowed.has(e.id)).map(e => ({ id: e.id, code: 'phase', text: t('ws.imx.hv_outside') }));
      if (m.access === 'view') errors.push({ code: 'access', text: (m.name || m.id) + ' has view-only access: a return cannot be taken' });
      if (stage(m, { entries: entries.filter(e => allowed.has(e.id)), errors }, 'web')) { n++; ns = ns.concat(nn.map(x => ({ ...x, who: m.name || m.id }))); }
    }
    setNotes(ns); setOk(n ? t('ws.imx.hv_fetched', { n }) : t('ws.imx.hv_none'));
  });
  const unpublish = () => { if (!ask) { setAsk(true); return; } run(async () => { setData(await call('DELETE', '/api/web-viewer/' + encodeURIComponent(slug)) as ViewerData); setAsk(false); }); };
  const gen = (m: Manager) => set(m, { code: accessCode() as string });
  const url = location.origin + '/view/' + slug;
  const copyList = async () => { await copyToClipboard([url, ...mgrs.filter(m => (byMail ? u(m).mail : u(m).code)).map(m => (byMail ? u(m).mail : u(m).user + '  ' + u(m).code))].join('\n')); setOk(t('ws.imx.hv_copied')); };
  const state = (m: Manager) => { const p = published(m); if (!p) return t('ws.imx.hv_s_none'); if (p.submittedAt) return t('ws.imx.hv_s_sub', { n: p.count }); return p.drafted ? t('ws.imx.hv_s_draft') : t('ws.imx.hv_s_wait'); };

  const lock = flagLock('web_api') as { inc: string[] } | null;   // I-06: the hosted viewer is a server feature of a paid edition; the rest of the Web tab (the offline form) stays
  if (lock) return <Sec title={t('ws.imx.hv_title')} testid="f67-hv"><div className="c8-banner warn" data-testid="f67-hv-locked"><Chip kind="warn">{t('ws.imx.hv_locked_tag')}</Chip> <Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> <span>{t('ws.imx.hv_locked')}{lock.inc.length ? ' ' + t('ws.imx.hv_locked_in', { ed: lock.inc.map(e => t('ws.ed.tag_' + e)).join(', ') }) : ''}</span></div></Sec>;
  if (!data) return <Sec title={t('ws.imx.hv_title')} testid="f67-hv"><div className="c4-note">{t('ws.imx.tg_loading')}</div></Sec>;
  if (data.off) return <Sec title={t('ws.imx.hv_title')} testid="f67-hv"><div className="c8-banner warn" data-testid="f67-hv-noserver"><Chip kind="warn">{t('ws.imx.tg_disabled')}</Chip> <span>{t('ws.imx.hv_no_server')}</span></div></Sec>;
  return (
    <Sec title={t('ws.imx.hv_title')} testid="f67-hv">
      <div className="c4-note">{t('ws.imx.hv_intro')}</div>
      <div role="radiogroup" aria-labelledby="f67-hv-auth-l" className="c8-bar" data-testid="f67-hv-auth">
        <span className="c4-sub" id="f67-hv-auth-l">{t('ws.imx.hv_auth')}</span>
        {['codes', 'users'].map(a => (
          <label key={a} className="c4-sub"><input type="radio" name="f67-hv-auth" value={a} checked={auth === a} disabled={viewer || busy || (a === 'users' && !hosted)} aria-describedby="f67-hv-auth-help" onChange={() => setAuth(a)} data-testid={'f67-hv-auth-' + a} /> {t('ws.imx.hv_auth_' + a)}</label>))}
      </div>
      <div className="c4-note" id="f67-hv-auth-help" data-testid="f67-hv-auth-help">{t('ws.imx.hv_auth_help_' + auth)} {t(hosted ? 'ws.imx.hv_auth_rec_hosted' : 'ws.imx.hv_auth_rec_local')}{hosted ? '' : ' ' + t('ws.imx.hv_auth_nosrv')}</div>
      <div className="c8-bar">
        <label className="c4-sub" htmlFor="f67-hv-slug">{t('ws.imx.hv_slug')}</label>
        <input id="f67-hv-slug" type="text" value={slug} disabled={viewer || busy} onChange={e => setSlug(e.target.value.toLowerCase())} data-testid="f67-hv-slug" />
        <span className="c4-mono" data-testid="f67-hv-url">{url}</span>
        {site ? <a className="c4-btn" href={'/view/' + slug} target="_blank" rel="noopener noreferrer" data-testid="f67-hv-open">{t('ws.imx.hv_open')}</a> : null}
      </div>
      <table className="c4-tbl" data-testid="f67-hv-users">
        <thead><tr><th>{t('ws.round.manager')}</th><th>{t('ws.round.access')}</th><th>{t(byMail ? 'ws.imx.hv_mail' : 'ws.imx.tg_user')}</th>{byMail ? null : <th>{t('ws.imx.hv_code')}</th>}<th>{t('ws.round.state')}</th></tr></thead>
        <tbody>{mgrs.map(m => (
          <tr key={m.id} data-testid={'f67-hv-mgr-' + m.id}>
            <td>{m.name || m.id} <span className="c4-note">{m.phase}</span></td>
            <td><Chip kind={m.access === 'view' ? 'warn' : 'info'}>{t('ws.round.a_' + m.access)}</Chip></td>
            {byMail ? (
              <td><input type="email" autoComplete="off" value={u(m).mail} disabled={viewer || busy} aria-label={t('ws.imx.hv_mail') + ' ' + (m.name || m.id)} onChange={e => set(m, { mail: e.target.value })} data-testid={'f67-hv-mail-' + m.id} /></td>
            ) : (
              <React.Fragment>
                <td><input type="text" value={u(m).user} disabled={viewer || busy} aria-label={t('ws.imx.tg_user') + ' ' + (m.name || m.id)} onChange={e => set(m, { user: e.target.value })} data-testid={'f67-hv-user-' + m.id} /></td>
                <td><input type="text" autoComplete="off" value={u(m).code} placeholder={published(m) ? t('ws.imx.tg_kept') : ''} disabled={viewer || busy} aria-label={t('ws.imx.hv_code') + ' ' + (m.name || m.id)} onChange={e => set(m, { code: e.target.value })} data-testid={'f67-hv-code-' + m.id} />
                  <Btn onClick={() => gen(m)} disabled={viewer || busy} data-testid={'f67-hv-gen-' + m.id}>{t('ws.imx.hv_gen')}</Btn></td>
              </React.Fragment>
            )}
            <td data-testid={'f67-hv-state-' + m.id}>{state(m)}</td>
          </tr>))}</tbody>
      </table>
      <div className="c4-note" data-testid="f67-hv-codes-note">{t(byMail ? 'ws.imx.hv_mail_note' : 'ws.imx.hv_codes_note')}</div>
      <div className="c8-bar">
        <Btn kind="primary" onClick={publish} disabled={viewer || busy || !mgrs.length} data-testid="f67-hv-publish">{site ? t('ws.imx.hv_republish') : t('ws.imx.hv_publish')}</Btn>
        <Btn onClick={fetchReturns} disabled={viewer || busy || !site} data-testid="f67-hv-fetch">{t('ws.imx.hv_fetch')}</Btn>
        <Btn onClick={copyList} disabled={!mgrs.some(m => (byMail ? u(m).mail : u(m).code))} data-testid="f67-hv-copy">{t('ws.imx.hv_copy')}</Btn>
        <span className="c4-grow" />
        {site ? <Btn kind={ask ? 'danger' : ''} onClick={unpublish} disabled={viewer || busy} data-testid="f67-hv-unpublish">{ask ? t('ws.imx.hv_unpublish_ask') : t('ws.imx.hv_unpublish')}</Btn> : null}
      </div>
      {err ? <div className="c8-banner bad" role="alert" data-testid="f67-hv-error"><span>{err}</span></div> : null}
      {notes.length ? <div className="c4-note" data-testid="f67-hv-notes"><b>{t('ws.imx.hv_notes')}</b>{notes.map((n, i) => <div key={i}>{n.who} · {n.id}: {[n.note, n.rem != null ? t('ws.imx.hv_rem', { n: n.rem }) : ''].filter(Boolean).join(' · ')}</div>)}</div> : null}
      <div className="c4-note"><Chip kind="warn">{t('ws.imx.tg_assumed')}</Chip> {t('ws.imx.hv_assumed')}</div>
    </Sec>
  );
}
