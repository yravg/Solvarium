// T-15-03: the trial-expired screen. Shown once per page load when the organisation's free trial is over and no plan is
// paid; the app continues read-only behind it (projects/role.ts makes the effective role 'viewer'). "See plans" opens
// the existing pricing screen (help/HelpHost.jsx); "Continue read-only" closes the overlay.
import React, { useState } from 'react';
import { tr } from '../i18n/index.js';
import { useTrial } from '../projects/role.ts';
import { openHelp } from '../help/open.js';
import { fmtTrialDate } from '../workspace/logic/trial.js';

export default function TrialExpired() {
  const t = useTrial() as { state?: string; endsAt?: string | number | null };
  const [closed, setClosed] = useState(false);
  if (t.state !== 'expired' || closed) return null;
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setClosed(true)}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="trial-expired-title" data-testid="trial-expired" style={{ maxWidth: 440 }}>
        <h3 id="trial-expired-title">{tr('trial.expired_title')}</h3>
        <p>{tr('trial.expired_body')}</p>
        {t.endsAt ? <p className="cap" data-testid="trial-expired-date">{tr('trial.expired_ended_on', { date: fmtTrialDate(t.endsAt) })}</p> : null}
        <div className="actions">
          <button type="button" className="dc-btn ghost" onClick={() => setClosed(true)} data-testid="trial-expired-continue">{tr('trial.continue_readonly')}</button>
          <button type="button" className="dc-btn primary" onClick={() => { setClosed(true); openHelp('pricing'); }} data-testid="trial-expired-plans">{tr('trial.see_plans')}</button>
        </div>
      </div>
    </div>
  );
}
