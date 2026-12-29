// F92 Help pages (A-05): Hotkeys, API description, What's new and Support as tabs of one window. Opened by the Help menu with props.page.
// The pages link to the windows that hold the content (F28, F30, F70, F38); only the diagnostics and the release highlights are written here.
import React, { useEffect, useMemo, useState } from 'react';
import changelog from '../../../../CHANGELOG.md?raw';
import { tr, getLocale } from '../../i18n/index.js';
import { APP_VERSION } from '../../version.js';
import * as K from '../logic/keys.js';
import { PAGES, pageOf, HOTKEYS, apiRows, highlightsFor, topSection, SUPPORT_PREF, supportLink, diagnostics, modeOf } from '../logic/helpPages.js';
import { ROUTES, openApi } from '../logic/hostedApi.js';
import { registry } from '../logic/cmdRegistry.js';
import * as AD from '../logic/apiDoc.js';
import { copyText } from './c10kit.tsx';
import { usePref } from './c12kit.tsx';
import { download } from './c07kit.tsx';
import { injectCss } from './injectCss.ts';
import css from './w3win.css?inline';
import type { WinApi, WinWindowProps } from './winApi.ts';

injectCss('w3win', css);

const TAB_KEY = { hotkeys: 'ws.uiam.hotkeys', api: 'ws.uiam.api', news: 'ws.uiam.news', support: 'ws.uiam.support' };

export default function F92Window({ api, props }: WinWindowProps) {
  const app = api.app, want = pageOf(props && props.page);
  const [page, setPage] = useState(want);
  useEffect(() => { setPage(want); }, [props]); // the Help menu opens this window again with another page
  const has = (id: any) => !!(app.wsFeature && app.wsFeature(id));
  return (
    <div className="w3" data-testid="f92">
      <div className="w3-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
        {PAGES.map((p: any) => <button type="button" key={p} role="tab" className="w3-tab" aria-selected={page === p ? 'true' : 'false'} data-testid={'f92-tab-' + p} onClick={() => setPage(p)}>{tr((TAB_KEY as any)[p])}</button>)}
      </div>
      <div className="w3-body" role="tabpanel">
        {page === 'hotkeys' ? <Hotkeys app={app} has={has} /> : null}
        {page === 'api' ? <Api api={api} app={app} has={has} /> : null}
        {page === 'news' ? <News app={app} has={has} /> : null}
        {page === 'support' ? <Support api={api} /> : null}
      </div>
    </div>
  );
}

function Hotkeys({ app, has }: any) {
  const platform = useMemo(() => K.detectPlatform(), []);
  return (
    <div data-testid="f92-hotkeys">
      <h3>{tr('ws.uia.a5_hk_title')}</h3>
      <table>
        <thead><tr><th>{tr('ws.uia.a5_hk_key')}</th><th>{tr('ws.uia.a5_hk_act')}</th></tr></thead>
        <tbody>{HOTKEYS.map((r: any) => (
          <tr key={r.id} data-testid={'f92-hk-' + r.id}>
            <td>{r.keys.map((k: any, i?: any) => <React.Fragment key={k}>{i ? ' / ' : ''}<kbd>{K.formatCombo(k, platform)}</kbd></React.Fragment>)}</td>
            <td>{tr('ws.uia.a5_hk_' + r.id)}</td>
          </tr>
        ))}</tbody>
      </table>
      <div style={{ marginTop: 10 }}>
        <button type="button" className="btn sm" disabled={!has('F28')} data-testid="f92-open-f28" onClick={() => app.wsOpen('F28', { tab: 'keys' })}>{tr('ws.uia.a5_hk_open')}</button>
      </div>
      <p className="note">{tr('ws.uia.a5_hk_note')}</p>
    </div>
  );
}

const SHOWN = 60;
const selectStyle = { maxWidth: 220 };

