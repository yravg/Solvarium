// F187 BIM workspace (IFC / BIM 3D, docs/roadmap/ifc-bim-3d.md step 3; board BM12 in docs/design/ifc3d-canvas; matrix BIM-110 to BIM-116):
// the reference product's ten-tab ribbon (logic/bimRibbon.js, one source with the canvas), File menu with the Exchange page, left / right /
// bottom docks with their tabs, and the centre view tabs and 3D toolbar. A command whose stage is not 'built' stays visible and focusable,
// aria-disabled, with its stage and matrix row in the tooltip. Built here: View > Workspace (Windows, Export / Import / Reset Layout); the
// layout lives in this browser (api.prefs). The 3D view, Building Explorer and properties fill in steps 3a and 4 (bim/engine.js).
import React from 'react';
import { tr, addStrings, useLocale } from '../../i18n/index.js';
import strings from '../../i18n/ws/bim.js';
import { G } from '../shell/glyphs.jsx';
import { downloadFile } from '../../util/download.js';
import { BIM_RIBBON, APP_MENU, DOCKS, VIEW_TABS, VIEW_TOOLS, cleanLayout, DEFAULT_LAYOUT, LAYOUT_KIND } from '../logic/bimRibbon.js';
import './bim.css';

addStrings(strings);

const SIDES = ['left', 'right', 'bottom'];
const docksOf = (side) => DOCKS.filter(d => d[1] === side);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function Cmd({ c, onRun, size = 22 }) {
  const [label, icon, row, stage] = c, live = stage === 'built';
  return (
    <button type="button" className="bim-cmd" data-testid={'bim-cmd-' + slug(label)} aria-disabled={live ? undefined : 'true'}
      title={live ? label : tr('ws.bim.stage', { c: label, s: stage, r: row })} onClick={live ? () => onRun(label) : undefined}>
      <G n={'p6:' + icon} s={size} /><span>{label.split('/').join('/' + String.fromCharCode(0x200b))}</span>
    </button>
  );
}

function DockTabs({ side, value, onChange }) {
  return (
    <div className="bim-dtabs" role="tablist" aria-label={tr('ws.bim.' + side)}>
      {docksOf(side).map(([n]) => <button type="button" key={n} role="tab" aria-selected={n === value} data-testid={'bim-dock-' + slug(n)} onClick={() => onChange(n)}>{n}</button>)}
    </div>
  );
}

function DockBody({ side, name }) {
  const d = DOCKS.find(x => x[0] === name);
  return <div className="bim-dbody" data-testid={'bim-' + side + '-body'}><p className="bim-note">{tr('ws.bim.dock_empty', { d: name, s: d[3] })}</p></div>;
}

