import React, { useMemo, useState } from 'react';
import { L } from './simpleLabels.js';

export default function SimpleResourcesTab({
  project, cpm, onUpdateCap, onAssignResource, onLevelWasm,
}) {
  const resources = (project && project.resources) || [];
  const acts = (project && project.activities) || [];
  const [selRes, setSelRes] = useState(resources[0] ? resources[0].id : '');
  const [selBucket, setSelBucket] = useState(null);
  const [assignAct, setAssignAct] = useState(acts[0] ? acts[0].id : '');
  const [assignUnits, setAssignUnits] = useState('4');

  const activeId = resources.some(r => r.id === selRes) ? selRes : (resources[0] ? resources[0].id : '');
  const activeRes = resources.find(r => r.id === activeId) || null;
  const span = Math.max(14, (cpm && cpm.makespan) || 60);
  const bucketDays = Math.max(7, Math.ceil(span / 8));

  const resStats = useMemo(() => {
    return resources.map((r) => {
      const cap = Number(r.cap ?? r.limit ?? 1);
      const assigned = acts.filter(a => Number((a.req || {})[r.id] || 0) > 0);
      const buckets = [];
      let peak = 0;
      let overBuckets = 0;
      for (let b = 0; b < 8; b++) {
        const d0 = b * bucketDays;
        const d1 = d0 + bucketDays - 1;
        let maxDayDemand = 0;
        const drivers = new Set();
        for (let d = d0; d <= d1; d++) {
          let sum = 0;
          for (const a of assigned) {
            const s = cpm && cpm.S ? cpm.S[a.id] : 0;
            const f = cpm && cpm.F ? cpm.F[a.id] : 0;
            if (d >= s && d <= f) {
              sum += Number((a.req || {})[r.id] || 0);
              drivers.add(a.id);
            }
          }
          if (sum > maxDayDemand) maxDayDemand = sum;
        }
        if (maxDayDemand > peak) peak = maxDayDemand;
        if (maxDayDemand > cap) overBuckets++;
        buckets.push({ idx: b, label: 'P' + (b + 1), demand: maxDayDemand, over: maxDayDemand > cap, drivers: [...drivers] });
      }
      return { ...r, cap, peak, overBuckets, assignedCount: assigned.length, buckets };
    });
  }, [resources, acts, cpm, bucketDays]);

  const activeStat = resStats.find(r => r.id === activeId) || resStats[0] || null;
  const overloadedResCount = resStats.filter(r => r.overBuckets > 0).length;
  const totalAffected = new Set(acts.filter(a => Object.values(a.req || {}).some(u => u > 0)).map(a => a.id)).size;

  return (
    <div className="smw-scroll" data-screen="S03" data-testid="smw-resources-tab">
      <div className="smw-bar" style={{ border: '1px solid var(--line-2)', borderRadius: 'var(--radius-m)' }}>
        <span style={{ fontWeight: 600 }}>{L.resHead}</span>
        <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 6 }}>
          <button type="button" className="smw-btn pri" data-testid="smw-level-wasm-btn" data-feature="SMW16" onClick={onLevelWasm}>
            {L.levelWasm}
          </button>
        </span>
      </div>

      <div className="smw-grid4" data-feature="SMW13">
        <div className="smw-card"><span className="smw-kpi-l">{L.totRes}</span><span className="smw-kpi-v">{resources.length}</span><span>{L.activePools}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.overPools}</span><span className="smw-kpi-v">{overloadedResCount}</span><span>{L.exceedLim}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.peakLim}</span><span className="smw-kpi-v">{activeStat ? `${activeStat.peak} / ${activeStat.cap}` : '—'}</span><span>{activeStat ? activeStat.id : L.none}</span></div>
        <div className="smw-card"><span className="smw-kpi-l">{L.resLoaded}</span><span className="smw-kpi-v">{totalAffected}</span><span>{`${L.across} ${acts.length}`}</span></div>
      </div>

      <div className="smw-grid2">
        <div className="smw-card" data-feature="SMW14">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <b>{activeStat ? `${activeStat.id} · ${activeStat.name}` : L.noRes}</b>
            {activeStat ? <span className={'smw-pill ' + (activeStat.overBuckets > 0 ? 'bad' : 'ok')}>{activeStat.overBuckets > 0 ? `${activeStat.overBuckets} over` : L.withinLim}</span> : null}
          </div>
          {activeStat ? (
            <>
              <div className="smw-hist" data-testid="smw-res-histogram">
                <div className="smw-hist-line" style={{ bottom: Math.min(92, Math.round((activeStat.cap / Math.max(activeStat.peak, activeStat.cap, 1)) * 85)) + '%' }}>
                  {`${activeStat.cap}/d`}
                </div>
                {activeStat.buckets.map((b) => {
                  const pct = Math.min(100, Math.round((b.demand / Math.max(activeStat.peak, activeStat.cap, 1)) * 85));
                  return (
                    <button key={b.idx} type="button" className="smw-hist-col" onClick={() => setSelBucket(b)} title={`${b.label}: ${b.demand}/d`}>
                      <div className={'smw-hist-bar' + (b.over ? ' over' : '')} style={{ height: Math.max(4, pct) + '%' }} />
                      <span className="smw-hist-lbl">{b.label}</span>
                    </button>
                  );
                })}
              </div>
              <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-2)' }}>
                {selBucket ? <><b>{`${selBucket.label} (${selBucket.demand}/d): `}</b>{selBucket.drivers.join(', ') || L.none}</> : L.clickHist}
              </div>
            </>
          ) : null}
        </div>

        <div className="smw-card" data-feature="SMW15">
          <b>{L.resLimits}</b>
          {resStats.map((r) => (
            <div
              key={r.id}
              onClick={() => { setSelRes(r.id); setSelBucket(null); }}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 8px',
                border: '1px solid ' + (r.id === activeId ? 'var(--accent)' : 'var(--line)'),
                borderRadius: 'var(--radius-s)', cursor: 'pointer', background: r.id === activeId ? 'var(--accent-soft)' : 'var(--surface)',
              }}
            >
              <div>
                <b>{r.id}</b> · {r.name}
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--muted)' }}>{`${r.peak}/d · ${r.assignedCount}`}</div>
              </div>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                <input
                  type="number"
                  min="1"
                  className="smw-input"
                  style={{ width: 58, textAlign: 'right' }}
                  aria-label={r.id}
                  data-testid={'smw-cap-' + r.id}
                  defaultValue={r.cap}
                  onBlur={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v > 0 && v !== r.cap) onUpdateCap(r.id, v);
                  }}
                />
                <span className={'smw-pill ' + (r.overBuckets > 0 ? 'bad' : 'ok')}>{r.overBuckets > 0 ? `${r.overBuckets} over` : 'OK'}</span>
              </div>
            </div>
          ))}

          {activeRes && acts.length > 0 ? (
            <div style={{ display: 'flex', gap: 6, paddingTop: 6, borderTop: '1px solid var(--line)', alignItems: 'center' }}>
              <select className="smw-input" style={{ flex: 1 }} aria-label={L.assignAria} value={assignAct} onChange={(e) => setAssignAct(e.target.value)}>
                {acts.slice(0, 60).map(a => <option key={a.id} value={a.id}>{`${a.id} — ${a.name}`}</option>)}
              </select>
              <input className="smw-input" type="number" min="0" style={{ width: 52 }} aria-label={L.unitsAria} value={assignUnits} onChange={(e) => setAssignUnits(e.target.value)} />
              <button type="button" className="smw-btn sm" data-testid="smw-assign-btn" onClick={() => onAssignResource(assignAct, activeRes.id, Number(assignUnits))}>{L.assign}</button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
