// P6 Mode menubar (PM-002, PM-022, PM-024, PM-025, PM-026). It also hosts the shared Confirm for the P6 prompts (ask.ts).
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MENUS } from './menu.js';
import P6Menu from './P6Menu.tsx';
import { currentMode } from '../logic/modes.js';
import { tr } from '../../i18n/index.ts';
import { runP6Key } from './keys.js';
import { bindAsk } from './ask.ts';
import Confirm from '../p6bp/Confirm.tsx';
import './p6mode.css';

export type P6ContextLetter = 'A' | 'W' | 'P' | 'R' | 'N' | 'X';

export interface P6BarProps {
  app: any;
}

interface TopMenuSpec {
  name: string;
  accel?: string;
  aiAgents?: boolean;
}

export function contextLetterOf(app: { project?: unknown; state?: { tab?: string } } | null | undefined): P6ContextLetter {
  if (!app || !app.project) return 'N';
  const tab = (app.state && app.state.tab) || 'gantt';
  if (tab === 'projects') return 'P';
  if (tab === 'resources') return 'R';
  if (tab === 'wbs') return 'W';
  if (tab === 'network') return 'X';
  return 'A';
}

function renderAccel(name: string, accel?: string): React.ReactNode {
  if (!accel) return name;
  const idx = name.toLowerCase().indexOf(accel.toLowerCase());
  if (idx < 0) return <><u>{accel}</u>{name}</>;
  return (
    <>
      {name.slice(0, idx)}
      <u>{name[idx]}</u>
      {name.slice(idx + 1)}
    </>
  );
}

const P6_WITH_AI: TopMenuSpec[] = [
  ...(MENUS as TopMenuSpec[]).slice(0, 6),
  { name: 'AI Agents', accel: 'I', aiAgents: true },
  ...(MENUS as TopMenuSpec[]).slice(6),
];
const MENU_NAMES: string[] = [...P6_WITH_AI.map((m) => m.name), 'Solvarium'];

export default function Bar({ app }: P6BarProps) {
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const [asking, setAsking] = useState<{ action: string; then: () => void } | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const appRef = useRef(app);
  appRef.current = app;
  const L = contextLetterOf(app);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent): void => {
      if (currentMode() !== 'p6') return;
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key !== 'Alt') {
        const k = e.key.toUpperCase();
        const map: Record<string, number> = { F: 0, E: 1, V: 2, P: 3, N: 4, T: 5, I: 6, A: 7, H: 8 };
        if (map[k] != null) {
          e.preventDefault();
          e.stopPropagation();
          const idx = map[k];
          setFocusIdx(idx);
          setOpenMenu(MENU_NAMES[idx]);
          const b = btnRefs.current[idx];
          if (b && typeof b.focus === 'function') b.focus();
          return;
        }
      }
      if (runP6Key(e, appRef.current)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    bindAsk((action, then) => setAsking({ action, then }));
    return () => { window.removeEventListener('keydown', onKeyDown, true); bindAsk(null); };
  }, []);

  const onBarKey = (e: React.KeyboardEvent<HTMLDivElement>): void => {
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = (focusIdx + 1) % MENU_NAMES.length;
      setFocusIdx(next);
      if (openMenu) setOpenMenu(MENU_NAMES[next]);
      const b = btnRefs.current[next];
      if (b && typeof b.focus === 'function') b.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = (focusIdx - 1 + MENU_NAMES.length) % MENU_NAMES.length;
      setFocusIdx(prev);
      if (openMenu) setOpenMenu(MENU_NAMES[prev]);
      const b = btnRefs.current[prev];
      if (b && typeof b.focus === 'function') b.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpenMenu(MENU_NAMES[focusIdx]);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setOpenMenu((o) => (o === MENU_NAMES[focusIdx] ? null : MENU_NAMES[focusIdx]));
    } else if (e.key === 'Escape') {
      if (openMenu) {
        e.preventDefault();
        setOpenMenu(null);
      }
    }
  };

  const openIdx = openMenu ? MENU_NAMES.indexOf(openMenu) : -1;
  const anchor = openIdx >= 0 ? btnRefs.current[openIdx] : null;

  return (
    <div
      className="p6bar"
      role="menubar"
      aria-label={tr('ws.p6mode.aria_bar')}
      onKeyDown={onBarKey}
      data-testid="p6-bar"
    >
      {P6_WITH_AI.map((m, i) => {
        const isOpen = openMenu === m.name;
        const slug = m.name.toLowerCase().replace(/\s+/g, '-');
        return (
          <button
            type="button"
            key={m.name}
            ref={(el) => { btnRefs.current[i] = el; }}
            role="menuitem"
            className={'mi' + (isOpen ? ' open' : '')}
            aria-haspopup="menu"
            aria-expanded={isOpen ? 'true' : 'false'}
            data-testid={'p6-menu-btn-' + slug}
            data-feature={m.aiAgents ? 'AHR21' : undefined}
            tabIndex={focusIdx === i ? 0 : -1}
            onClick={() => {
              setFocusIdx(i);
              setOpenMenu((o) => (o === m.name ? null : m.name));
            }}
            onMouseEnter={() => {
              if (openMenu) {
                setFocusIdx(i);
                setOpenMenu(m.name);
              }
            }}
          >
            {renderAccel(m.name, m.accel)}
          </button>
        );
      })}
      <span className="sp" aria-hidden="true" />
      <button
        type="button"
        ref={(el) => { btnRefs.current[P6_WITH_AI.length] = el; }}
        role="menuitem"
        className={'mi solv' + (openMenu === 'Solvarium' ? ' open' : '')}
        aria-haspopup="menu"
        aria-expanded={openMenu === 'Solvarium' ? 'true' : 'false'}
        data-testid="p6-menu-btn-solvarium"
        tabIndex={focusIdx === P6_WITH_AI.length ? 0 : -1}
        onClick={() => {
          setFocusIdx(P6_WITH_AI.length);
          setOpenMenu((o) => (o === 'Solvarium' ? null : 'Solvarium'));
        }}
        onMouseEnter={() => {
          if (openMenu) {
            setFocusIdx(P6_WITH_AI.length);
            setOpenMenu('Solvarium');
          }
        }}
      >
        <i className="dot" aria-hidden="true" />
        {tr('ws.p6mode.m_solvarium')}{' \u25BE'}
      </button>
      {openMenu && anchor ? (
        <P6Menu
          key={openMenu}
          menuName={openMenu}
          anchor={anchor}
          L={L}
          onClose={() => setOpenMenu(null)}
          app={app}
        />
      ) : null}
      {asking ? createPortal(<Confirm action={asking.action} onAnswer={(yes: boolean) => { const then = asking.then; setAsking(null); if (yes) then(); }} />, document.body) : null}
    </div>
  );
}
