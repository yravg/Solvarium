// F65 Publish: a version as a self-contained read-only page or offline ZIP (Gantt pages, table, dashboard, notes and progress forms), an optional hosting
// target (upload, check, download notes, delete), and the way back: notes by activity id and progress proposals, reviewed before they touch the plan.
import React, { useState } from 'react';
import { viewerHtml, publishZip, parseNotes, acceptNotes, parseProposals, applyProposals, webStore, PAGE_SIZES, planName, PUBLISH_ACTIONS, ROLE_COLS, roleKey, canPublish } from '../logic/publish.js';
import { mintToken, commentsApi, pageUrl } from '../logic/clientLink.js';
import { useT, useRev, Chip, Btn, Sec, Tabs, DropZone, download, exportCtx } from './c07kit.tsx';
import type { C07Api } from './c07kit.tsx';
import { printHtml } from './c08kit.tsx';
import { readAccount, savedOrg, pickOrg } from '../../projects/account.js';
import F65Targets from './F65Targets.tsx';
import { addStrings } from '../../i18n/index.js';
import pl3c from '../../i18n/ws/pl3c.json' with { type: 'json' };
addStrings(pl3c);

interface StoredNote {
  text: string;
  by: string;
  at: string;
}

interface ParsedNote extends StoredNote {
  activity: string;
  known: boolean;
}

interface NotesResult {
  ok: boolean;
  error?: string;
  notes: ParsedNote[];
  unknown: unknown[];
}

interface ProposalItem {
  activity: string;
  actualStart?: string;
  actualFinish?: string;
  percent?: number | null;
  known: boolean;
  problems: string[];
}

interface ProposalsResult {
  ok: boolean;
  error?: string;
  proposals: ProposalItem[];
}

interface F65Ext {
  notes?: Record<string, StoredNote[]>;
  [k: string]: unknown;
}

interface StatusMsg {
  kind: 'good' | 'warn' | 'bad';
  text: string;
  url?: string;
  state?: string;
}

interface F65Api extends C07Api {
  prefs: (id: string) => { get: <T>(k: string, fallback: T) => T; set: (k: string, val: unknown) => void };
  role: () => string;
  log: (kind: string, title: string, detail: string) => void;
  toast: (msg: string) => void;
  commit: (project: unknown, label: string) => { ok?: boolean; error?: string } | null | undefined;
  org?: () => string | null;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
}

const dec = (b: Uint8Array) => new TextDecoder().decode(b);

