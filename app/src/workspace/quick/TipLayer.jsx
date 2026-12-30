import {tipAnchorVisible,watchTip} from './tipAnchor.ts';
// The one tooltip (U12 / shared kit): a delegated layer, no per-control wiring. After TIP_DELAY ms of hover, or on keyboard focus, the control under
// the pointer shows what it is and its shortcut. The text comes from logic/tips.js (data-tip, title / aria-label, window frame, Gantt row, the
// command registry, visible text); the native title is set aside while the bubble can show, so a control never has two tooltips.
// Hides on leave, blur, press, wheel or Esc. The shortcut part follows the U12 switch "shortcuts in tooltips".
import React, { useEffect, useRef, useState } from 'react';
import { getLocale } from '../../i18n/index.ts';
import { tooltipIndex, TOOLTIP_ALIASES } from '../logic/discover.js';
import { effectiveKeys, formatCombo } from '../logic/keys.js';
import { featureTip, isLabelledContainer, rowTip, stripKeys, TIP_DELAY } from '../logic/tips.js';
import { clampPos } from './rowDom.ts';
import { ctrlName } from '../logic/ctrlName.ts';

export const SEL = '[data-tip], [title], [aria-label], button, [role="button"], [role="tab"], a, summary, [data-ws-title], [data-testid^="gt-row-"]';
export const clean = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const plain = (s) => stripKeys(s).slice(0, 120);
export const featureOfFrame = (el) => {
  const f = el && el.closest ? el.closest('[data-ws-gid]') : null;
  return f ? (f.getAttribute('data-testid') || '').replace(/^ws-win-/, '').replace(/#\d+$/, '') : null;
};

export default function TipLayer({ app, build, keymap, platform, ready }) {
  const [tip, setTip] = useState(null); // { text, keys:[shown], x, y }
  const st = useRef({ timer: 0, el: null, title: null, kbd: false, idx: { k: '', v: null } });

  useEffect(() => {
    if (!ready) return undefined;
    const s = st.current;
    const prefs = () => app.wsApi().prefs('U12');
    const index = () => {
      const k = getLocale() + '|' + keymap.version() + '|' + platform;
      if (s.idx.k !== k) { const cmds = build(); s.idx = { k, v: { idx: tooltipIndex(cmds, TOOLTIP_ALIASES), byId: new Map(cmds.map(c => [c.id, c])) } }; }
      return s.idx.v;
    };
    const resolve = (el) => {
      const own = el.getAttribute('data-tip');
      if (own) return { text: own, keys: (el.getAttribute('data-tip-keys') || '').split('|').filter(Boolean).map(k => formatCombo(k, platform)) };
      const row = /^gt-row-(.+)$/.exec(el.getAttribute('data-testid') || '');
      if (row) { const a = app.project && app.project.activities.find(x => x.id === row[1]); return a ? { text: rowTip(a, app.unit ? app.unit() : 'wd'), keys: [] } : null; }
      if (el.hasAttribute('data-ws-title')) {
        const id = featureOfFrame(el), f = id && app.wsFeature ? app.wsFeature(id) : null;
        if (f) { const t = featureTip(f, null, platform); return { text: t.text, keys: t.shown }; }
      }
      const name = plain(ctrlName(el));
      if (!name) return null;
      const { idx, byId } = index();
      const id = idx.get(clean(name)) || idx.get(clean(el.textContent));
      const cmd = id && byId.get(id);
      return { text: name, keys: cmd ? effectiveKeys(cmd, keymap).map(k => formatCombo(k, platform)) : [] };
    };
    const hide = () => {
      clearTimeout(s.timer);
      s.observer?.disconnect(); s.observer=null;
      if (s.el && s.title != null) { if (!s.el.hasAttribute('title')) s.el.setAttribute('title', s.title); s.el.removeAttribute('data-wq-title'); } // a re-render may have set a newer title
      if (s.el) s.el.removeAttribute('aria-describedby');
      s.el = null; s.title = null;
      setTip(null);
    };
    const start = (target, delay, kbd) => {
      if (!target || !target.closest || target.closest('[data-wq-capture], .wq-cm, .wq-tipbubble, [data-bar], .ws-fav')) return;
      const el = target.closest(SEL);
      if (!el || el === s.el || isLabelledContainer(el)) return;
      hide();
      const t = el.getAttribute('title');
      if (t && !kbd) { el.setAttribute('data-wq-title', t); el.removeAttribute('title'); s.title = t; } // set the native tooltip aside (it never shows on keyboard focus)
      s.el = el;
      s.timer = setTimeout(() => {
        if (!tipAnchorVisible(el)) return hide();
        const r = resolve(el);
        if (!r || !r.text) return;
        s.observer=watchTip(el,hide);
        const b = el.getBoundingClientRect();
        el.setAttribute('aria-describedby', 'wq-tipbubble');
        const rb = el.closest && el.closest('.rb-row'); // F18: a ribbon control's bubble never hangs below the ribbon over the project title row
        setTip({ text: r.text, keys: prefs().get('tooltips', true) === false ? [] : r.keys, x: b.left, y: b.bottom + 6, top: b.top, floor: rb ? rb.getBoundingClientRect().bottom : null });
      }, delay);
    };
    const over = (e) => start(e.target, TIP_DELAY);
    const out = (e) => { if (s.el && !(e.relatedTarget && s.el.contains(e.relatedTarget))) hide(); };
    const focus = (e) => { if (s.kbd) start(e.target, TIP_DELAY, true); };
    const key = (e) => { s.kbd = true; if (e.key === 'Escape') hide(); };
    const ptr = () => { s.kbd = false; hide(); };
    document.addEventListener('pointerover', over, true);
    document.addEventListener('pointerout', out, true);
    document.addEventListener('focusin', focus, true);
    document.addEventListener('focusout', hide, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('pointerdown', ptr, true);
    window.addEventListener('wheel', hide, { passive: true });
    return () => {
      hide();
      document.removeEventListener('pointerover', over, true);
      document.removeEventListener('pointerout', out, true);
      document.removeEventListener('focusin', focus, true);
      document.removeEventListener('focusout', hide, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('pointerdown', ptr, true);
      window.removeEventListener('wheel', hide);
    };
  }, [ready, platform]);

  if (!tip) return null;
  return <Bubble tip={tip} />;
}

function Bubble({ tip }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ x: tip.x, y: tip.y });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    const fab = document.querySelector('[data-testid="agent-fab"]'), fr = fab ? fab.getBoundingClientRect() : null, hit = (y) => !!fr && tip.x < fr.right && tip.x + w > fr.left && y < fr.bottom && y + h > fr.top && tip.top !== fr.top;
    const flip = tip.y + h > window.innerHeight - 8 || hit(tip.y) || (tip.floor != null && tip.y + h > tip.floor); // no room below, over the floating Agent button, or below the ribbon: show above
    setPos(clampPos(tip.x, flip ? tip.top - h - 6 : tip.y, w, h, window.innerWidth, window.innerHeight));
  }, [tip]);
  return (
    <div ref={ref} id="wq-tipbubble" className="wq-tipbubble" role="tooltip" data-testid="wq-tipbubble" style={{ left: pos.x, top: pos.y }}>
      <span>{tip.text}</span>
      {tip.keys.map((k, i) => <kbd key={i}>{k}</kbd>)}
    </div>
  );
}
