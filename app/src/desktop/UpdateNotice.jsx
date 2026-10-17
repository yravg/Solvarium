// RS-DESK.3: the desktop app's update notice. main.jsx loads it only on 127.0.0.1 (the desktop window's origin); it asks the sidecar's
// updater (engine-rs/crates/solvarium-desktop/sidecar/update.mjs) and shows nothing when the route is missing or updates are off.
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { addStrings, tr, useLocale } from '../i18n/index.js';
import strings from '../i18n/ws/desk.js';
import { bestEffort } from '../util/safe.js';
addStrings(strings);

const API = '/api/desktop/update';
const post = (action) => fetch(API + '/' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).then(r => r.json());

function UpdateNotice() {
  useLocale();
  const [u, setU] = useState(null), [hidden, setHidden] = useState(false);
  useEffect(() => { fetch(API).then(r => (r.ok ? r.json() : null)).then(setU, bestEffort('no desktop updater on this server')); }, []);
  useEffect(() => { // follow a running download
    if (!u || u.state !== 'downloading') return undefined;
    const t = setTimeout(() => fetch(API).then(r => r.json()).then(setU, () => setU(x => ({ ...x }))), 1500); // a failed poll polls again
    return () => clearTimeout(t);
  }, [u]);
  if (hidden || !u || !u.enabled || !u.latest || !['available', 'downloading', 'ready', 'error', 'installing'].includes(u.state)) return null;
  const act = (a) => post(a).then(setU, (e) => setU({ ...u, state: 'error', error: e.message }));
  const v = u.latest.version;
  const btn = (label, onClick, primary) => <button type="button" className={'btn ' + (primary ? 'primary' : 'ghost')} onClick={onClick}>{label}</button>;
  return (
    <div role="status" aria-live="polite" aria-label={tr('desk.upd.region')} data-testid="desk-update"
      style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 9000, maxWidth: 360, padding: '12px 14px', background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--line-2)', borderRadius: 8, boxShadow: 'var(--shadow-pop)', fontSize: 13 }}>
      <div style={{ marginBottom: 10 }}>
        {u.state === 'available' && tr('desk.upd.available', { v, c: u.current })}
        {u.state === 'downloading' && tr('desk.upd.downloading', { v })}
        {u.state === 'ready' && tr('desk.upd.ready', { v })}
        {u.state === 'installing' && tr('desk.upd.installing')}
        {u.state === 'error' && tr('desk.upd.error', { e: u.error })}
      </div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        {u.state === 'available' && btn(tr('desk.upd.download'), () => act('download'), true)}
        {u.state === 'ready' && btn(tr('desk.upd.install'), () => act('install'), true)}
        {u.state === 'error' && btn(tr('desk.upd.retry'), () => act('check'), true)}
        {u.state !== 'installing' && btn(tr('desk.upd.later'), () => setHidden(true))}
      </div>
    </div>
  );
}

export function mount() {
  const el = document.createElement('div');
  document.body.appendChild(el);
  createRoot(el).render(<UpdateNotice />);
}
