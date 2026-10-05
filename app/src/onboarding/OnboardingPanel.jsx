import React, { useEffect, useState } from 'react';
import { tr } from '../i18n/index.js';
import { STEPS, ONBOARDING_EVENT, readOnboarding, skipOnboarding, onboardingVisible, onboardingProgress } from './checklist.js';

// Onboarding checklist card (T-15-04): bottom-left, under menus, popovers and toasts (z 45 < .export-menu 50) so it never hides a menu item.
// onUseDemo loads the Riverside Depot demo in place of an import (App ticks 'import' with demo: true).
export default function OnboardingPanel({ user, onUseDemo }) {
  const [s, setS] = useState(() => readOnboarding(user));
  const [min, setMin] = useState(false);
  useEffect(() => {
    const on = () => setS(readOnboarding(user));
    window.addEventListener(ONBOARDING_EVENT, on);
    return () => window.removeEventListener(ONBOARDING_EVENT, on);
  }, [user]);
  if (!onboardingVisible(s)) return null;
  const n = onboardingProgress(s);
  return (
    <div className="an" data-testid="onboarding" role="region" aria-label={tr('onb.title')} style={{ position: 'fixed', left: 18, bottom: 18, zIndex: 45, height: 'auto', width: 300, background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: 'var(--shadow-pop)', padding: '10px 14px', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b>{tr('onb.title')}</b><span className="mono cap">{n}/{STEPS.length}</span><div style={{ flexGrow: 1 }} />
        <button className="btn ghost sm" type="button" aria-expanded={!min} aria-label={tr(min ? 'ws.a11y.restore' : 'ws.a11y.minimise')} title={tr(min ? 'ws.a11y.restore' : 'ws.a11y.minimise')} onClick={() => setMin(!min)}>{min ? '▴' : '▾'}</button>
      </div>
      {min ? null : <>
        {STEPS.map(k => (
          <div key={k} data-testid={'onb-step-' + k} data-done={s.done[k] ? 'y' : 'n'} style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
            <span aria-hidden="true" style={{ width: 16, color: s.done[k] ? 'var(--accent-ink)' : 'var(--mute)' }}>{s.done[k] ? '✓' : '○'}</span>
            <span style={{ flex: 1 }}>
              <span style={{ textDecoration: s.done[k] ? 'line-through' : 'none' }}>{tr('onb.step_' + k)}</span>
              {k === 'import' && s.done.import && s.demo ? <span className="cap">{' · '}{tr('onb.used_demo')}</span> : null}
              {k === 'import' && !s.done.import ? <><br /><button className="btn ghost sm" type="button" data-testid="onb-use-demo" onClick={onUseDemo}>{tr('onb.use_demo')}</button></> : null}
            </span>
          </div>
        ))}
        <button className="btn ghost sm" type="button" style={{ alignSelf: 'flex-start' }} onClick={() => skipOnboarding({ user })}>{tr('onb.skip')}</button>
      </>}
    </div>
  );
}
