import React from 'react';
import { useReport } from './useReport.js';
import { AgentPanel } from './Reports.jsx';

// Reports · Agent (F39): analysis questions with cited answers; edits come back as proposals.
export default function Agent({ ctx }) {
  const R = useReport(ctx);
  return (
    <div className="rp">
      <div className="rp-g one rp-col rp-side" data-testid="reports-agent">
        <AgentPanel ctx={ctx} R={R} />
      </div>
    </div>
  );
}
