import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'; // Phone shell slice 1 (port of Clausarium F313): rules phone-shell.js, tests scripts/test-phone-shell*.mjs
import { tr, addStrings } from '../../i18n/index.js';
import phoneStrings from '../../i18n/ws/phone.js';
import { G } from '../shell/glyphs.jsx';
import { PHONE_CLOSED, PHONE_QUERY, PHONE_TABS, phoneReduce, phoneTabOf } from './phone-shell.js';
import './phone.css';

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
  useEffect(() => {
    if (!phone) return undefined;
    const esc = (e) => { if (e.key !== 'Escape') return; const d = document.documentElement.dataset; if ((d.phoneMenu === '1' || d.phoneSheet === '1') && opener.current) opener.current.focus(); act('close'); };
    const nav = () => act('navigate');
    window.addEventListener('keydown', esc); window.addEventListener('hashchange', nav);
    return () => { window.removeEventListener('keydown', esc); window.removeEventListener('hashchange', nav); };
  }, [phone]);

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
      {st.menu || st.sheet ? <button type="button" className="ph-scrim" data-testid="phone-scrim" aria-label={tr('ws.phone.close')} tabIndex={-1} onClick={() => act('close')} /> : null}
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
