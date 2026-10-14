// Back / Forward through the views (owner ask, 14 Oct): the pair of buttons beside Undo and Save. Undo is for schedule edits; Back returns to the previous
// viewing condition (tab, windows, Gantt zoom / expansion / filters / layout, scroll, version). A caret (or a long press on a button) lists the last 10 views.
// The history is the shared navHistory (QuickAccess.jsx), the restore is logic/viewNav.js. `ribbon` / `hdr` pick the look of the host; `fallback` shows the pair
// only when the top strip (which carries it by default) is switched off in the Quick access window.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from '../shell/glyphs.jsx';
import { getQuick } from '../logic/quick.js';
import { navHistory } from './QuickAccess.jsx';
import { navStep, navGo } from '../logic/viewNav.js';

const LONG_MS = 500, LIST = 10;
const two = (n) => String(n).padStart(2, '0');
const hhmm = (ms) => { const d = new Date(ms); return two(d.getHours()) + ':' + two(d.getMinutes()); };

export default function BackNav({ app, tid = 'wq-nav', ribbon, fallback }) {
  const rev = React.useSyncExternalStore(navHistory.subscribe, navHistory.version, navHistory.version);
  const press = React.useRef({ t: 0, long: false });
  const box = React.useRef(null);
  if (fallback && !(app.wsApi && app.wsApi().prefs('U06').get('strip', true) === false)) return null;
  const list = navHistory.list(), at = navHistory.index(), prev = list[at - 1] || null, next = list[at + 1] || null;
  const menu = (anchor) => {
    const r = (anchor || box.current).getBoundingClientRect();
    getQuick().menu({
      x: r.left, y: r.bottom + 4, title: tr('ws.bk.menu'),
      items: list.slice().reverse().slice(0, LIST).map(h => ({ type: 'item', key: 'h' + h.i, label: h.label, hint: h.now ? tr('ws.bk.now') : hhmm(h.last || h.at), on: h.now, run: () => navGo(app, navHistory, h.i) })),
    });
  };
  const tip = (dir, to) => (to ? tr('ws.bk.tip', { tip: tr(dir < 0 ? 'ws.bk.back_tip' : 'ws.bk.forward_tip'), key: dir < 0 ? 'Alt+Left' : 'Alt+Right', label: to.label }) : tr(dir < 0 ? 'ws.bk.none_back' : 'ws.bk.none_forward'));
  // a short click steps; holding the button for LONG_MS opens the list instead
  const hold = (e) => { if (e.button) return; const el = e.currentTarget; press.current.long = false; clearTimeout(press.current.t); press.current.t = setTimeout(() => { press.current.long = true; menu(el); }, LONG_MS); };
  const free = () => clearTimeout(press.current.t);
  const click = (dir) => (e) => { if (press.current.long) { press.current.long = false; e.preventDefault(); return; } navStep(app, navHistory, dir); };
  const btn = (dir, to, glyph, id) => (
    <button type="button" className={ribbon ? 'cmd rb-cmd' : 'btn ghost'} disabled={!to} data-testid={tid + '-' + id} aria-label={tip(dir, to)} title={tip(dir, to) + ' · ' + tr('ws.bk.hint')}
      onContextMenu={e => { e.preventDefault(); menu(e.currentTarget); }} onPointerDown={hold} onPointerUp={free} onPointerLeave={free} onClick={click(dir)}>
      <G n={glyph} s={ribbon ? 18 : 14} /><span className="lbl">{tr(dir < 0 ? 'ws.bk.back' : 'ws.bk.forward')}</span>
    </button>
  );
  return (
    <div className={'split nav-pair' + (ribbon ? ' rb-undo' : '')} role="group" aria-label={tr('ws.bk.group')} data-testid={tid} data-rev={rev} style={{ position: 'relative' }} ref={box}>
      {btn(-1, prev, 'arrowl', 'back')}
      {btn(1, next, 'arrowr', 'forward')}
      <button type="button" className={ribbon ? 'rb-caret' : 'btn ghost'} disabled={list.length < 2} aria-haspopup="menu" aria-label={tr('ws.bk.caret')} title={tr('ws.bk.caret')} data-testid={tid + '-caret'} onClick={e => menu(e.currentTarget.parentElement)}><G n="chevd" s={ribbon ? 10 : 11} /></button>
    </div>
  );
}
