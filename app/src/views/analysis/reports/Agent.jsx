import React from 'react';
import { useReport } from './useReport.js';
import { AgentPanel } from './Reports.jsx';

// Reports · Agent (F39): analysis questions with cited answers; edits come back as proposals.
export default function Agent({ ctx }) {
  const R = useReport(ctx);
  return (
    <div style={{ display: 'flex', padding: '10px 14px 12px', maxWidth: 760, height: '100%', minHeight: 560, boxSizing: 'border-box' }} data-testid="reports-agent">
      <AgentPanel ctx={ctx} R={R} />
    </div>
  );
}
