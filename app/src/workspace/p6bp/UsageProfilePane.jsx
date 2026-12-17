import React, { useMemo, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.js';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };
import { buildUsageProfile } from './dockPanes.js';
import '../windows/p6Wave3b.css';

addStrings(w3b);

export default function UsageProfilePane({ app }) {
  const resources = (app.project && app.project.resources) || [];
  const [resId, setResId] = useState(() => (resources[0] && resources[0].id) || '');
  const [showCum, setShowCum] = useState(true);
  const dd = app.displayData ? app.displayData() : null;
  const profile = useMemo(() => buildUsageProfile(app.project, dd, resId || (resources[0] && resources[0].id)), [app.project, dd, resId, resources]);

  const w = 640;
  const h = 130;
  const maxUnits = Math.max(profile.cap * 1.25, profile.peak * 1.15, 10);
  const maxCum = Math.max(profile.totalUnits, 1);
  const bw = (w - 40) / Math.max(1, profile.buckets.length);
  const limitY = h - (profile.cap / maxUnits) * (h - 24) - 18;
  const cumPts = profile.buckets.map((b, i) => {
    const x = 24 + i * bw + bw / 2;
    const y = h - (b.cumUnits / maxCum) * (h - 24) - 18;
    return `${Math.round(x)},${Math.round(y)}`;
  }).join(' ');

  return (
    <div className="p6w3-wrap" data-testid="p6bp-profile-pane" data-feature="PXO35">
      <div className="p6w3-acts">
        <label>
          {tr('ws.w3b.res_lbl')}{' '}
          <select className="p6w3-select" value={profile.resourceId || ''} onChange={(e) => setResId(e.target.value)} data-testid="p6bp-profile-res">
            {resources.map((r) => <option key={r.id} value={r.id}>{r.name || r.id}</option>)}
            {!resources.length ? <option value="">{tr('ws.w3b.all_res')}</option> : null}
          </select>
        </label>
        <label>
          <input type="checkbox" checked={showCum} onChange={(e) => setShowCum(e.target.checked)} data-testid="p6bp-profile-cum-toggle" /> {tr('ws.w3b.cum_scurve')}
        </label>
        <span className="p6w3-pill">{tr('ws.w3b.limit_wk', { cap: profile.cap })}</span>
        <span className={'p6w3-pill ' + (profile.overloadCount > 0 ? 'bad' : 'ok')}>
          {tr('ws.w3b.peak_over', { peak: profile.peak, n: profile.overloadCount })}
        </span>
      </div>
      <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} data-testid="p6bp-profile-svg" role="img" aria-label={tr('ws.w3b.prof_aria')}>
        {profile.buckets.map((b, i) => {
          const x = 24 + i * bw + 3;
          const barW = Math.max(8, bw - 6);
          const totalH = (b.units / maxUnits) * (h - 24);
          const capH = (Math.min(b.units, b.cap) / maxUnits) * (h - 24);
          const overH = Math.max(0, totalH - capH);
          return (
            <g key={b.index}>
              <rect x={x} y={h - 18 - capH} width={barW} height={capH} fill="var(--accent)" opacity="0.82" />
              {overH > 0 ? <rect x={x} y={h - 18 - totalH} width={barW} height={overH} fill="var(--bad, var(--accent-2))" /> : null}
              <text x={x + barW / 2} y={h - 4} textAnchor="middle" fill="var(--muted)" fontSize="10">{b.label}</text>
            </g>
          );
        })}
        <line x1="20" x2={w - 10} y1={limitY} y2={limitY} stroke="var(--bad, var(--ink))" strokeWidth="1.5" strokeDasharray="5 3" data-testid="p6bp-profile-limit" />
        {showCum && cumPts ? <polyline fill="none" stroke="var(--ink)" strokeWidth="2" points={cumPts} data-testid="p6bp-profile-scurve" /> : null}
      </svg>
    </div>
  );
}
