import React, { useMemo, useState } from 'react';
import { tr, addStrings } from '../../i18n/index.ts';
import w3b from '../../i18n/ws/p6Wave3b.json' with { type: 'json' };
import { buildUsageProfile } from './dockPanes.ts';
import '../windows/p6Wave3b.css';

addStrings(w3b);

export interface UsageProfilePaneProps {
  app: Record<string, any>;
}

export default function UsageProfilePane({ app }: UsageProfilePaneProps) {
  const resources: any[] = (app.project && app.project.resources) || [];
  const roles: any[] = (app.project && app.project.roles) || [];
  const [resId, setResId] = useState<string>(() => (resources[0] && resources[0].id) || '__all__');
  const [roleFilter, setRoleFilter] = useState('all');
  const [showCum, setShowCum] = useState(true);
  const [pickedBucket, setPickedBucket] = useState<number | null>(null);
  const dd = app.displayData ? app.displayData() : null;
  const profile: Record<string, any> = useMemo(
    () => buildUsageProfile(app.project, dd, resId || '__all__', { roleFilter }),
    [app.project, dd, resId, roleFilter, resources],
  );
  const selBucket = pickedBucket != null && profile.buckets[pickedBucket]
    ? profile.buckets[pickedBucket]
    : (profile.buckets.find((b: any) => b.overload > 0) || null);

  const w = 640;
  const h = 130;
  const maxUnits = Math.max(profile.cap * 1.25, profile.peak * 1.15, 10);
  const maxCum = Math.max(profile.totalUnits, 1);
  const bw = (w - 40) / Math.max(1, profile.buckets.length);
  const limitY = h - (profile.cap / maxUnits) * (h - 24) - 18;
  const cumPts = profile.buckets.map((b: any, i: number) => {
    const x = 24 + i * bw + bw / 2;
    const y = h - (b.cumUnits / maxCum) * (h - 24) - 18;
    return `${Math.round(x)},${Math.round(y)}`;
  }).join(' ');
  const api = app.wsApi ? app.wsApi() : null;

  return (
    <div className="p6w3-wrap" data-testid="p6bp-profile-pane" data-feature="PXO35">
      <div className="p6w3-acts">
        <label>
          {tr('ws.w3b.res_lbl')}{' '}
          <select className="p6w3-select" value={profile.resourceId || '__all__'} onChange={(e) => { setResId(e.target.value); setPickedBucket(null); }} data-testid="p6bp-profile-res">
            <option value="__all__">{tr('ws.w3b.all_res') + ' (Stacked)'}</option>
            {resources.map((r) => <option key={r.id} value={r.id}>{r.name || r.id}</option>)}
          </select>
        </label>
        <label>
          Role/Type{' '}
          <select className="p6w3-select" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPickedBucket(null); }} data-testid="p6bp-profile-role">
            <option value="all">All</option>
            <option value="type:labour">Labor</option>
            <option value="type:nonlabour">Equipment</option>
            <option value="type:material">Material</option>
            {roles.map((r) => <option key={r.id} value={'role:' + r.id}>{r.name || r.code || r.id}</option>)}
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
        {profile.buckets.map((b: any, i: number) => {
          const x = 24 + i * bw + 3;
          const barW = Math.max(8, bw - 6);
          const totalH = (b.units / maxUnits) * (h - 24);
          const capH = (Math.min(b.units, b.cap) / maxUnits) * (h - 24);
          const overH = Math.max(0, totalH - capH);
          const active = selBucket && selBucket.index === b.index;
          return (
            <g
              key={b.index}
              data-testid={'p6bp-profile-bar-' + b.index}
              data-over={b.overload > 0 ? '1' : '0'}
              role="button"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => setPickedBucket(b.index)}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPickedBucket(b.index); } }}
            >
              <title>{`${b.label}: ${b.units}/${b.cap} units${b.overload > 0 ? ` (+${b.overload} over)` : ''}`}</title>
              <rect x={x} y={h - 18 - capH} width={barW} height={capH} fill="var(--accent)" opacity={active ? '1' : '0.82'} />
              {overH > 0 ? <rect x={x} y={h - 18 - totalH} width={barW} height={overH} fill="var(--bad, var(--accent-2))" /> : null}
              {active ? <rect x={x - 1} y={4} width={barW + 2} height={h - 22} fill="none" stroke="var(--ink)" strokeWidth="1.2" /> : null}
              <text x={x + barW / 2} y={h - 4} textAnchor="middle" fill="var(--muted)" fontSize="10">{b.label}</text>
            </g>
          );
        })}
        <line x1="20" x2={w - 10} y1={limitY} y2={limitY} stroke="var(--bad, var(--ink))" strokeWidth="1.5" strokeDasharray="5 3" data-testid="p6bp-profile-limit" />
        {showCum && cumPts ? <polyline fill="none" stroke="var(--ink)" strokeWidth="2" points={cumPts} data-testid="p6bp-profile-scurve" /> : null}
      </svg>
      {selBucket ? (
        <div style={{ fontSize: 11.5, paddingTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }} data-testid="p6bp-profile-drivers">
          <b>{`${selBucket.label} (${selBucket.units}/${selBucket.cap})`}</b>
          {selBucket.drivers && selBucket.drivers.length > 0 ? selBucket.drivers.slice(0, 8).map((d: any) => (
            <button
              key={`${d.actId}:${d.resId}`}
              type="button"
              className="btn sm"
              onClick={() => api && api.select && api.select([d.actId])}
              data-testid={'p6bp-profile-driver-' + d.actId}
            >
              {`${d.actId} (${d.unitsPerDay}/d)`}
            </button>
          )) : <span style={{ color: 'var(--muted)' }}>No driving activities</span>}
        </div>
      ) : null}
    </div>
  );
}
