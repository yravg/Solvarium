import React from 'react';
import { Th } from './bits.jsx';
import { useReport } from './useReport.js';
import { TracePanel } from './Reports.jsx';
import { fmtLd } from '../../../analysis/reports/ldShare.js';
import { tr } from '../../../i18n/index.js';

// Reports · Trace (F38): one activity across quality, delay and risk, plus the top traced activities.
export default function Trace({ ctx }) {
  const R = useReport(ctx);
  const rows = R.real ? R.rows || [] : [
    { id: 'A1220', name: 'MEP second fix', checks: 1, slipWd: 1, share: 0.38, ld: 12000 },
    { id: 'A1260', name: 'Commissioning', checks: 0, slipWd: 0, share: 0.24, ld: 0 },
    { id: 'A1200', name: 'Cladding', checks: 2, slipWd: 0, share: 0.17, ld: 0 },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 430px', gap: 10, padding: '10px 14px 12px', alignItems: 'start' }} data-testid="trace">
      <div className="panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 14px 8px', borderBottom: '1px solid var(--track)' }}><span className="lbl">{tr('reports.top_traced_activities')}</span><span className="cap">{tr('reports.checks_failed_slip_since_the_previous')}</span>{R.real && R.ld ? <span className="mono" data-testid="trace-ld-basis" style={{ fontSize: 10, color: 'var(--muted)', marginLeft: 'auto' }}>{R.ld.text}</span> : null}</div>
        <div style={{ padding: '2px 14px 10px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr) 90px 80px 90px 100px', gap: 8, height: 24, alignItems: 'center', borderBottom: '1px solid var(--line)' }}><Th>ID</Th><Th>{tr('reports.activity')}</Th><Th>{tr('reports.checks_failed')}</Th><Th>{tr('reports.slip')}</Th><Th>{tr('reports.ld_share')}</Th><Th>{tr('reports.exposure_share')}</Th></div>
          {rows.map(r => (
            <div key={r.id} className="mono" onClick={() => ctx.setAn('reports', { traceId: r.id })} style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr) 90px 80px 90px 100px', gap: 8, height: 26, alignItems: 'center', borderBottom: '1px solid var(--line)', fontSize: 11, cursor: 'pointer' }}>
              <b>{r.id}</b><span style={{ fontFamily: 'inherit', fontSize: 12 }}>{r.name}</span><span>{r.checks}</span><span>{r.slipWd == null ? '—' : r.slipWd + ' wd'}</span><span data-testid="trace-row-ld">{r.ld == null ? '—' : fmtLd(r.ld)}</span><span>{r.share == null ? tr('reports.not_run') : Math.round(r.share * 100) + '%'}</span>
            </div>
          ))}
        </div>
      </div>
      <TracePanel ctx={ctx} R={R} grow />
    </div>
  );
}
