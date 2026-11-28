import React from 'react'; // F203 Web preview (HOD-024 / 025, board HM22): http(s) only (normalizeBrowserUrl), a sandboxed frame, viewport and zoom
import { tr, addStrings } from '../../i18n/index.js';
import home from '../../i18n/ws/home.js';
import { G } from '../shell/glyphs.jsx';
import { normalizeBrowserUrl } from '../logic/homeWorkTabs.js';

addStrings(home);
const VIEWS = [['full', 0], ['1280', 1280], ['820', 820], ['390', 390]];
const ZOOMS = [50, 75, 100, 125];

export default function F203Window({ props }) {
  const [typed, setTyped] = React.useState((props && props.url) || ''), [url, setUrl] = React.useState(normalizeBrowserUrl((props && props.url) || ''));
  const [view, setView] = React.useState('full'), [zoom, setZoom] = React.useState(100), [n, setN] = React.useState(0), [bad, setBad] = React.useState(false);
  const go = (e) => { if (e) e.preventDefault(); const u = normalizeBrowserUrl(typed); setBad(!u); if (u) { setUrl(u); setTyped(u); setN(x => x + 1); } };
  const w = (VIEWS.find(v => v[0] === view) || VIEWS[0])[1], z = zoom / 100;
  return (
    <div className="f203" data-testid="f203">
      <form className="f203-bar" onSubmit={go}>
        <button type="button" className="ws-tbtn" disabled={!url} title={tr('ws.home.od.web_reload')} aria-label={tr('ws.home.od.web_reload')} data-testid="f203-reload" onClick={() => setN(x => x + 1)}><G n="restore" s={13} /></button>
        <input value={typed} onChange={e => { setTyped(e.target.value); setBad(false); }} placeholder={tr('ws.home.od.web_url')} aria-label={tr('ws.home.od.web_url')} aria-invalid={bad || undefined} data-testid="f203-url" spellCheck={false} />
        <button type="submit" className="home-strip-btn pri" data-testid="f203-go">{tr('ws.home.od.web_go')}</button>
        <button type="button" className="home-strip-btn" disabled={!url} data-testid="f203-out" title={tr('ws.home.od.web_out_tip')} onClick={() => window.open(url, '_blank', 'noopener,noreferrer')}>{tr('ws.home.od.web_out')}</button>
      </form>
      <div className="f203-sub">
        <span className="home-seg" role="group" aria-label={tr('ws.home.od.web_view')}>{VIEWS.map(([k]) => <button key={k} type="button" aria-pressed={view === k} data-testid={'f203-view-' + k} onClick={() => setView(k)}>{k === 'full' ? tr('ws.home.od.web_full') : k}</button>)}</span>
        <span className="home-seg" role="group" aria-label={tr('ws.home.od.web_zoom')}>{ZOOMS.map(k => <button key={k} type="button" aria-pressed={zoom === k} data-testid={'f203-zoom-' + k} onClick={() => setZoom(k)}>{k}%</button>)}</span>
      </div>
      {bad ? <p className="hc-desk-err" role="alert" data-testid="f203-bad">{tr('ws.home.od.web_bad')}</p> : null}
      <div className="f203-stage">
        {url ? <iframe key={n} src={url} title={tr('ws.home.od.web_title', { url })} data-testid="f203-frame" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" referrerPolicy="no-referrer"
          style={{ width: w ? w + 'px' : (100 / z) + '%', height: (100 / z) + '%', transform: 'scale(' + z + ')', transformOrigin: '0 0' }} />
          : <p className="f202-em" data-testid="f203-empty">{tr('ws.home.od.web_empty')}</p>}
      </div>
    </div>
  );
}
