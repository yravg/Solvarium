// CH02 Skill chip (CHS-007, 030; Decision 6): No skill (default), the five named agent presets, then All skills… (all 14 of
// agent/presets.js) in the same place with Back. The choice is a preset id, never text in the box. Opens above the chip like the
// model picker; Up / Down move, Enter or Space picks, Esc or a click outside closes and gives the focus back to the chip.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from '../../workspace/shell/glyphs.jsx';
import { PRESETS } from '../../agent/presets.js';
import { SKILL_SHORT, skillById } from '../../chat/homeChat.js';
import { useAbove } from './ModelPicker.jsx';

const Star = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l2.2 5.3L20 9l-4.2 3.8L17 18.5 12 15.6 7 18.5l1.2-5.7L4 9l5.8-.7L12 3z" /></svg>;
export const skillLabel = (id) => tr('ws.ag.p_' + String(id).replace(/-/g, '_'));

export default function SkillMenu({ skill, onSkill }) {
  const [open, setOpen] = React.useState(false), [all, setAll] = React.useState(false);
  const wrap = React.useRef(null), chip = React.useRef(null), menu = React.useRef(null);
  const above = useAbove(open, chip, all ? 340 : 300);
  const close = (focus = true) => { setOpen(false); setAll(false); if (focus && chip.current) chip.current.focus(); };
  React.useEffect(() => {
    if (!open || !menu.current) return;
    const items = [...menu.current.querySelectorAll('[role^=menuitem]')];
    (items.find(x => x.getAttribute('aria-checked') === 'true') || items[0] || menu.current).focus();
  }, [open, all]);
  React.useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (wrap.current && !wrap.current.contains(e.target)) close(false); };
    document.addEventListener('mousedown', out); return () => document.removeEventListener('mousedown', out);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id) => { onSkill(id); close(); };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); if (all) setAll(false); else close(); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = [...menu.current.querySelectorAll('[role^=menuitem]')], i = items.indexOf(document.activeElement);
    const n = items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]; if (n) n.focus();
  };
  const item = (id, name, sub, extra = {}) => (
    <div key={id || 'none'} className={'hc-r' + (extra.checked ? ' sel' : '')} role={extra.role || 'menuitemradio'} aria-checked={extra.role ? undefined : !!extra.checked} tabIndex={-1}
      data-testid={'hc-sk-' + (id || 'none')} onClick={extra.onClick || (() => pick(id))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); (extra.onClick || (() => pick(id)))(); } }}>
      {extra.role ? null : <span className={'hc-rad' + (extra.checked ? ' on' : '')} aria-hidden="true" />}
      <div className="hc-bd"><span className="hc-nm" style={extra.link ? { color: 'var(--accent-ink)' } : undefined}>{name}</span>{sub ? <span className="hc-sub">{sub}</span> : null}</div>
      {extra.link ? <G n="chevr" s={14} /> : null}
    </div>
  );
  const isAuto = skill === 'auto';
  const on = skillById(skill) ? skill : null;
  return (
    <span className="hc-anchor" ref={wrap}>
      <button type="button" ref={chip} className={'home-cmp-ch' + (on || isAuto ? ' on' : '')} aria-haspopup="menu" aria-expanded={open} data-testid="home-cmp-skill" onClick={() => (open ? close() : setOpen(true))}>
        <Star /><span className="home-cmp-nm">{on ? skillLabel(on) : isAuto ? tr('ws.chat.sk_chip_auto') : tr('ws.chat.sk_chip')}</span><G n="chevd" s={14} cls="home-cmp-cv" />
      </button>
      {open ? (
        <div ref={menu} className={'hc-menu2' + (all ? ' all' : '')} style={above ? { ...above, maxHeight: Math.min(above.maxHeight, all ? 310 : 420) } : undefined} role="menu" tabIndex={-1} aria-label={all ? tr('ws.chat.sk_all_title', { n: PRESETS.length }) : tr('ws.chat.sk_title')} data-testid="hc-skills" onKeyDown={onKey}>
          {all ? <>
            <div className="hc-pkh"><button type="button" className="hc-back" aria-label={tr('ws.chat.sk_back')} data-testid="hc-sk-back" onClick={() => setAll(false)}><G n="chevl" s={14} /></button><span className="hc-cap">{tr('ws.chat.sk_all_title', { n: PRESETS.length })}</span></div>
            {PRESETS.map(p => item(p.id, skillLabel(p.id), null, { checked: on === p.id }))}
          </> : <>
            <div className="hc-pkh"><span className="hc-cap">{tr('ws.chat.sk_title')}</span></div>
            {item('auto', <>{tr('ws.chat.sk_auto')}<span className="hc-dim"> {tr('ws.chat.sk_default')}</span></>, tr('ws.chat.sk_auto_sub'), { checked: isAuto })}
            {item(null, tr('ws.chat.sk_none'), tr('ws.chat.sk_none_sub'), { checked: !on && !isAuto })}
            {SKILL_SHORT.map(id => item(id, skillLabel(id), tr('ws.chat.sk_h_' + id), { checked: on === id }))}
            {item('all', tr('ws.chat.sk_all'), tr('ws.chat.sk_all_sub'), { role: 'menuitem', link: true, onClick: () => setAll(true) })}
          </>}
        </div>) : null}
    </span>
  );
}
