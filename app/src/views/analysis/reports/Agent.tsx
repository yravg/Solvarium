import React from 'react';
import type { ReactElement } from 'react';
import { useReport } from './useReport.ts';
import { AgentPanel } from './Reports.tsx';

// Reports · Agent (F39): analysis questions with cited answers; edits come back as proposals.
export default function Agent({ ctx }: { ctx: Record<string, any> }): ReactElement {
  const R = useReport(ctx);
  return (
    <div className="rp">
      <div className="rp-g one rp-col rp-side" data-testid="reports-agent">
        <AgentPanel ctx={ctx} R={R} />
      </div>
    </div>
  );
}