// The generated part: endpoints from the OpenAPI document, script commands from the registry. The built-in reference is the default; reading the live
// /api/openapi.json of this server is a toggle (off), and a failed read falls back to the built-in list and says so.
function Api({ api, app, has }: any) {
  const rows = apiRows(has);
  const [live, setLive] = usePref(api, 'F92', 'live', false);
  const built = useMemo(() => AD.endpointsOf(openApi(ROUTES, { version: APP_VERSION })), []);
  const [eps, setEps] = useState(built), [src, setSrc] = useState('built'), [loading, setLoading] = useState(false);
  const cmds = useMemo(() => registry(), []);
  const groups = useMemo(() => AD.commandGroups(cmds), [cmds]);
  const [q, setQ] = useState(''), [tag, setTag] = useState(''), [cq, setCq] = useState(''), [grp, setGrp] = useState(''), [more, setMore] = useState(SHOWN), [msg, setMsg] = useState('');
  useEffect(() => {
    if (!live) { setEps(built); setSrc('built'); setLoading(false); return undefined; }
    let on = true;
    setLoading(true);
    fetch('/api/openapi.json').then((r: any) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: any) => {
      const e = AD.endpointsOf(d);
      if (!e.length) throw new Error('empty');
      if (on) { setEps(e); setSrc('live'); }
    }).catch(() => { if (on) { setEps(built); setSrc('failed'); } }).finally(() => { if (on) setLoading(false); });
    return () => { on = false; };
  }, [live, built]);
  const epShown = AD.filterEndpoints(eps, { q, tag }), cmdShown = AD.filterCommands(cmds, { q: cq, group: grp });
  const md = () => AD.apiMarkdown(eps, cmds, { title: 'Solvarium API ' + APP_VERSION, source: tr('ws.uia.a5_api_src_' + src) });
  const copyMd = () => copyText(md()).then((ok: any) => setMsg(ok ? tr('ws.uia.a5_api_copied') : tr('ws.uia.a5_api_blocked')));
  return (
    <div data-testid="f92-api">
      <h3>{tr('ws.uiam.api')}</h3>
      <p className="note">{tr('ws.uia.a5_api_lead')}</p>
      <table>
        <thead><tr><th>{tr('ws.uia.a5_api_sec')}</th><th>{tr('ws.uia.a5_api_from')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>{rows.map((r: any) => (
          <tr key={r.id} data-testid={'f92-api-' + r.id}>
            <td>{tr('ws.uia.a5_api_' + r.id + '_s')}</td>
            <td>{tr('ws.uia.a5_api_' + r.id + '_f')}{r.ok ? null : <span className="why" id={'f92-api-why-' + r.id}>{tr('ws.uia.a5_api_off')}</span>}</td>
            <td><button type="button" className="btn sm" disabled={!r.ok} aria-describedby={r.ok ? undefined : 'f92-api-why-' + r.id} data-testid={'f92-api-open-' + r.id} onClick={() => app.wsOpen(r.win, r.props)}>{tr('ws.uia.a5_api_open')}</button></td>
          </tr>
        ))}</tbody>
      </table>
      <p className="note">{tr('ws.uia.a5_api_note')}</p>

      <h4>{tr('ws.uia.a5_api_gen')}</h4>
      <p className="note">{tr('ws.uia.a5_api_gen_note')}</p>
      <div className="w3-bar">
        <label><input type="checkbox" checked={!!live} onChange={(e: any) => setLive(e.target.checked)} data-testid="f92-api-live" aria-describedby="f92-api-live-help" /> {tr('ws.uia.a5_api_live')}</label>
        <span className="sp" />
        <button type="button" className="btn sm" onClick={copyMd} data-testid="f92-api-copy">{tr('ws.uia.a5_api_copy')}</button>
        <button type="button" className="btn sm" onClick={() => download(api, 'solvarium-api.md', md(), 'text/markdown')} data-testid="f92-api-dl">{tr('ws.uia.a5_api_dl')}</button>
      </div>
      <p className="note" id="f92-api-live-help">{tr('ws.uia.a5_api_live_help')}</p>
      <div role="status" className="note" data-testid="f92-api-src">{tr('ws.uia.a5_api_src_' + src)}{msg ? ' ' + msg : ''}</div>

      <h4>{tr('ws.uia.a5_api_eps', { n: eps.length })}</h4>
      <div className="w3-bar">
        <input type="search" value={q} onChange={(e: any) => setQ(e.target.value)} placeholder={tr('ws.uia.a5_api_search')} aria-label={tr('ws.uia.a5_api_search')} data-testid="f92-ep-q" />
        <select value={tag} onChange={(e: any) => setTag(e.target.value)} aria-label={tr('ws.uia.a5_api_tag')} style={selectStyle} data-testid="f92-ep-tag">
          <option value="">{tr('ws.uia.a5_api_alltags')}</option>{AD.tagsOf(eps).map((x: any) => <option key={x} value={x}>{x}</option>)}
        </select>
        <span className="note" data-testid="f92-ep-count">{tr('ws.uia.a5_api_count', { n: epShown.length, m: eps.length })}</span>
      </div>
      {loading ? (
        <div aria-busy="true" data-testid="f92-api-loading"><div className="w3-skel" /><div className="w3-skel short" /><div className="note" role="status">{tr('ws.uia.a5_api_loading')}</div></div>
      ) : (<>
      <table data-testid="f92-ep-table">
        <thead><tr><th>{tr('ws.uia.a5_api_method')}</th><th>{tr('ws.uia.a5_api_path')}</th><th>{tr('ws.uia.a5_api_summary')}</th><th>{tr('ws.uia.a5_api_auth')}</th></tr></thead>
        <tbody>{epShown.map((e: any) => (
          <tr key={e.method + e.path} data-testid="f92-ep-row" data-route={e.method + ' ' + e.path}>
            <td><kbd>{e.method}</kbd></td><td><code>{e.path}</code></td><td>{e.summary}</td><td>{e.auth}{e.role ? ' · ' + e.role : ''}</td>
          </tr>
        ))}</tbody>
      </table>
      {!epShown.length ? <div className="empty" data-testid="f92-ep-none">{tr('ws.uia.a5_api_none')}</div> : null}
      </>)}

      <h4>{tr('ws.uia.a5_api_cmds', { n: cmds.length })}</h4>
      <div className="w3-bar">
        <input type="search" value={cq} onChange={(e: any) => { setCq(e.target.value); setMore(SHOWN); }} placeholder={tr('ws.uia.a5_api_search_cmd')} aria-label={tr('ws.uia.a5_api_search_cmd')} data-testid="f92-cmd-q" />
        <select value={grp} onChange={(e: any) => { setGrp(e.target.value); setMore(SHOWN); }} aria-label={tr('ws.uia.a5_api_group')} style={selectStyle} data-testid="f92-cmd-group">
          <option value="">{tr('ws.uia.a5_api_allgroups')}</option>{groups.map((g: any) => <option key={g.id} value={g.id}>{g.label + ' (' + g.n + ')'}</option>)}
        </select>
        <span className="note" data-testid="f92-cmd-count">{tr('ws.uia.a5_api_count', { n: cmdShown.length, m: cmds.length })}</span>
      </div>
      <table data-testid="f92-cmd-table">
        <thead><tr><th>{tr('ws.uia.a5_api_command')}</th><th>{tr('ws.uia.a5_api_params')}</th><th>{tr('ws.uia.a5_api_status')}</th></tr></thead>
        <tbody>{cmdShown.slice(0, more).map((c: any, i?: any) => (
          <tr key={c.name + ':' + i} data-testid="f92-cmd-row" data-command={c.name}>
            <td><code>{c.name}</code></td><td><code>{c.signature}</code></td><td>{tr('ws.uia.a5_api_st_' + c.status)}</td>
          </tr>
        ))}</tbody>
      </table>
      {cmdShown.length > more ? <p><button type="button" className="btn sm" onClick={() => setMore((x: any) => x + SHOWN)} data-testid="f92-cmd-more">{tr('ws.uia.a5_api_more', { n: more, m: cmdShown.length })}</button></p> : null}
      {!cmdShown.length ? <div className="empty" data-testid="f92-cmd-none">{tr('ws.uia.a5_api_none')}</div> : null}
    </div>
  );
}

