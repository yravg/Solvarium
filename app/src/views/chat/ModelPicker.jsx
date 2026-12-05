// CH02 model picker (CHS-006, 020..028): the model chip of the Home composer and its list, which opens ABOVE the chip (Decision 7).
// Search (autofocus), Auto first, a Compare switch with 2..max checkboxes and a counter, locked Premium rows that open "Upgrade to unlock",
// the key-mode filter. Up / Down move, Enter picks, Esc or a click outside closes and gives the focus back to the chip.
// Offline the rows are today's model setup (homeChat.localModels): a pick sets the chat provider exactly as the Models tab does.
// The rules live in chat/homeChat.js; the choice in useChatShell.js (setPick), shared with the compare columns.
import React from 'react';
import { tr } from '../../i18n/index.js';
import { G } from '../../workspace/shell/glyphs.jsx';
import * as H from '../../chat/homeChat.js';
import { setPick } from './useChatShell.js';
import { markOf } from './marks.js';

const Eye = () => <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>;
const Cols = () => <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="1.5" /><rect x="14" y="4" width="7" height="16" rx="1.5" /></svg>;

// Decision 7: the list opens above its chip. It is fixed to the chip's place so the page scroller never clips it (it may cover the Home menu
// bar, never the Start-from cards); it never runs past the top of the Home page: when the room above is short, the list inside shortens and scrolls.
export function useAbove(open, anchor, width) {
  const [style, setStyle] = React.useState(null);
  React.useLayoutEffect(() => {
    if (!open) { setStyle(null); return undefined; }
    const place = () => {
      const el = anchor.current; if (!el) return;
      const r = el.getBoundingClientRect(), w = Math.min(width, window.innerWidth - 32);
      const home = el.closest('.home'), top = home ? home.getBoundingClientRect().top : 0; // the Home page's top: the app's title and tab rows stay clear
      setStyle({ position: 'fixed', left: Math.max(16, Math.min(r.left, window.innerWidth - w - 16)), bottom: window.innerHeight - r.top + 6, top: 'auto', maxHeight: Math.max(160, r.top - top - 14) });
    };
    place();
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, anchor, width]);
  return style;
}

export function VendorMark({ row, big }) {
  const m = markOf(row), cls = 'hc-mk' + (big ? ' l' : '');
  if (m.url) return <span className={cls + ' v' + (m.auto ? ' sv' : '')} role="img" aria-label={row.auto ? tr('ws.chat.chip_auto') : (row.vendor || row.name)}><img src={m.url} alt="" /></span>;
  return <span className={cls} aria-hidden="true">{m.letter}</span>;
}

function Row({ r, id, compare, picked, act, onPick, onHover }) {
  const name = r.auto ? tr('ws.chat.chip_auto') : r.name;
  return (
    <div id={id} role="option" aria-selected={picked} className={'hc-r' + (picked ? ' sel' : '') + (act ? ' act' : '') + (r.locked ? ' lock' : '')}
      data-testid={'hc-pk-' + r.id} onMouseDown={e => e.preventDefault()} onClick={() => onPick(r)} onMouseMove={onHover}>
      {compare ? <span className={'hc-cb' + (picked ? ' on' : '')} aria-hidden="true">{picked ? <G n="check" s={10} /> : null}</span> : <span className={'hc-rad' + (picked ? ' on' : '')} aria-hidden="true" />}
      <VendorMark row={r} big />
      <div className="hc-bd">
        <span className="hc-nm">{name}
          {r.auto ? <span className="hc-rec">{tr('ws.chat.pk_rec')}</span> : null}
          {!r.auto && r.vendor ? <span className="hc-vb">{r.vendor}</span> : null}
          {r.tier === 'premium' && r.cost != null ? <span className="hc-pre">{tr('ws.chat.pk_premium')}</span> : null}
          {r.locked ? <span title={tr('ws.chat.pk_locked')}><G n="lock" s={13} /><span className="sr-only">{tr('ws.chat.pk_locked')}</span></span> : null}
        </span>
        <span className="hc-sub">
          {r.auto ? tr('ws.chat.pk_auto_sub') : r.local ? tr('ws.chat.pk_local') : null}
          {r.cost != null ? <span className="hc-bar" role="img" aria-label={tr('ws.chat.pk_cost', { n: r.cost })}>{[1, 2, 3].map(i => <i key={i} className={i <= r.cost ? 'f' : undefined} />)}</span> : null}
          {r.vision ? <span className="hc-vis"><Eye />{tr('ws.chat.pk_vision')}</span> : null}
        </span>
      </div>
    </div>
  );
}

