import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.js';
import { STEPS, ONBOARDING_EVENT, readOnboarding, skipOnboarding, onboardingVisible, onboardingProgress } from './checklist.js';

// Onboarding checklist card (T-15-04): under menus, popovers and toasts (z 45 < .export-menu 50) so it never hides a menu item.
// onUseDemo loads the Riverside Depot demo in place of an import (App ticks 'import' with demo: true).
// UX-10 (strict review 2026-10-05): outside the Projects screen it is a small "Get started n/4" pill on the status bar, never over the Gantt
// grid; it opens on click. With a schedule already open (demoOpen) the import step reads as done instead of telling you to import.
export default function OnboardingPanel({ user, onUseDemo, tab = 'projects', demoOpen = false }) {
  const [s, setS] = useState(() => readOnboarding(user));
  const [open, setOpen] = useState(null); // null = follow the screen (open on Projects only), true / false = the user's choice
  useEffect(() => {
    const on = () => setS(readOnboarding(user));
    window.addEventListener(ONBOARDING_EVENT, on);
    return () => window.removeEventListener(ONBOARDING_EVENT, on);
  }, [user]);
  if (!onboardingVisible(s)) return null;
  const done = (k) => !!s.done[k] || (k === 'import' && demoOpen);
  const n = STEPS.filter(done).length;
  const expanded = open == null ? tab === 'projects' : open;
  if (!expanded) {
    return (
      <button type="button" className="btn ghost sm" data-testid="onboarding-pill" aria-expanded="false" onClick={() => setOpen(true)} title={tr('onb.title')}
        style={{ position: 'fixed', right: 190, bottom: 2, zIndex: 45, height: 20, padding: '0 10px', fontSize: 11, borderRadius: 10, background: 'var(--panel)', border: '1px solid var(--line)' }}>
        {tr('ws.rvux.onb_pill', { n, of: STEPS.length })} ▴
      </button>
    );
  }
  const card = tab === 'projects' ? { left: 18, bottom: 30 } : { right: 18, bottom: 28 };
  return (
    <div className="an" data-testid="onboarding" role="region" aria-label={tr('onb.title')} style={{ position: 'fixed', ...card, zIndex: 45, height: 'auto', width: 300, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: 'var(--shadow-pop)', padding: '10px 14px', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b>{tr('onb.title')}</b><span className="mono cap">{n}/{STEPS.length}</span><div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" data-testid="onboarding-min" aria-expanded="true" aria-label={tr('ws.a11y.minimise')} title={tr('ws.a11y.minimise')} onClick={() => setOpen(false)}>▾</button>
      </div>
      {STEPS.map(k => (
        <div key={k} data-testid={'onb-step-' + k} data-done={done(k) ? 'y' : 'n'} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
          <span aria-hidden="true" style={{ width: 16, color: done(k) ? 'var(--accent-ink)' : 'var(--mute)' }}>{done(k) ? '✓' : '○'}</span>
          <span style={{ flex: 1 }}>
            <span style={{ textDecoration: done(k) ? 'line-through' : 'none' }}>{tr('onb.step_' + k)}</span>
            {k === 'import' && s.done.import && s.demo ? <span className="cap">{' · '}{tr('onb.used_demo')}</span> : null}
            {k === 'import' && !s.done.import && demoOpen ? <span className="cap">{' · '}{tr('ws.rvux.onb_demo_open')}</span> : null}
            {k === 'import' && !done('import') ? <><br /><button className="btn ghost sm" type="button" data-testid="onb-use-demo" onClick={onUseDemo}>{tr('onb.use_demo')}</button></> : null}
          </span>
        </div>
      ))}
      <button className="btn ghost sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => skipOnboarding({ user })}>{tr('onb.skip')}</button>
    </div>
  );
}
