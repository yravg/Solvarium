import React from 'react';
import { Th } from './bits.jsx';
import { useReport } from './useReport.js';
import { TracePanel } from './Reports.jsx';

// Reports · Trace (F38): one activity across quality, delay and risk, plus the top traced activities.
export default function Trace({ ctx }) {
  const R = useReport(ctx);
  const rows = R.real ? R.rows || [] : [
    { id: 'A1220', name: 'MEP second fix', checks: 1, slipWd: 1, share: 0.38 },
    { id: 'A1260', name: 'Commissioning', checks: 0, slipWd: 0, share: 0.24 },
    { id: 'A1200', name: 'Cladding', checks: 2, slipWd: 0, share: 0.17 },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 430px', gap: 10, padding: '10px 14px 12px', alignItems: 'start' }} data-testid="trace">
      <div className="panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px 8px', borderBottom: '1px solid var(--track)' }}><span className="lbl">Top traced activities</span><span className="cap">checks failed · slip since the previous revision · criticality share · click to trace</span></div>
        <div style={{ padding: '2px 14px 10px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr) 100px 90px 110px', gap: 8, height: 24, alignItems: 'center', borderBottom: '1px solid #EAE0CC' }}><Th>ID</Th><Th>Activity</Th><Th>Checks failed</Th><Th>Slip</Th><Th>Exposure share</Th></div>
          {rows.map(r => (
            <div key={r.id} className="mono" onClick={() => ctx.setAn('reports', { traceId: r.id })} style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr) 100px 90px 110px', gap: 8, height: 26, alignItems: 'center', borderBottom: '1px solid #F0E8D8', fontSize: 11, cursor: 'pointer' }}>
              <b>{r.id}</b><span style={{ fontFamily: 'inherit', fontSize: 12 }}>{r.name}</span><span>{r.checks}</span><span>{r.slipWd == null ? '—' : r.slipWd + ' wd'}</span><span>{r.share == null ? 'not run' : Math.round(r.share * 100) + '%'}</span>
            </div>
          ))}
        </div>
      </div>
      <TracePanel ctx={ctx} R={R} grow />
    </div>
  );
}
