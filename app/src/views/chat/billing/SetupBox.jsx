// The "!" setup box of the Home side menu (CH01, CHS-012): n of 5, the five Solvarium items, Continue and Hide.
// Items fill from the app's own events (onboarding/checklist.js tickChecklist); Continue goes to the next open item (onContinue),
// or, when the host gives no onContinue, reopens the onboarding flow (CH06).
import React from 'react';
import { readOnboarding, setupProgress, ackAllSet, SETUP, ONBOARDING_EVENT } from '../../../onboarding/checklist.js';
import { tr, useLocale, Ic } from './base.jsx';
import { Onboarding } from './Onboarding.jsx';

export function SetupBox({ api, user, me, store, onContinue, onHide }) {
  useLocale();
  const [s, setS] = React.useState(() => readOnboarding(user));
  const [open, setOpen] = React.useState(true);
  const [gone, setGone] = React.useState(false);
  const [flow, setFlow] = React.useState(false);
  const allSetLatch = React.useRef(false);
  React.useEffect(() => {
    const f = () => setS(readOnboarding(user));
    f();
    if (typeof window === 'undefined') return undefined;
    window.addEventListener(ONBOARDING_EVENT, f);
    return () => window.removeEventListener(ONBOARDING_EVENT, f);
  }, [user]);
  const p = setupProgress(s);
  if (p.showAllSet) allSetLatch.current = true;
  React.useEffect(() => { if (p.showAllSet) ackAllSet({ user }); }, [p.showAllSet, user]);

  const sheet = flow ? <Onboarding api={api} user={user} me={me} store={store} open onDone={() => setFlow(false)} /> : null;
  if (s.hidden || gone || (p.allSet && !allSetLatch.current)) return sheet;
  const hide = () => { setGone(true); if (onHide) onHide(); };
  const go = () => { if (onContinue) onContinue(p.next); else setFlow(true); };
  const pct = Math.round(p.setupDone / p.setupTotal * 100);
  return (
    <div className="cbill" data-testid="cbill-setup">
      <div className="c-setup" role="region" aria-label={tr('ws.cbill.setup_title')}>
        <div className="t"><span className="c-bang" aria-hidden="true">!</span>{tr('ws.cbill.setup_title')}<span className="n" data-testid="cbill-setup-n">{tr('ws.cbill.setup_n', { n: p.setupDone, total: p.setupTotal })}</span></div>
        <div className="pz" role="progressbar" aria-label={tr('ws.cbill.setup_progress')} aria-valuemin={0} aria-valuemax={p.setupTotal} aria-valuenow={p.setupDone}><i style={{ width: pct + '%' }} /></div>
        {p.allSet ? <ul><li className="d"><span className="c-ck"><Ic n="check" s={9} w={2.4} /></span><span style={{ textDecoration: 'none' }}>{tr('ws.cbill.all_set')}</span></li></ul>
          : open ? <ul>{SETUP.map(k => { const d = !!s.done[k]; return <li key={k} className={d ? 'd' : undefined} data-done={d ? '1' : '0'}><span className="c-ck">{d ? <Ic n="check" s={9} w={2.4} /> : null}</span><span>{tr('ws.cbill.i_' + k)}</span></li>; })}</ul>
            : <ul><li><span className="c-ck" /><span>{tr('ws.cbill.next_item', { item: tr('ws.cbill.i_' + p.next) })}</span></li></ul>}
        <div className="a">
          {p.allSet ? null : <button type="button" className="bt" onClick={go} data-testid="cbill-setup-continue">{tr('ws.cbill.continue')}</button>}
          {open && !p.allSet ? <button type="button" className="bg" onClick={() => setOpen(false)} data-testid="cbill-setup-hide">{tr('ws.cbill.hide')}</button>
            : <button type="button" className="bg" onClick={hide} data-testid="cbill-setup-later">{tr(p.allSet ? 'ws.cbill.hide' : 'ws.cbill.later')}</button>}
        </div>
      </div>
      {sheet}
    </div>
  );
}
