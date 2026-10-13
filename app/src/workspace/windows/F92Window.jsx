// F92 Help pages (A-05): Hotkeys, API description, What's new and Support as tabs of one window. Opened by the Help menu with props.page.
// The pages link to the windows that hold the content (F28, F30, F70, F38); only the diagnostics and the release highlights are written here.
import React, { useEffect, useMemo, useState } from 'react';
import changelog from '../../../../CHANGELOG.md?raw';
import { tr, getLocale } from '../../i18n/index.js';
import { APP_VERSION } from '../../version.js';
import * as K from '../logic/keys.js';
import { PAGES, pageOf, HOTKEYS, apiRows, highlightsFor, topSection, SUPPORT_ADDRESS, supportLink, diagnostics, modeOf } from '../logic/helpPages.js';
import { copyText } from './c10kit.jsx';
import { injectCss } from './injectCss.js';
import css from './w3win.css?inline';

injectCss('w3win', css);

const TAB_KEY = { hotkeys: 'ws.uiam.hotkeys', api: 'ws.uiam.api', news: 'ws.uiam.news', support: 'ws.uiam.support' };

export default function F92Window({ api, props }) {
  const app = api.app, want = pageOf(props && props.page);
  const [page, setPage] = useState(want);
  useEffect(() => { setPage(want); }, [props]); // the Help menu opens this window again with another page
  const has = (id) => !!(app.wsFeature && app.wsFeature(id));
  return (
    <div className="w3" data-testid="f92">
      <div className="w3-tabs" role="tablist" aria-label={tr('ws.a11y.sections')}>
        {PAGES.map(p => <button type="button" key={p} role="tab" className="w3-tab" aria-selected={page === p ? 'true' : 'false'} data-testid={'f92-tab-' + p} onClick={() => setPage(p)}>{tr(TAB_KEY[p])}</button>)}
      </div>
      <div className="w3-body" role="tabpanel">
        {page === 'hotkeys' ? <Hotkeys app={app} has={has} /> : null}
        {page === 'api' ? <Api app={app} has={has} /> : null}
        {page === 'news' ? <News app={app} has={has} /> : null}
        {page === 'support' ? <Support api={api} /> : null}
      </div>
    </div>
  );
}

function Hotkeys({ app, has }) {
  const platform = useMemo(() => K.detectPlatform(), []);
  return (
    <div data-testid="f92-hotkeys">
      <h3>{tr('ws.uia.a5_hk_title')}</h3>
      <table>
        <thead><tr><th>{tr('ws.uia.a5_hk_key')}</th><th>{tr('ws.uia.a5_hk_act')}</th></tr></thead>
        <tbody>{HOTKEYS.map(r => (
          <tr key={r.id} data-testid={'f92-hk-' + r.id}>
            <td>{r.keys.map((k, i) => <React.Fragment key={k}>{i ? ' / ' : ''}<kbd>{K.formatCombo(k, platform)}</kbd></React.Fragment>)}</td>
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

function Api({ app, has }) {
  const rows = apiRows(has);
  return (
    <div data-testid="f92-api">
      <h3>{tr('ws.uiam.api')}</h3>
      <p className="note">{tr('ws.uia.a5_api_lead')}</p>
      <table>
        <thead><tr><th>{tr('ws.uia.a5_api_sec')}</th><th>{tr('ws.uia.a5_api_from')}</th><th aria-label={tr('ws.au.col_actions')} /></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.id} data-testid={'f92-api-' + r.id}>
            <td>{tr('ws.uia.a5_api_' + r.id + '_s')}</td>
            <td>{tr('ws.uia.a5_api_' + r.id + '_f')}{r.ok ? null : <span className="why" id={'f92-api-why-' + r.id}>{tr('ws.uia.a5_api_off')}</span>}</td>
            <td><button type="button" className="btn sm" disabled={!r.ok} aria-describedby={r.ok ? undefined : 'f92-api-why-' + r.id} data-testid={'f92-api-open-' + r.id} onClick={() => app.wsOpen(r.win, r.props)}>{tr('ws.uia.a5_api_open')}</button></td>
          </tr>
        ))}</tbody>
      </table>
      <p className="note">{tr('ws.uia.a5_api_note')}</p>
    </div>
  );
}

function News({ app, has }) {
  const section = useMemo(() => topSection(changelog), []);
  const items = highlightsFor(section);
  return (
    <div data-testid="f92-news">
      <h3>{tr('ws.uiam.news')}</h3>
      <p className="note" data-testid="f92-news-ver">{tr('ws.uia.a5_wn_ver', { v: APP_VERSION })}</p>
      {items.length ? (
        <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'grid', gap: 10 }}>
          {items.map(id => (
            <li key={id} className="card" data-testid={'f92-wn-' + id}>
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

function Support({ api }) {
  const act = api.app.projActive ? api.app.projActive() : null, proj = api.project();
  const name = proj ? (act && (act.project.name || act.project.code)) || proj.name || proj.code || '' : '';
  const mode = modeOf(typeof location !== 'undefined' ? location.protocol : '');
  const d = diagnostics({ version: APP_VERSION, locale: getLocale(), project: name, activities: proj ? proj.activities.length : 0, mode: mode === 'single' ? 'single file' : 'web build' });
  const [res, setRes] = useState(''); // '' | 'ok' | 'blocked'
  const copy = () => copyText(d.text).then(ok => setRes(ok ? 'ok' : 'blocked'));
  const link = supportLink(SUPPORT_ADDRESS, d.text);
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
      {link ? null : <p className="note" id="f92-contact-why" data-testid="f92-contact-why">{tr('ws.uia.a5_su_off')}</p>}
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