function News({ app, has }: any) {
  const section = useMemo(() => topSection(changelog), []);
  const items = highlightsFor(section);
  return (
    <div data-testid="f92-news">
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 10 }}>{tr('ws.uiam.news')}<span className="pill" data-testid="f92-news-ver">{tr('ws.uia.a5_wn_ver', { v: APP_VERSION })}</span></h3>
      {items.length ? (
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 10 }}>
          {items.map((id: any) => (
            <li key={id} className="w3-wn" data-testid={'f92-wn-' + id}>
              <b>{tr('ws.uia.a5_wn_' + id + '_t')}</b>
              <div className="note">{tr('ws.uia.a5_wn_' + id + '_d')}</div>
            </li>
          ))}
        </ul>
      ) : <div className="empty" data-testid="f92-news-empty">{tr('ws.uia.a5_wn_empty')}</div>}
      <p className="note">{tr('ws.uia.a5_wn_note')}</p>
      <button type="button" className="btn sm" disabled={!has('F38')} data-testid="f92-open-hub" onClick={() => app.wsOpen('F38')}>{tr('ws.uia.a5_wn_hub')}</button>
    </div>
  );
}

function Support({ api }: any) {
  const act = api.app.projActive ? api.app.projActive() : null, proj = api.project();
  const name = proj ? (act && (act.project.name || act.project.code)) || proj.name || proj.code || '' : '';
  const mode = modeOf(typeof location !== 'undefined' ? location.protocol : '');
  const d = diagnostics({ version: APP_VERSION, locale: getLocale(), project: name, activities: proj ? proj.activities.length : 0, mode: mode === 'single' ? 'single file' : 'web build' });
  const [res, setRes] = useState(''); // '' | 'ok' | 'blocked'
  const copy = () => copyText(d.text).then((ok: any) => setRes(ok ? 'ok' : 'blocked'));
  const address = String(api.prefs('F29').get(SUPPORT_PREF, '') || '').trim(), link = supportLink(address, d.text);
  return (
    <div data-testid="f92-support">
      <h3>{tr('ws.uiam.support')}</h3>
      <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 12px' }}>
        <dt className="note">{tr('ws.uia.a5_su_ver')}</dt><dd style={{ margin: 0 }} data-testid="f92-su-ver">{APP_VERSION}</dd>
        <dt className="note">{tr('ws.uia.a5_su_loc')}</dt><dd style={{ margin: 0 }} data-testid="f92-su-loc">{getLocale()}</dd>
        <dt className="note">{tr('ws.uia.a5_su_proj')}</dt><dd style={{ margin: 0 }} data-testid="f92-su-proj">{d.proj || tr('ws.uia.a5_su_noproj')}</dd>
        <dt className="note">{tr('ws.uia.a5_su_mode')}</dt><dd style={{ margin: 0 }} data-testid="f92-su-mode">{tr('ws.uia.a5_mode_' + mode)}</dd>
      </dl>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn sm" data-testid="f92-copy" onClick={copy}>{tr('ws.uia.a5_su_copy')}</button>
        {link ? <a className="btn sm" href={link} data-testid="f92-contact">{tr('ws.uia.a5_su_contact')}</a>
          : <button type="button" className="btn sm" disabled aria-describedby="f92-contact-why" data-testid="f92-contact">{tr('ws.uia.a5_su_contact')}</button>}
      </div>
      {link ? null : <p className="note" id="f92-contact-why" data-testid="f92-contact-why">{tr('ws.uia.a5_su_off')} <button type="button" className="btn sm" onClick={() => api.app.wsOpen('F29')} data-testid="f92-set-address">{tr('ws.uia.a5_su_set')}</button></p>}
      <div role="status" className="note" data-testid="f92-copied">{res === 'ok' ? tr('ws.uia.a5_su_copied') : ''}</div>
      {res === 'blocked' ? (
        <div className="warn" role="alert" data-testid="f92-blocked">
          <span>{tr('ws.uia.a5_su_blocked')}<br /><span className="note">{tr('ws.uia.a5_su_manual')}</span> <code data-testid="f92-manual">{d.short}</code></span>
        </div>
      ) : null}
      <p className="note">{tr('ws.uia.a5_su_note')}</p>
    </div>
  );
}