// props: models (server list online, localModels offline), online, mode 'credits' | 'byok', byok (GET me), max (compareMax), pick (useChatShell),
// onLocal(row) offline pick, onSetup() opens Models, onPlans() / onKey() the lock card's buttons
export default function ModelPicker({ models, online, mode, byok, max, pick, onLocal, onSetup, onPlans, onKey, extra }) {
  const [open, setOpen] = React.useState(false), [q, setQ] = React.useState(''), [act, setAct] = React.useState(0);
  const [blocked, setBlocked] = React.useState(false), [lock, setLock] = React.useState(null);
  const wrap = React.useRef(null), chip = React.useRef(null), input = React.useRef(null);
  const rows = H.pickerRows(models, { query: q, compare: pick.compare, mode, byok });
  const ch = H.modelChip(pick, models);
  const above = useAbove(open, chip, 470);
  const close = (focus = true) => { setOpen(false); setQ(''); setLock(null); setBlocked(false); if (focus && chip.current) chip.current.focus(); };
  React.useEffect(() => { if (open && input.current) input.current.focus({ preventScroll: true }); }, [open]);
  React.useEffect(() => { setAct(0); }, [q, pick.compare]);
  React.useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (wrap.current && !wrap.current.contains(e.target)) close(false); };
    document.addEventListener('mousedown', out); return () => document.removeEventListener('mousedown', out);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const choose = (r) => {
    if (!r) return;
    if (r.locked) { setLock(r); return; } // CHS-027: a locked row never selects
    setLock(null);
    if (pick.compare) { const c = H.compareToggle(pick.sel, r.id, max); setBlocked(c.blocked); if (!c.blocked) setPick({ sel: c.sel }); return; }
    setPick({ model: r.id, last: r.id });
    if (r.local && onLocal) onLocal(r);
    setTimeout(() => close(), 80); // the highlight moves at once, the list closes after 80 ms (CH02 motion)
  };
  const flip = () => {
    setLock(null); setBlocked(false);
    if (pick.compare) { setPick(p => ({ compare: false, model: p.last || 'auto' })); return; } // CHS-026
    setPick(p => ({ compare: true, sel: H.compareStart(H.pickerRows(models, { compare: true, mode, byok }), p.model) }));
  };
  const keys = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); return; }
    if (!rows.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setAct(i => (i + 1) % rows.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct(i => (i - 1 + rows.length) % rows.length); }
    else if (e.key === 'Enter' && e.target === input.current) { e.preventDefault(); choose(rows[Math.min(act, rows.length - 1)]); }
  };
  React.useEffect(() => { const el = wrap.current && wrap.current.querySelector('.hc-r.act'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }, [act]);
  const picked = (r) => (pick.compare ? pick.sel.includes(r.id) : (pick.model || 'auto') === r.id);
  const offCompare = pick.compare && !online;
  const label = ch.kind === 'multi' ? tr('ws.chat.chip_multi', { n: ch.n }) : ch.kind === 'one' ? ch.name : tr('ws.chat.chip_auto');
  return (
    <span className="hc-anchor" ref={wrap} onKeyDown={open ? keys : undefined}>
      <button type="button" ref={chip} className={'home-cmp-ch' + (ch.kind === 'multi' ? ' on' : '')} aria-haspopup="dialog" aria-expanded={open} title={tr('ws.chat.chip_tip')}
        data-testid="home-cmp-model" onClick={() => (open ? close() : setOpen(true))}>
        {ch.kind === 'multi' ? <span className="hc-n" aria-hidden="true">{ch.n}</span> : <VendorMark row={ch.kind === 'one' ? ch : { auto: true }} />}
        <span className="home-cmp-nm">{label}</span><G n="chevd" s={14} cls="home-cmp-cv" />
      </button>
      {open ? (
        <div className="hc-pk" style={above || undefined} role="dialog" aria-label={tr(pick.compare ? 'ws.chat.pk_compare_title' : 'ws.chat.pk_title', { max })} data-testid="hc-picker">
          <div className="hc-pkh">
            <span className="hc-cap">{pick.compare ? tr('ws.chat.pk_compare_title', { max }) : tr('ws.chat.pk_title')}</span>
            {pick.compare && online ? <span className="hc-cnt" aria-label={tr('ws.chat.pk_count_label', { n: pick.sel.length, max })} data-testid="hc-pk-count">{tr('ws.chat.pk_count', { n: pick.sel.length, max })}</span> : null}
            <button type="button" className="hc-sw" role="switch" aria-checked={!!pick.compare} data-testid="hc-pk-compare" onClick={flip}><Cols />{tr('ws.chat.pk_compare')}<i aria-hidden="true" /></button>
          </div>
          {offCompare ? (
            <div className="hc-mid" role="status" data-testid="hc-pk-offline"><span>{tr('ws.chat.pk_offline_cmp')}</span></div>
          ) : <>
            <div className="hc-find2"><G n="search" s={14} />
              <input ref={input} value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ws.chat.pk_search')} aria-label={tr('ws.chat.pk_search')} data-testid="hc-pk-search"
                role="combobox" aria-expanded="true" aria-controls="hc-pk-rows" aria-activedescendant={rows.length ? 'hc-pk-o' + Math.min(act, rows.length - 1) : undefined} />
            </div>
            <div className="hc-rows" id="hc-pk-rows" role="listbox" aria-label={tr('ws.chat.pk_models')} aria-multiselectable={pick.compare || undefined}>
              {rows.length ? rows.map((r, i) => <Row key={r.id} r={r} id={'hc-pk-o' + i} compare={pick.compare} picked={picked(r)} act={i === act} onPick={choose} onHover={() => setAct(i)} />)
                : <div className="hc-mid" data-testid="hc-pk-none"><b>{tr('ws.chat.pk_none')}</b><span>{tr('ws.chat.pk_none_sub')}</span></div>}
            </div>
          </>}
          {extra && !pick.compare ? extra(close) : null}
          {lock ? (
            <div className="hc-card" role="alertdialog" aria-label={tr('ws.chat.pk_up_title')} data-testid="hc-pk-lock">
              <b>{tr('ws.chat.pk_up_title')}</b><p>{tr('ws.chat.pk_up_body', { name: lock.name })}</p>
              <div className="hc-ra">
                <button type="button" className="hc-bt" data-testid="hc-pk-plans" onClick={() => { close(); if (onPlans) onPlans(); }}>{tr('ws.chat.pk_plans')}</button>
                <button type="button" className="hc-bg" data-testid="hc-pk-key" onClick={() => { close(); if (onKey) onKey(); }}>{tr('ws.chat.pk_key')}</button>
              </div>
            </div>) : null}
          {pick.compare && online ? <div className={'hc-pkf' + (blocked ? ' warn' : '')} role={blocked ? 'status' : undefined} data-testid="hc-pk-max">{tr('ws.chat.pk_max', { max })}</div>
            : mode === 'byok' && online ? <div className="hc-pkf"><button type="button" className="home-link" style={{ marginLeft: 0 }} onClick={() => { close(); if (onKey) onKey(); }}>{tr('ws.chat.pk_byok_foot')}</button></div>
              : onSetup ? <div className="hc-pkf"><button type="button" className="home-link" data-testid="hc-pk-setup" onClick={() => { close(false); onSetup(); }}>{tr('ws.chat.pk_setup')}</button></div> : null}
        </div>) : null}
    </span>
  );
}
