// The kit's key dispatcher (F28): one keydown listener that runs the hotkey registry. Two phases:
//  capture  a shell / panel key the user REMAPPED: the new combo is turned into the handler's own default key (a synthetic event the shell already understands),
//           the old combo is swallowed. The shell code is not touched; matchShellKey / matchPanelKey stay the one reading of those keys.
//  bubble   defs that carry a handler (commands and feature windows): run unless the event was handled, the planner is typing, or the key belongs to a row
//           command and the focus is elsewhere. A command that is not available now (no selection, viewer) lets the key through, except the calculation and
//           save keys, which are always taken from the browser and say why they did nothing. Row keys (Delete, Ctrl+D, Alt+Up ...) act on the Gantt only: the
//           selection is a Gantt thing, and a stray Delete on another tab must never remove rows.
import { useEffect, useRef } from 'react';
import { getHotkeys, eventCombo, parseCombo } from '../logic/hotkeys.js';
import { defineAllKeys } from '../logic/hotkeyDefs.js';
import { COMMANDS, commandState } from '../logic/commands.js';
import { tr } from '../../i18n/index.js';

export const isTyping = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

function synth(combo) {
  const c = parseCombo(combo);
  if (!c) return null;
  const k = c.key, letter = /^[A-Z]$/.test(k), digit = /^[0-9]$/.test(k);
  const init = { key: letter ? (c.shift ? k : k.toLowerCase()) : k === 'BkSp' ? 'Backspace' : k, code: letter ? 'Key' + k : digit ? 'Digit' + k : /^F\d/.test(k) ? k : k, ctrlKey: c.ctrl, altKey: c.alt, shiftKey: c.shift, bubbles: true, cancelable: true };
  const e = new KeyboardEvent('keydown', init);
  Object.defineProperty(e, '__hk', { value: true });
  return e;
}

export function useKitKeys(app, vRef, hooks) {
  const hk = getHotkeys();
  const hooksRef = useRef(hooks); hooksRef.current = hooks;
  useEffect(() => {
    const off = defineAllKeys(hk, app.wsFeatures());
    const ctx = () => ({ app, api: app.wsApi(), t: tr, tabs: tabsOf(vRef.current), openContextAtFocus: hooksRef.current.openContextAtFocus });
    const onCapture = (e) => {
      if (e.__hk || window.__kitCapturing) return;
      const c = eventCombo(e);
      if (!c) return;
      for (const d of hk.list()) {
        if (d.owner !== 'shell' && d.owner !== 'panels') continue;
        if (!d.changed || d.pattern) continue;
        if (d.keys.includes(c)) { const s = synth(d.defaults[0]); if (s) { e.preventDefault(); e.stopImmediatePropagation(); window.dispatchEvent(s); } return; }
        if (d.defaults.includes(c)) { e.stopImmediatePropagation(); return; } // released: the key now means nothing for the shell
      }
    };
    const onKey = (e) => {
      if (e.defaultPrevented || e.__hk || window.__kitCapturing || !app.state.ready) return;
      const d = hk.match(e);
      if (!d) return;
      const tgt = e.target, typing = isTyping(tgt), inFrame = !!(tgt && tgt.closest && tgt.closest('.ws-win'));
      if (typing && !d.typing) return;
      if (d.scope === 'gantt' && (app.state.tab !== 'gantt' || typing || inFrame)) return;
      if (d.rows && (app.state.tab !== 'gantt' || inFrame || (tgt && tgt.closest && tgt.closest('[data-bar]') && ['Delete', 'Insert'].includes(d.keys[0])))) return;
      if (d.id === 'edit.copy' && window.getSelection && String(window.getSelection()).length) return; // a text selection copies as text
      const cmd = COMMANDS.find(c => c.id === d.id), x = ctx();
      if (cmd) {
        const st = commandState(cmd, x);
        if (st.disabled) {
          if (d.rows) return;                                  // not for this key now: the browser keeps it
          e.preventDefault(); x.api.toast(/^ws\./.test(st.reason) ? tr(st.reason) : st.reason); return;
        }
      }
      if (d.scope === 'main' && inFrame) return;
      e.preventDefault();
      d.run(x, e);
    };
    window.addEventListener('keydown', onCapture, true);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onCapture, true); window.removeEventListener('keydown', onKey); off(); };
  }, []);
}

export const tabsOf = (v) => [...((v && v.mainTabs) || []), ...((v && v.labTabs) || [])].map(t => ({ key: t.key, label: t.label }));
