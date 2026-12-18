// S04 Option A: Shared 3-metric persistent status strip (CSP13 / CSP14) for Gantt and Data tabs.
// Shows Data Date (-> F218), Project Finish, and Critical Count (-> critical filter).
import React from 'react';
import { tr, useLocale } from '../i18n/index.js';
import { useUiMode } from '../workspace/shell/useUiMode.js';
import './core-screens.css';

function shortDate(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return s.slice(0, 12);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${m[3]}-${months[Math.max(0, Math.min(11, Number(m[2]) - 1))]}-${m[1].slice(2)}`;
}

export function computeStatusMetrics(app, v) {
  const proj = app && app.project ? app.project : null;
  const acts = (v && v.schedule && Array.isArray(v.schedule.activities))
    ? v.schedule.activities
    : (proj && Array.isArray(proj.activities) ? proj.activities : []);
  const total = acts.length;
  let critical = 0;
  if (v && v.schedule && Array.isArray(v.schedule.critical)) {
    critical = v.schedule.critical.length;
  } else {
    for (const a of acts) {
      const tf = a && (a.totalFloat ?? a.tf ?? a.float);
      if (a && (a.critical === true || (typeof tf === 'number' && tf <= 0))) critical++;
    }
  }
  const rawDD = (proj && (proj.dataDate || proj.statusDate || proj.startDate)) || (v && v.startDate) || '';
  const dataDate = shortDate(rawDD) || tr('ws.wf.not_set');
  let finish = '';
  if (v && v.gtFootRight) {
    finish = String(v.gtFootRight).split(' · ')[0].trim();
  }
  if (!finish && v && v.schedule && v.schedule.finishDate) {
    finish = shortDate(v.schedule.finishDate);
  }
  if (!finish && proj && proj.finishDate) {
    finish = shortDate(proj.finishDate);
  }
  if (!finish) finish = tr('ws.wf.not_set');
  return { dataDate, finish, critical, total };
}

export default function CoreStatusStrip({ app, v, criticalActive = false, onCriticalClick, testidPrefix = 'cs-status' }) {
  useLocale();
  const mode = useUiMode();
  if (mode !== 'new') return null;
  const m = computeStatusMetrics(app, v);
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
