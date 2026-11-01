// Key tips, as the Milestone ribbon: Alt alone shows a letter on every tab, the letter opens the tab and shows a code on every command, the code clicks it.
// Esc, a pointer press or leaving the window ends them. They only click what is on screen, so nothing runs twice. F10 stays with the favourite script.
import React from 'react';
import { createPortal } from 'react-dom';
import { keyCodes, tabLetters } from '../logic/keyTips.js';

const TABS = '[data-testid="rb-chat"], [data-testid="rb-file"], .hdr-groups button.grp', CMDS = '.ribbon .rb-cmd:not(:disabled), .ribbon .as-step, .ribbon .as-v';
const shown = (sel) => [...document.querySelectorAll(sel)].filter(el => el.getClientRects().length);
const at = (els, codes) => els.map((el, i) => { const r = el.getBoundingClientRect(); return { el, code: codes[i], x: r.left + r.width / 2, y: r.bottom - 3 }; });

export default function KeyTips() {
  const [tips, setTips] = React.useState(null), live = React.useRef(null);
  live.current = tips;
  React.useEffect(() => {
    let alone = false, buf = '';
    const tabs = () => { const els = shown(TABS); buf = ''; setTips({ stage: 'tabs', list: at(els, tabLetters(els.map(e => e.textContent))) }); };
    const cmds = () => { const els = shown(CMDS); buf = ''; setTips(els.length ? { stage: 'cmds', list: at(els, keyCodes(els.length)) } : null); };
    const end = () => { buf = ''; setTips(null); };
    const press = (k) => {
      const cur = live.current, hit = cur.list.find(t => t.code === buf + k);
      if (!hit) { buf = cur.list.some(t => t.code.startsWith(buf + k)) ? buf + k : ''; return; }
      buf = '';
      hit.el.click();
      if (cur.stage === 'tabs' && hit.el.dataset.gid) setTimeout(cmds, 80); else end();
    };
    const down = (e) => {
      if (e.key !== 'Alt') alone = false;
      if (e.key === 'Alt') { alone = !e.repeat; return; }
      if (!live.current) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.key === 'Escape') end();
      else if (e.key.length === 1) press(e.key.toUpperCase());
    };
    const up = (e) => {
      if (e.key !== 'Alt' || !alone) return;
      alone = false;
      e.preventDefault(); // keeps the browser's own menu focus off
      if (live.current) end(); else if (!document.querySelector('.fb, .ws-modal')) tabs();
    };
    const off = () => { alone = false; if (live.current) end(); };
    window.addEventListener('keydown', down, true); window.addEventListener('keyup', up, true); window.addEventListener('blur', off); window.addEventListener('pointerdown', off, true); window.addEventListener('resize', off);
    return () => { window.removeEventListener('keydown', down, true); window.removeEventListener('keyup', up, true); window.removeEventListener('blur', off); window.removeEventListener('pointerdown', off, true); window.removeEventListener('resize', off); };
  }, []);
  if (!tips) return null;
  return createPortal(<div className="keytips" data-testid="keytips" data-stage={tips.stage} aria-hidden="true">{tips.list.map(t => <span key={t.code} className="keytip" style={{ left: t.x, top: t.y }}>{t.code}</span>)}</div>, document.body);
}