export default function F187Window({ api }) {
  useLocale();
  const prefs = React.useMemo(() => api.prefs('F187'), [api]);
  const [lay, setLay] = React.useState(() => cleanLayout(prefs.get('layout', null)));
  const [menu, setMenu] = React.useState(false), [wins, setWins] = React.useState(false), [msg, setMsg] = React.useState('');
  const fileRef = React.useRef(null);
  const put = (patch) => setLay(l => { const n = cleanLayout({ ...l, ...patch }); prefs.set('layout', n); return n; });
  const p = api.project();

  const importLayout = async (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    let x = null;
    try { x = JSON.parse(await f.text()); } catch { x = null; }
    if (!x || x.kind !== LAYOUT_KIND) { setMsg(tr('ws.bim.layout_bad', { f: f.name })); return; }
    put(x.layout); setMsg(tr('ws.bim.layout_loaded', { f: f.name }));
  };
  const run = (label) => {
    if (label === 'Windows') setWins(w => !w);
    else if (label === 'Reset Layout') { put({ ...DEFAULT_LAYOUT, tab: lay.tab }); setMsg(tr('ws.bim.layout_reset')); } // docks and views; the ribbon stays on its tab
    else if (label === 'Export Layout') { const f = 'bim-layout.json'; downloadFile(f, JSON.stringify({ kind: LAYOUT_KIND, v: 1, layout: lay }, null, 2), 'application/json', { stamp: false }); setMsg(tr('ws.bim.layout_saved', { f })); }
    else if (label === 'Import Layout') fileRef.current && fileRef.current.click();
  };
  const tab = BIM_RIBBON.find(t => t[0] === lay.tab);
  const cols = [lay.show.left ? '240px' : '', 'minmax(0,1fr)', lay.show.right ? '250px' : ''].filter(Boolean).join(' ');

  return (
    <div className="bim-ws" data-testid="f187">
      <input ref={fileRef} type="file" hidden accept=".json,application/json" onChange={importLayout} data-testid="bim-layout-file" />
      <div className="bim-rtabs" role="tablist" aria-label={tr('ws.bim.ribbon')}>
        <button type="button" className="bim-appb" aria-expanded={menu} data-testid="bim-file" onClick={() => setMenu(m => !m)}><G n="p6:projects" s={14} />{tr('ws.bim.file')}</button>
        {BIM_RIBBON.map(([n]) => <button type="button" key={n} role="tab" aria-selected={n === lay.tab} data-testid={'bim-tab-' + slug(n)} onClick={() => { put({ tab: n }); setMenu(false); }}>{n}</button>)}
      </div>
      {menu ? (
        <div className="bim-menu" data-testid="bim-menu">
          <ul>{APP_MENU.map(m => <li key={m}><button type="button" aria-disabled={m === 'Exchange' ? undefined : 'true'} aria-current={m === 'Exchange' ? 'page' : undefined} title={m === 'Exchange' ? m : tr('ws.bim.stage', { c: m, s: 'B1', r: 'BIM-111' })}>{m}</button></li>)}</ul>
          <div className="bim-exch" data-testid="bim-exchange">
            <h3>{tr('ws.bim.exchange_t')}</h3>
            <div className="bim-cards">{['exchange_p', 'exchange_i'].map(k => <section key={k}><b>{tr('ws.bim.' + k)}</b>{['export', 'import'].map(a => <button type="button" key={a} className="bim-btn" aria-disabled="true" title={tr('ws.bim.stage', { c: tr('ws.bim.' + a), s: 'B3', r: 'BIM-209' })}>{tr('ws.bim.' + a)}</button>)}</section>)}</div>
            <button type="button" className="bim-btn" data-testid="bim-menu-close" onClick={() => setMenu(false)}>{tr('ws.bim.close')}</button>
          </div>
        </div>
      ) : <>
        <div className="bim-rb" data-testid={'bim-ribbon-' + slug(tab[0])}>
          {tab[1].map(([g, cs]) => <div className="bim-rg" key={g} role="group" aria-label={g}><div className="bim-rcs">{cs.map(c => <Cmd key={c[0]} c={c} onRun={run} />)}</div><span className="bim-rgc">{g}</span></div>)}
          {tab[2] === '?' ? <span className="bim-rq">{tr('ws.bim.best_fit')}</span> : null}
          {wins ? (
            <div className="bim-wins" data-testid="bim-windows" role="group" aria-label={tr('ws.bim.windows')}>
              {SIDES.map(s => <label key={s}><input type="checkbox" checked={lay.show[s]} data-testid={'bim-show-' + s} onChange={e => put({ show: { ...lay.show, [s]: e.target.checked } })} />{tr('ws.bim.' + s)}</label>)}
            </div>
          ) : null}
        </div>
        {msg ? <p className="bim-msg" role="status" data-testid="bim-msg">{msg}</p> : null}
        {!p ? <p className="bim-msg" data-testid="bim-no-project">{tr('ws.bim.no_project')}</p> : null}
        <div className="bim-body" style={{ gridTemplateColumns: cols }}>
          {lay.show.left ? <div className="bim-dock l" data-testid="bim-left"><DockBody side="left" name={lay.left} /><DockTabs side="left" value={lay.left} onChange={v => put({ left: v })} /></div> : null}
          <div className="bim-center">
            <div className="bim-vtabs" role="tablist" aria-label={tr('ws.bim.views')}>{VIEW_TABS.map(v => <button type="button" key={v} role="tab" aria-selected={v === lay.view} data-testid={'bim-view-' + slug(v)} onClick={() => put({ view: v })}>{v}</button>)}</div>
            <div className="bim-vtl" role="toolbar" aria-label={tr('ws.bim.tools')}>{VIEW_TOOLS.map(([l, i, s]) => <Cmd key={l} c={[l, i, 'BIM-150', s]} onRun={run} size={16} />)}</div>
            <div className="bim-cv" data-testid="bim-center"><div className="bim-empty"><b>{tr('ws.bim.no_model_t')}</b><span>{tr('ws.bim.no_model')}</span></div></div>
          </div>
          {lay.show.right ? <div className="bim-dock r" data-testid="bim-right"><DockTabs side="right" value={lay.right} onChange={v => put({ right: v })} /><DockBody side="right" name={lay.right} /></div> : null}
        </div>
        {lay.show.bottom ? <div className="bim-dock b" data-testid="bim-bottom"><DockTabs side="bottom" value={lay.bottom} onChange={v => put({ bottom: v })} /><DockBody side="bottom" name={lay.bottom} /></div> : null}
      </>}
    </div>
  );
}
