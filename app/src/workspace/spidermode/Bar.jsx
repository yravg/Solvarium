import {BarLayout,viewerMenus} from './BarLayout.tsx';
// Spider Mode menu bar (PRD SM-001..003, SM-008; decisions S2, S7): in the ribbon tab row's place, the menus of the active Spider window, then
// "Solvarium". The menus are the shell's own Spider-shaped bar (logic/menuBar.js via useBar, passed by Header as `m`), so every item runs the
// action Solvarium already has. Spider has no mnemonics (S7): no underlined letters, no Alt+letter. Tab reaches the bar, arrows walk it.
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { Pop } from '../shell/ShellBar.jsx';
import { runAct } from '../shell/barActions.ts';
import { setMode, registerMenuBar, MODE_MENU } from '../logic/modes.js';
import { reportFailure } from '../../util/safe.js';
import { composeBar, solvariumItems, windowOf } from './bar.js';
import { spiderKey, filterOn, NO_FILTER } from './keys.js';
import Ask from './Ask.jsx';
import { G } from '../shell/glyphs.jsx';
import { itemIcon } from '../logic/ribbonMenus.js';
import '../p6mode/p6mode.css'; // the P6 Mode bar look (one bar look for every mode)

const OPEN = 'sp:';

function SpiderBar({ app, m }) {
  const [focus, setFocus] = useState(0), [ask, setAsk] = useState(null);
  const btns = useRef([]), appRef = useRef(app);
  appRef.current = app;
  // S6: the one listener for Spider's keys while the bar is up (QuickCore asks spiderOwnsEvent and leaves them alone)
  useEffect(() => {
    const onKey = (e) => {
      const id = spiderKey(e);
      if (!id) return;
      e.preventDefault(); e.stopPropagation();
      if (id === 'filter' && filterOn(appRef.current.state.gantt)) { setAsk('filter'); return; } // SM-007: Spider asks first
      runAct(appRef.current, { do: 'cmd', id }); // the registry's enabled check: a command that cannot run now says why (S5)
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const answer = (yes) => {
    setAsk(null);
    if (yes) app.setState(s => ({ gantt: { ...(s.gantt || {}), ...NO_FILTER } }));
    runAct(app, { do: 'cmd', id: 'filter' });
  };
  const ready = !!(m && m.ready), focused = ready ? (m.ctx.windows || []).find(w => w.on) : null;
  const win = windowOf({ tab: app.state.tab, ganttView: (app.state.gantt || {}).view, focusFeature: focused && focused.id }); // S3: the bar follows the active view
  const viewer=app.state.tab==='gantt' && !!app.state.gantt?.layoutId?.startsWith('m:');
  const groups = ready ? [...composeBar(m.bar, win, m.ctx), { id: 'solvarium', label: tr('ws.spmode.m_solvarium'), items: solvariumItems(tr) }] : [];
  const menus=viewer?viewerMenus(groups,tr):groups;
  const open = String(app.state.menu || ''), stop = Math.min(focus, menus.length - 1); // the bar of another window may be shorter: the tab stop stays on it
  const show = (id) => app.setState({ menu: id ? OPEN + id : null, exportOpen: false, twOpen: false });
  const close = () => app.setState({ menu: null });
  const pick = (it) => {
    if (it.act && it.act.do === 'sp-mode') { setMode('solvarium'); app.setState({ menu: MODE_MENU, ribbonGrp: null }); return; } // back to Solvarium with the top-bar Mode switch open (NAV-003)
    if (it.act && it.act.do === 'sp-layout') { close(); import('./layoutRun.js').then(x => x.runLayout(app, it.act.what)).catch(e => reportFailure(app, tr('ws.spmode.layout'), e)); return; }
    m.pick(it);
  };
  const go = (i, keepOpen) => {
    const n = (i + menus.length) % menus.length;
    setFocus(n);
    if (keepOpen) show(menus[n].id);
    const b = btns.current[n]; if (b) b.focus();
  };
  const onKey = (e) => {
    const i = btns.current.indexOf(e.target), isOpen = open.startsWith(OPEN);
    if (i < 0) return; // keys inside an open menu belong to the menu
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); go(i + (e.key === 'ArrowRight' ? 1 : -1), isOpen); }
    else if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(menus[i].id); }
    else if (e.key === 'Escape' && isOpen) { e.preventDefault(); close(); }
  };
  return (
    <div data-viewer={viewer||undefined} className="p6bar spbar" role="menubar" aria-label={tr('ws.spmode.aria_bar')} data-testid="sp-bar" data-window={win} onKeyDown={onKey}>
      <BarLayout/>
      {menus.map((g, i) => {
        const on = open === OPEN + g.id, solv = g.id === 'solvarium';
        return (
          <React.Fragment key={g.id}>
            {solv ? <span className="sp" aria-hidden="true" /> : null}
            <button type="button" ref={el => { btns.current[i] = el; }} role="menuitem" className={'mi' + (solv ? ' solv' : '') + (on ? ' open' : '')}
              aria-haspopup="menu" aria-expanded={on ? 'true' : 'false'} tabIndex={i === stop ? 0 : -1} data-testid={'sp-menu-btn-' + g.id}
              onFocus={() => setFocus(i)} onClick={() => { setFocus(i); show(on ? null : g.id); }} onMouseEnter={() => { if (open.startsWith(OPEN) && !on) { setFocus(i); show(g.id); } }}>
              {!viewer && <G n={itemIcon({ key: 'bar:' + g.id })} s={14} />}{solv ? <i className="dot" aria-hidden="true" /> : null}{g.label}{solv ? ' ▾' : ''}
            </button>
            {on ? <Pop anchor={{ current: btns.current[i] }} items={g.items} onPick={pick} onClose={close} testid={'sp-menu-' + g.id} /> : null}
          </React.Fragment>
        );
      })}
      {ask ? <Ask what={ask} onAnswer={answer} /> : null}
    </div>
  );
}

// main.jsx imports this module once; Header draws the registered bar while Spider Mode is in force.
registerMenuBar('spider', SpiderBar);
