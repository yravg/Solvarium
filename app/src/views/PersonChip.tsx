// @ts-nocheck
import React from 'react';
import { createPortal } from 'react-dom'; // F205 status-bar person chip (port of Clausarium UserChip 30842169): who is signed in, Sign out, and for an organisation owner or a server admin the People & Access screen F205. Hidden without a server (nobody signs in then).
import { addStrings, tr } from '../i18n/index.js';
import strings from '../i18n/ws/people.json' with { type: 'json' };
import { readAccount, pickOrg, savedOrg, signOut } from '../projects/account.ts';
import { canManage, chipLabel } from '../workspace/logic/peopleAccess.ts';
import { setHiddenFromMe } from '../workspace/logic/memberHidden.js';
import '../workspace/windows/people-access.css';
addStrings(strings);

export default function PersonChip({ app }: Record<string, any>) {
  const [me, setMe] = React.useState(null);
  const [open, setOpen] = React.useState(false);
  const box = React.useRef(null), menu = React.useRef(null);
  const [at, setAt] = React.useState({ top: 0, right: 0 });
  React.useEffect(() => {
    let live = true;
    readAccount().then(async a => {
      if (!live || a.state !== 'signed-in') return;
      const admin = typeof a.me.admin === 'boolean' ? a.me.admin : await fetch('/api/auth/gate', { credentials: 'same-origin' }).then(r => r.headers.get('x-solv-admin') === '1', () => false);
      const next = { ...a.me, admin };
      setHiddenFromMe(next);
      if (live) setMe(next);
    });
    return () => { live = false; };
  }, []);
  React.useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (box.current && !box.current.contains(e.target) && !(menu.current && menu.current.contains(e.target))) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  if (!me || !me.user) return null;
  const org = (pickOrg(me, savedOrg(globalThis.localStorage)) || {}).id;
  const manage = canManage(me, org) && app && app.wsOpen;
  const out = () => signOut().finally(() => globalThis.location.reload());
  return (
    <span className="pa-chip" ref={box}>
      <button type="button" className="it btn sm ghost" data-testid="pa-chip" aria-haspopup="menu" aria-expanded={open ? 'true' : 'false'}
        title={tr('ws.pa.chip_tip', { email: me.user.email })} onClick={() => { const r = box.current.getBoundingClientRect(); setAt({ top: r.top, right: r.right }); setOpen(o => !o); }}>
        <span className="pa-chip-name">{chipLabel(me.user)}</span>
      </button>
      {open ? createPortal(
        <span role="menu" className="pa-box pa-menu" data-testid="pa-chip-menu" ref={menu}
          style={{ bottom: Math.max(0, globalThis.innerHeight - at.top + 4), right: Math.max(4, globalThis.innerWidth - at.right) }}>
          <span className="pa-muted">{me.user.email}</span>
          {manage ? <button type="button" role="menuitem" className="btn sm" data-testid="pa-chip-people" onClick={() => { setOpen(false); app.wsOpen('F205'); }}>{tr('ws.pa.chip_people')}</button> : null}
          <button type="button" role="menuitem" className="btn sm" data-testid="pa-chip-signout" onClick={out}>{tr('ws.pa.sign_out')}</button>
        </span>, document.body
      ) : null}
    </span>
  );
}
