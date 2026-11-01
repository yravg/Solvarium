import React from 'react';
import { useReport } from './useReport.js';
import { TracePanel, Drivers } from './Reports.jsx';
import { Section } from '../../../design/ui/index.jsx';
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
    <div className="rp">
      <div className="rp-g two" data-testid="trace">
        <div className="rp-col">
          <Section title={tr('reports.top_traced_activities')} meta={tr('reports.checks_failed_slip_since_the_previous')} actions={R.real && R.ld ? <span className="rp-small" data-testid="trace-ld-basis">{R.ld.text}</span> : null}>
            <Drivers ctx={ctx} rows={rows} slip={tr('reports.slip')} ldTestid="trace-row-ld" />
          </Section>
        </div>
        <div className="rp-col rp-side"><TracePanel ctx={ctx} R={R} /></div>
      </div>
    </div>
  );
}
