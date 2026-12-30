// Key tips, as the Milestone ribbon: Alt alone shows a letter on every tab, then a code on every command.
import React from 'react';
import { createPortal } from 'react-dom';
import { keyCodes, tabLetters } from '../logic/keyTips.ts';

interface KeyTipItem {
  el: HTMLElement;
  code: string;
  x: number;
  y: number;
}

interface KeyTipState {
  stage: 'tabs' | 'cmds';
  list: KeyTipItem[];
}

const TABS = '[data-testid="rb-file"], .hdr-groups button.grp', CMDS = '.ribbon .rb-cmd:not(:disabled), .ribbon .as-step, .ribbon .as-v';
const shown = (sel: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => el.getClientRects().length > 0);
const at = (els: HTMLElement[], codes: string[]): KeyTipItem[] => els.map((el, i) => {
  const r = el.getBoundingClientRect();
  return { el, code: codes[i], x: r.left + r.width / 2, y: r.bottom - 3 };
});

export default function KeyTips() {
  const [tips, setTips] = React.useState<KeyTipState | null>(null);
  const live = React.useRef<KeyTipState | null>(null);
  live.current = tips;
  React.useEffect(() => {
    let alone = false, buf = '';
    const tabs = (): void => { const els = shown(TABS); buf = ''; setTips({ stage: 'tabs', list: at(els, tabLetters(els.map((e) => e.textContent || ''))) }); };
    const cmds = (): void => { const els = shown(CMDS); buf = ''; setTips(els.length ? { stage: 'cmds', list: at(els, keyCodes(els.length)) } : null); };
    const end = (): void => { buf = ''; setTips(null); };
    const press = (k: string): void => {
      const cur = live.current;
      if (!cur) return;
      const hit = cur.list.find((t) => t.code === buf + k);
      if (!hit) { buf = cur.list.some((t) => t.code.startsWith(buf + k)) ? buf + k : ''; return; }
      buf = '';
      hit.el.click();
      if (cur.stage === 'tabs' && hit.el.dataset.gid) setTimeout(cmds, 80); else end();
    };
    const down = (e: KeyboardEvent): void => {
      if (e.key !== 'Alt') alone = false;
      if (e.key === 'Alt') { alone = !e.repeat; return; }
      if (!live.current) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === 'Escape') end();
      else if (e.key.length === 1) press(e.key.toUpperCase());
    };
    const up = (e: KeyboardEvent): void => {
      if (e.key !== 'Alt' || !alone) return;
      alone = false;
      e.preventDefault();
      if (live.current) end();
      else if (!document.querySelector('.fb, .ws-modal, .oe-drop')) {
        if (document.querySelector('.oe-combined')) cmds();
        else tabs();
      }
    };
    const off = (): void => { alone = false; if (live.current) end(); };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', off); window.addEventListener('pointerdown', off, true); window.addEventListener('resize', off);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', off); window.removeEventListener('pointerdown', off, true); window.removeEventListener('resize', off); };
  }, []);
  if (!tips) return null;
  return createPortal(<div className="keytips" data-testid="keytips" data-stage={tips.stage} aria-hidden="true">{tips.list.map((t) => <span key={t.code} className="keytip" style={{ left: t.x, top: t.y }}>{t.code}</span>)}</div>, document.body);
}
