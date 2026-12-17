import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'; // Phone shell slice 1 (port of Clausarium F313): rules phone-shell.js, tests scripts/test-phone-shell*.mjs
import { tr, addStrings } from '../../i18n/index.js';
import phoneStrings from '../../i18n/ws/phone.json' with { type: 'json' };
import { G } from '../shell/glyphs.jsx';
import { PHONE_CLOSED, PHONE_QUERY, PHONE_TABS, phoneReduce, phoneTabOf } from './phone-shell.js';
import { CARD_TABLES, tableMark } from '../logic/phoneCards.js';
import './phone.css';
import '../../views/phone-cards.css';

addStrings(phoneStrings);
const mq = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_QUERY) : null);
const subscribe = (cb) => { const m = mq(); if (!m) return () => {}; m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); };
const snapshot = () => Boolean(mq()?.matches);
const usePhone = () => useSyncExternalStore(subscribe, snapshot, () => false);
const MARKS = ['phone', 'phoneMenu', 'phoneSheet'];
const HomeGlyph = () => <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-5h4v5" /></svg>;

export default function PhoneShell({ app }) { // below 600 px the desktop frame stays mounted and phone.css re-lays it out under html[data-phone="1"]; nothing is removed
  const phone = usePhone(), tab = app.state.tab;
  const [st, setSt] = useState(PHONE_CLOSED);
  const act = (a) => setSt((s) => phoneReduce(s, a));
  const opener = useRef(null);

  useLayoutEffect(() => { // mark <html> before paint (also lifts the root's 1024 px floor); clear every mark on a wider screen or on unmount
    const d = document.documentElement.dataset;
    if (!phone) { MARKS.forEach((k) => delete d[k]); return undefined; }
    d.phone = '1'; d.phoneMenu = st.menu ? '1' : '0'; d.phoneSheet = st.sheet ? '1' : '0';
    if (st.menu) { const host = document.querySelector('.ws-host'); document.documentElement.style.setProperty('--phone-host-top', Math.round(host ? host.getBoundingClientRect().top : 0) + 'px'); }
    return undefined;
  }, [phone, st]);
  useEffect(() => () => { MARKS.forEach((k) => delete document.documentElement.dataset[k]); }, []);
  useEffect(() => { act('navigate'); }, [tab]);
  useEffect(() => { // mark the wide tables (Projects, Home, navigator) so phone-cards.css can turn each row into a card
    const root = document.querySelector('.app-root') || document.body;
    const clear = () => root.querySelectorAll('[data-ph-cards]').forEach((table) => {
      delete table.dataset.phCards;
      table.querySelectorAll('[data-ph-label]').forEach((td) => { delete td.dataset.phLabel; delete td.dataset.phPrimary; });
    });
    if (!phone) { clear(); return undefined; }
    let raf = 0;
    const apply = () => {
      root.querySelectorAll(CARD_TABLES).forEach((table) => {
        const ths = [...table.querySelectorAll('thead th')];
        if (!ths.length) return;
        const mark = tableMark(ths.map((th) => (th.innerText || '').replace(/\s+/g, ' ').trim()));
        if (table.dataset.phCards !== '1') table.dataset.phCards = '1';
        table.querySelectorAll('tbody tr').forEach((tr) => {
          [...tr.children].filter((el) => el.tagName === 'TD').forEach((td, i) => {
            const label = mark.labels[i] || '';
            if (td.dataset.phLabel !== label) td.dataset.phLabel = label;
            if (i === mark.primary) { if (td.dataset.phPrimary !== '1') td.dataset.phPrimary = '1'; }
            else if (td.dataset.phPrimary) delete td.dataset.phPrimary;
          });
        });
      });
    };
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(apply); };
    schedule();
    const mo = new MutationObserver(schedule);
    mo.observe(root, { childList: true, subtree: true });
    return () => { cancelAnimationFrame(raf); mo.disconnect(); clear(); };
  }, [phone, tab]);
  useEffect(() => {
    if (!phone) return undefined;
    const giveBack = () => { const back = opener.current; if (back) back.focus(); };
    const esc = (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const d = document.documentElement.dataset;
      if (d.phoneMenu !== '1' && d.phoneSheet !== '1') return;
      e.preventDefault();
      giveBack();
      act('close');
    };
    const nav = () => act('navigate');
    window.addEventListener('keydown', esc); window.addEventListener('hashchange', nav);
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('hashchange', nav); };
  }, [phone]);
  useEffect(() => { // while the drawer or the sheet is open, Tab stays inside it and the first control takes focus
    if (!phone || (!st.menu && !st.sheet)) return undefined;
    const roots = st.menu ? ['.ws-nav', '.ws-rail', '.gtop', '.ws-status', '.ph-menu', '.ph-tabs'] : ['.ws-insp', '.ph-sheet', '.ph-tabs'];
    const items = () => roots.flatMap((sel) => [...document.querySelectorAll(sel)]).flatMap((root) => [...root.querySelectorAll('button, a[href], input, select, textarea')])
      .filter((el) => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length > 0);
    const list = items();
    if (list[0]) list[0].focus();
    const trap = (e) => {
      if (e.key !== 'Tab') return;
      const all = items();
      if (!all.length) return;
      const i = all.indexOf(document.activeElement);
      const next = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : (i < 0 || i === all.length - 1 ? 0 : i + 1);
      e.preventDefault();
      all[next].focus();
    };
    document.addEventListener('keydown', trap);
    return () => document.removeEventListener('keydown', trap);
  }, [phone, st.menu, st.sheet]);

  if (!phone) return null;
  const cur = phoneTabOf(tab);
  const toggle = (a) => (e) => { opener.current = e.currentTarget; act(a); };
  const go = (key) => { act('navigate'); if (app.state.tab !== key) app.setState({ tab: key, menu: null }); };
  return (
    <>
      <button type="button" className="ph-btn ph-menu" data-testid="phone-menu" aria-expanded={st.menu ? 'true' : 'false'}
        aria-label={tr(st.menu ? 'ws.phone.menu_close' : 'ws.phone.menu_open')} title={tr(st.menu ? 'ws.phone.menu_close' : 'ws.phone.menu_open')} onClick={toggle('menu')}>
        <G n={st.menu ? 'close' : 'menu'} s={18} />
      </button>
      <button type="button" className="ph-btn ph-sheet" data-testid="phone-sheet" aria-expanded={st.sheet ? 'true' : 'false'}
        aria-label={tr(st.sheet ? 'ws.phone.sheet_close' : 'ws.phone.sheet_open')} title={tr(st.sheet ? 'ws.phone.sheet_close' : 'ws.phone.sheet_open')} onClick={toggle('sheet')}>
        <G n={st.sheet ? 'close' : 'panes'} s={18} />
      </button>
      {st.menu || st.sheet ? <button type="button" className="ph-scrim" data-testid="phone-scrim" aria-label={tr('ws.phone.close')} tabIndex={-1} onClick={() => { const back = opener.current; act('close'); if (back) back.focus(); }} /> : null}
      <nav className="ph-tabs" aria-label={tr('ws.phone.places')} data-testid="phone-tabs">
        {PHONE_TABS.map((t) => (
          <button key={t.key} type="button" className="ph-tab" data-testid={'phone-tab-' + t.key} aria-current={cur === t.key ? 'page' : undefined} onClick={() => go(t.key)}>
            {t.icon === 'home' ? <HomeGlyph /> : <G n={t.icon} s={20} />}
            <span>{tr(t.label)}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
