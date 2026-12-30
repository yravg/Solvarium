import {BarLayout,viewerMenus} from './BarLayout.tsx';
// Spider Mode menu bar (PRD SM-001..003, SM-008; decisions S2, S7).
import React, { useEffect, useRef, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { Pop } from '../shell/ShellBar.tsx';
import { runAct } from '../shell/barActions.ts';
import { setMode, registerMenuBar, MODE_MENU } from '../logic/modes.js';
import { reportFailure } from '../../util/safe.ts';
import { composeBar, solvariumItems, windowOf } from './bar.ts';
import { spiderKey, filterOn, NO_FILTER } from './keys.js';
import Ask from './Ask.tsx';
import { G } from '../shell/glyphs.jsx';
import { itemIcon } from '../logic/ribbonMenus.ts';
import '../p6mode/p6mode.css';

export interface SpiderBarProps {
  app: Record<string, any>;
  m?: Record<string, any> | null;
}

const OPEN = 'sp:';

function SpiderBar({ app, m }: SpiderBarProps) {
  const [focus, setFocus] = useState(0), [ask, setAsk] = useState<string | null>(null);
  const btns = useRef<Array<HTMLButtonElement | null>>([]), appRef = useRef(app);
  appRef.current = app;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const id = spiderKey(e);
      if (!id) return;
      e.preventDefault(); e.stopPropagation();
      if (id === 'filter' && filterOn(appRef.current.state.gantt)) { setAsk('filter'); return; }
      runAct(appRef.current, { do: 'cmd', id });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  const answer = (yes: boolean) => {
    setAsk(null);
    if (yes) app.setState((s: any) => ({ gantt: { ...(s.gantt || {}), ...NO_FILTER } }));
    runAct(app, { do: 'cmd', id: 'filter' });
  };
  const ready = !!(m && m.ready), focused = ready ? (m!.ctx.windows || []).find((w: any) => w.on) : null;
  const win = windowOf({ tab: app.state.tab, ganttView: (app.state.gantt || {}).view, focusFeature: focused && focused.id }); // S3: the bar follows the active view
  const viewer=app.state.tab==='gantt' && !!app.state.gantt?.layoutId?.startsWith('m:');
  const groups = ready ? [...composeBar(m!.bar, win, m!.ctx), { id: 'solvarium', label: tr('ws.spmode.m_solvarium'), items: solvariumItems(tr) }] : [];
  const menus=viewer?viewerMenus(groups,tr):groups;
  const open = String(app.state.menu || ''), stop = Math.min(focus, menus.length - 1); // the bar of another window may be shorter: the tab stop stays on it
  const show = (id: string | null) => app.setState({ menu: id ? OPEN + id : null, exportOpen: false, twOpen: false });
  const close = () => app.setState({ menu: null });
  const pick = (it: any) => {
    if (it.act && it.act.do === 'sp-mode') { setMode('solvarium'); app.setState({ menu: MODE_MENU, ribbonGrp: null }); return; }
    if (it.act && it.act.do === 'sp-layout') { close(); import('./layoutRun.ts').then(x => x.runLayout(app, it.act.what)).catch(e => reportFailure(app, tr('ws.spmode.layout'), e)); return; }
    if (m) m.pick(it);
  };
  const go = (i: number, keepOpen: boolean) => {
    const n = (i + menus.length) % menus.length;
    setFocus(n);
    if (keepOpen) show(menus[n].id);
    const b = btns.current[n]; if (b) b.focus();
  };
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = btns.current.indexOf(e.target as unknown as HTMLButtonElement), isOpen = open.startsWith(OPEN);
    if (i < 0) return;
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
              {!viewer && <G n={itemIcon({ key: 'bar:' + g.id })} s={14} style={undefined} cls={undefined} />}{solv ? <i className="dot" aria-hidden="true" /> : null}{g.label}{solv ? ' ▾' : ''}
            </button>
            {on ? <Pop anchor={{ current: btns.current[i] }} items={g.items} onPick={pick} onClose={close} testid={'sp-menu-' + g.id} /> : null}
          </React.Fragment>
        );
      })}
      {ask ? <Ask what={ask} onAnswer={answer} /> : null}
    </div>
  );
}

registerMenuBar('spider', SpiderBar);