export default function F65Window({ api }: { api: F65Api }) {
  const t = useT(api), prefs = api.prefs('F65');
  useRev(api);
  const project = api.project();
  const [tab, setTab] = useState('publish');
  const [o, setO] = useState({ scope: 'pack', plan: 'auto', pageSize: '', title: '', dataDay: '', progressIds: '', notesUrl: '' });
  const [preview, setPreview] = useState<string | null>(null);
  const [web, setWeb] = useState({ base: prefs.get('base', ''), slug: '', token: '' });
  const [showTargets, setShowTargets] = useState(false);
  React.useEffect(() => {
    void readAccount().then(({ me, state }) => setShowTargets(state === 'none' || me?.admin === true));
  }, []);
  const [webMsg, setWebMsg] = useState<StatusMsg | null>(null);
  const [revokePath, setRevokePath] = useState('');
  const [clientMsg, setClientMsg] = useState<StatusMsg | null>(null);
  const [notes, setNotes] = useState<NotesResult | null>(null);
  const [props, setProps] = useState<ProposalsResult | null>(null);
  const role = api.role(), viewer = !canPublish(role, 'upload');
  const ext: F65Ext = (api.ext('F65') as F65Ext | null | undefined) || {};
  const slug = web.slug || String(project.name || 'plan').replace(/[^\w.-]+/g, '_');
  const ctx = () => exportCtx(api);
  const hasLev = (() => { const c = exportCtx(api); return !!(c.res && (c.res as { S?: unknown }).S && c.res !== c.cpm); })();
  const opts = () => ({
    scope: o.scope, plan: o.plan, pageSize: o.pageSize, title: o.title || undefined, dataDay: o.dataDay === '' ? undefined : +o.dataDay,
    notes: Object.entries(ext.notes || {}).flatMap(([activity, list]) => list.map(n => ({ activity, ...n }))),
    progressIds: o.progressIds.split(/[\s,;]+/).filter(Boolean), notesUrl: o.notesUrl || '',
  });
  const setW = (patch: Partial<typeof web>) => { setWeb(w => ({ ...w, ...patch })); if (patch.base != null) prefs.set('base', patch.base); };

  const html = (extra?: Record<string, unknown>): string => viewerHtml(ctx(), { ...opts(), ...(extra || {}) });
  const dlPage = () => { const h = html(); download(api, slug + '.html', new TextEncoder().encode(h), 'text/html'); api.log('export', t('f65_title'), slug + '.html'); };
  const revoke = async () => {
    if (!revokePath) return;
    try {
      const r = await fetch(revokePath, { method: 'DELETE' });
      if (!r.ok) { api.toast(t('f65_web_fail', { status: r.status })); return; }
      setRevokePath('');
      setClientMsg({ kind: 'good', text: t('f65_revoked') });
    } catch (e) { api.toast(t('f65_web_err', { e: String(e) })); }
  };
  const mintClientLink = async () => {
    if (viewer) return;
    const token = mintToken();
    const base = (typeof location !== 'undefined' && location.origin) || 'http://localhost:33033';
    const commentsUrl = commentsApi(base, token);
    const page = html({ clientLink: { token, commentsUrl, comments: [] } });
    try {
      const { me } = await readAccount();
      const org = pickOrg(me, savedOrg(localStorage))?.id;
      if (org) {
        const template = document.createElement('template');
        template.innerHTML = html({ scope: 'pack', notes: [], notesUrl: '', progressIds: [], clientLink: null });
        const published = Array.from(template.content.querySelectorAll('h1, #tbl'), el => el.outerHTML).join('');
        const r = await fetch('/api/orgs/' + encodeURIComponent(org) + '/client-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ html: published, title: o.title || project.name || 'Schedule', token }) });
        if (!r.ok) { api.toast(t('f65_web_fail', { status: r.status })); return; }
        setRevokePath('/api/orgs/' + encodeURIComponent(org) + '/client-link/' + token);
        const url = base + '/#client-review=' + token;
        setClientMsg({ kind: 'good', text: t('f65_client_ok', { url }), url });
        api.log('export', t('f65_client_h'), slug);
        return;
      }
    } catch (e) { api.toast(t('f65_web_err', { e: String(e) })); return; }
    const url = pageUrl(base, token);
    download(api, slug + '-client.html', new TextEncoder().encode(page), 'text/html');
    setClientMsg({ kind: 'good', text: t('f65_client_local', { url }), url });
  };
  const dlZip = () => { const z = publishZip(ctx(), opts()); download(api, z.name, z.bytes, 'application/zip'); api.log('export', t('f65_title'), z.name); };
  const doPreview = () => setPreview(html());
  const store = () => webStore(web.base, slug, { token: web.token, fetchFn: (...a: Parameters<typeof fetch>) => window.fetch(...a) });
  const webDo = async (what: string) => {
    if (viewer) return;
    if (!web.base) { setWebMsg({ kind: 'bad', text: t('f65_web_nobase') }); return; }
    try {
      const s = store();
      if (what === 'upload') {
        const r = await s.upload(html());
        setWebMsg(r.ok ? { kind: 'good', text: t('f65_web_up', { url: r.url, status: r.status }), url: r.url, state: t('f65_web_state', { at: new Date().toTimeString().slice(0, 5), layout: planName(ctx(), o.plan), dd: o.dataDay === '' ? String((Number(project.dataDate) || 0) | 0) : o.dataDay }) } : { kind: 'bad', text: t('f65_web_fail', { status: r.status }) });
      }
      else if (what === 'check') { const r = await s.check(); setWebMsg({ kind: r.ok ? 'good' : 'warn', text: r.ok ? t('f65_web_open', { status: r.status }) : t('f65_web_closed', { status: r.status }) }); }
      else if (what === 'delete') { const r = await s.remove(); const c = await s.check(); setWebMsg({ kind: r.ok ? 'good' : 'bad', text: r.ok ? t('f65_web_deleted', { status: c.status }) : t('f65_web_fail', { status: r.status }) }); }
      else if (what === 'notes') { const r = await s.downloadNotes(); if (!r.ok) { setWebMsg({ kind: 'warn', text: t('f65_web_nonotes', { status: r.status }) }); return; } setNotes(parseNotes(r.text, project)); setTab('notes'); setWebMsg({ kind: 'good', text: t('f65_web_notes') }); }
    } catch (e: unknown) {
      const err = e as { message?: string } | null | undefined;
      setWebMsg({ kind: 'bad', text: t('f65_web_err', { e: String((err && err.message) || e) }) });
    }
  };
  const readNotes = (fs: Array<{ bytes: Uint8Array }>) => setNotes(parseNotes(dec(fs[0].bytes), project));
  const accept = () => { if (!notes) return; const r = acceptNotes(ext, notes.notes); api.setExt('F65', r.ext, t('f65_accept_notes')); api.toast(t('f65_accepted', { n: r.added })); setNotes(null); };
  const readProps = (fs: Array<{ bytes: Uint8Array }>) => setProps(parseProposals(dec(fs[0].bytes), project));
  const acceptProps = () => {
    if (!props) return;
    const ok = props.proposals.filter(p => p.known && !p.problems.length), r = applyProposals(project, ctx().startISO, ok);
    const res = api.commit(r.project, t('f65_accept_progress'));
    if (res && res.ok) { api.toast(t('f65_applied', { n: r.applied.length, d: r.dataDate })); setProps(null); } else api.toast((res && res.error) || t('f65_apply_fail'));
  };
  const accepted = Object.entries(ext.notes || {});
  const okCount = props && props.ok ? props.proposals.filter(p => p.known && !p.problems.length).length : 0;

  return (
    <div className="c7" data-testid="f65">
      <div className="c7-head"><span className="c7-title">{t('f65_title')}</span><span className="c7-sub">{project.name}</span><span className="c7-grow" /><Chip kind="info">{t('f65_offline')}</Chip></div>
      <Tabs tabs={[['publish', t('f65_tab_publish')], ['web', t('f65_tab_web')], ['notes', t('f65_tab_notes')], ['progress', t('f65_tab_progress')]]} value={tab} onChange={setTab} testid="f65-tab" />
      <div className="c7-body">
        {tab === 'publish' ? (
          <>
            <Sec title={t('f65_options')} testid="f65-options">
              <div className="c7-row">
                <label className="c7-lab">{t('f65_scope')}<select value={o.scope} onChange={e => setO({ ...o, scope: e.target.value })} data-testid="f65-scope"><option value="pack">{t('f65_scope_pack')}</option><option value="gantt">{t('f65_scope_gantt')}</option></select></label>
                <label className="c7-lab">{t('f65_layout')}<select value={o.plan} onChange={e => setO({ ...o, plan: e.target.value })} data-testid="f65-layout"><option value="auto">{t('f65_plan_auto')}</option><option value="cpm">{t('f65_plan_cpm')}</option><option value="levelled" disabled={!hasLev}>{t('f65_plan_lev')}{hasLev ? '' : ' (' + t('f65_plan_nolev') + ')'}</option></select></label>
                <label className="c7-lab">{t('f65_page')}<select value={o.pageSize} onChange={e => setO({ ...o, pageSize: e.target.value })} data-testid="f65-page">{Object.entries(PAGE_SIZES as Record<string, string>).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label className="c7-lab">{t('f65_title_l')}<input type="text" value={o.title} placeholder={project.name} onChange={e => setO({ ...o, title: e.target.value })} data-testid="f65-title-in" /></label>
                <label className="c7-lab">{t('f65_dd')}<input type="number" min="0" value={o.dataDay} placeholder={String((Number(project.dataDate) || 0) | 0)} onChange={e => setO({ ...o, dataDay: e.target.value })} data-testid="f65-dd" /></label>
              </div>
              {o.scope === 'pack' ? <div className="c7-row"><label className="c7-lab" style={{ flex: 1 }}>{t('f65_prog_ids')}<input type="text" value={o.progressIds} placeholder="A4, A5, A6" onChange={e => setO({ ...o, progressIds: e.target.value })} data-testid="f65-prog-ids" /></label>
                <label className="c7-lab" style={{ flex: 1 }}>{t('f65_notes_url')}<input type="text" value={o.notesUrl} placeholder="https://" onChange={e => setO({ ...o, notesUrl: e.target.value })} data-testid="f65-notes-url" /></label></div> : null}
              <div className="c7-note" data-testid="f65-statement">{t('f65_statement')}</div>
              <div className="c7-row"><Btn kind="primary" onClick={dlPage} data-testid="f65-dl-page">{t('f65_dl_page')}</Btn><Btn onClick={dlZip} data-testid="f65-dl-zip">{t('f65_dl_zip')}</Btn><Btn onClick={() => printHtml(html())} data-testid="f65-pdf">{api.t('ws.pl3c.share_pdf')}</Btn><Btn onClick={doPreview} data-testid="f65-preview">{t('f65_preview')}</Btn></div>
            </Sec>
            {preview ? <Sec title={t('f65_preview')} testid="f65-preview-sec"><iframe className="c7-frame" title={t('f65_preview')} sandbox="allow-scripts" srcDoc={preview} data-testid="f65-frame" /></Sec> : null}
          </>
        ) : null}

        {tab === 'web' ? (
          <Sec title={t('f65_web_h')} testid="f65-web">
            <div className="c7-note">{t('f65_web_n')}</div>
            <div className="c7-row">
              <label className="c7-lab" style={{ flex: 2 }}>{t('f65_web_base')}<input type="text" value={web.base} placeholder="https://example.org/plans" onChange={e => setW({ base: e.target.value })} data-testid="f65-web-base" /></label>
              <label className="c7-lab">{t('f65_web_slug')}<input type="text" value={web.slug} placeholder={slug} onChange={e => setW({ slug: e.target.value })} data-testid="f65-web-slug" /></label>
              <label className="c7-lab">{t('f65_web_token')}<input type="password" value={web.token} autoComplete="off" onChange={e => setW({ token: e.target.value })} data-testid="f65-web-token" /></label>
            </div>
            {viewer ? <div className="c7-note" data-testid="f65-viewer">{t('f65_viewer')}</div> : null}
            <div className="c7-row">
              <Btn kind="primary" disabled={viewer} onClick={() => webDo('upload')} data-testid="f65-web-upload">{t('f65_web_upload')}</Btn>
              <Btn disabled={viewer} onClick={() => webDo('check')} data-testid="f65-web-check">{t('f65_web_check')}</Btn>
              <Btn disabled={viewer} onClick={() => webDo('notes')} data-testid="f65-web-notes">{t('f65_web_dl_notes')}</Btn>
              <Btn disabled={viewer} onClick={() => webDo('delete')} data-testid="f65-web-delete">{t('f65_web_delete')}</Btn>
            </div>
            {webMsg ? <Sec kind={webMsg.kind} testid="f65-web-msg"><span data-testid="f65-web-msg-text">{webMsg.text}</span>{webMsg.state ? <div className="c7-note" data-testid="f65-web-state">{webMsg.state}</div> : null}</Sec> : null}
            <Sec title={t('f65_client_h')} testid="f65-client">
              <div className="c7-note">{t('f65_client_n')}</div>
              <div className="c7-row">{revokePath && <Btn onClick={revoke} data-testid="f65-revoke">{t('f65_revoke')}</Btn>}{!viewer && <Btn kind="primary" onClick={mintClientLink} data-testid="f65-client-mint">{t('f65_client_mint')}</Btn>}</div>
              {clientMsg ? <Sec kind={clientMsg.kind} testid="f65-client-msg"><span data-testid="f65-client-msg-text">{clientMsg.text}</span>{clientMsg.url ? <div className="c7-note" data-testid="f65-client-url">{clientMsg.url}</div> : null}</Sec> : null}
            </Sec>
            {showTargets && !viewer && <F65Targets api={api} html={html} name={slug} viewer={viewer} />}
            <Sec title={t('f65_matrix_h')} testid="f65-matrix">
              <table className="c7-tbl"><thead><tr><th>{t('f65_matrix_action')}</th>{(ROLE_COLS as string[]).map(r => <th key={r} data-testid={'f65-role-' + r} style={roleKey(role) === r ? { fontWeight: 800 } : undefined}>{t('f65_role_' + r)}{roleKey(role) === r ? ' (' + t('f65_you') + ')' : ''}</th>)}</tr></thead>
                <tbody>{(PUBLISH_ACTIONS as Array<{ id: string; roles: boolean[] }>).map(a => <tr key={a.id} data-testid={'f65-mx-' + a.id}><td>{t('f65_act_' + a.id)}</td>{a.roles.map((y, i) => <td key={i} data-testid={'f65-mx-' + a.id + '-' + ROLE_COLS[i]}><Chip kind={y ? 'good' : 'na'}>{y ? t('f65_yes') : t('f65_no')}</Chip></td>)}</tr>)}</tbody></table>
              <div className="c7-note">{t('f65_matrix_n')}</div>
            </Sec>
          </Sec>
        ) : null}

        {tab === 'notes' ? (
          <>
            <Sec title={t('f65_notes_h')} testid="f65-notes">
              <DropZone onFiles={readNotes} label={t('f65_notes_drop')} accept=".json" multiple={false} testid="f65-notes-drop" />
              {notes && !notes.ok ? <div className="c7-note" data-testid="f65-notes-error" style={{ marginTop: 8 }}>{notes.error}</div> : null}
              {notes && notes.ok ? (
                <>
                  <div className="c7-scroll" style={{ margin: '8px 0' }}><table className="c7-tbl" data-testid="f65-notes-table"><thead><tr><th>{t('f65_c_act')}</th><th>{t('f65_c_by')}</th><th>{t('f65_c_at')}</th><th>{t('f65_c_note')}</th></tr></thead>
                    <tbody>{notes.notes.map((n, i) => <tr key={i}><td className="c7-mono">{n.activity} {n.known ? '' : <Chip kind="bad">{t('f65_unknown')}</Chip>}</td><td>{n.by}</td><td>{n.at}</td><td>{n.text}</td></tr>)}</tbody></table></div>
                  <div className="c7-row"><Btn kind="primary" disabled={viewer || !notes.notes.some(n => n.known)} onClick={accept} data-testid="f65-notes-accept">{t('f65_accept_notes')}</Btn><span className="c7-note">{t('f65_notes_n', { n: notes.notes.length, u: notes.unknown.length })}</span></div>
                </>
              ) : null}
            </Sec>
            <Sec title={t('f65_accepted_h', { n: accepted.reduce((s, [, l]) => s + l.length, 0) })} testid="f65-accepted">
              {!accepted.length ? <div className="c7-note">{t('f65_accepted_none')}</div> : accepted.map(([id, list]) => <div key={id} data-testid={'f65-acc-' + id}><b className="c7-mono">{id}</b> {list.map((n, i) => <div key={i} className="c7-note">· {n.text} <i>{n.by} {n.at}</i></div>)}</div>)}
            </Sec>
          </>
        ) : null}

        {tab === 'progress' ? (
          <Sec title={t('f65_prog_h')} testid="f65-progress">
            <div className="c7-note">{t('f65_prog_n')}</div>
            <DropZone onFiles={readProps} label={t('f65_prog_drop')} accept=".json" multiple={false} testid="f65-prog-drop" />
            {props && !props.ok ? <div className="c7-note" data-testid="f65-prog-error" style={{ marginTop: 8 }}>{props.error}</div> : null}
            {props && props.ok ? (
              <>
                <div className="c7-scroll" style={{ margin: '8px 0' }}><table className="c7-tbl" data-testid="f65-prog-table"><thead><tr><th>{t('f65_c_act')}</th><th>{t('f65_c_start')}</th><th>{t('f65_c_finish')}</th><th className="n">%</th><th>{t('f65_c_check')}</th></tr></thead>
                  <tbody>{props.proposals.map((p, i) => <tr key={i} data-testid={'f65-prop-' + p.activity}><td className="c7-mono">{p.activity}</td><td>{p.actualStart || '-'}</td><td>{p.actualFinish || '-'}</td><td className="n">{p.percent ?? '-'}</td><td>{p.problems.length ? <Chip kind="bad">{p.problems.join(', ')}</Chip> : <Chip kind="good">{t('f65_ok')}</Chip>}</td></tr>)}</tbody></table></div>
                <div className="c7-row"><Btn kind="primary" disabled={viewer || !okCount} onClick={acceptProps} data-testid="f65-prog-accept">{t('f65_prog_accept', { n: okCount })}</Btn><span className="c7-note">{t('f65_prog_stage')}</span></div>
              </>
            ) : null}
          </Sec>
        ) : null}
      </div>
    </div>
  );
}
