// @ts-nocheck
import React from 'react';
import { tr, useLocale } from '../i18n/index.js';
import { useUiMode } from '../workspace/shell/useUiMode.js';
import { computeStatusMetrics } from '../workspace/logic/workflowBar.js';
import './core-screens.css';

export { computeStatusMetrics };

export default function CoreStatusStrip({ app, v, criticalActive = false, onCriticalClick, testidPrefix = 'cs-status' }: Record<string, any>) {
  useLocale();
  const mode = useUiMode();
  if (mode !== 'new') return null;
  const m = computeStatusMetrics(app, v, tr);
  return (
    <div className="cs-status-strip" data-testid={testidPrefix + '-strip'} data-screen="S04" data-feature="CSP13">
      <button
        type="button"
        className="cs-stat dd"
        data-testid={testidPrefix + '-dd'}
        data-feature="CSP13"
        title={tr('ws.cs.dd_tip')}
        onClick={() => app && app.wsOpen && app.wsOpen('F218')}
      >
        {tr('ws.cs.dd_label', { date: m.dataDate })}
      </button>
      <span className="cs-stat" data-testid={testidPrefix + '-finish'} data-feature="CSP13">
        {tr('ws.cs.finish_label', { date: m.finish, count: m.total })}
      </span>
      <button
        type="button"
        className={'cs-stat crit' + (criticalActive ? ' on' : '')}
        data-testid={testidPrefix + '-crit'}
        data-feature="CSP13"
        aria-pressed={criticalActive ? 'true' : 'false'}
        title={tr('ws.cs.crit_tip')}
        onClick={onCriticalClick}
      >
        {tr('ws.cs.crit_label', { crit: m.critical, total: m.total })}
      </button>
    </div>
  );
}
