import type { ReactElement } from 'react';
import SetupUnits from '../parity/SetupUnits.tsx';
import SetupMoney from '../timecost/SetupMoney.tsx';

// Projects · Setup (Setup.dc.html). Two sections owned by two builders:
// time units → parity/SetupUnits.jsx, contract + money → timecost/SetupMoney.tsx.
// SetupMoney's root is display:contents, so its banner and two columns land in this grid:
// banner across the top, A over D on the left (450px), B over C on the right, 10px apart like the artboard.
export default function Setup({ ctx }: { ctx: Record<string, any> }): ReactElement {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '450px minmax(0, 1fr)', gridTemplateRows: 'auto minmax(0, 1fr)', gridTemplateAreas: '"banner banner" "l r"', alignItems: 'start', gap: 10, padding: '10px 14px 12px', height: '100%', boxSizing: 'border-box', minHeight: 0, overflow: 'auto' }}>
      <SetupMoney ctx={ctx} left={<SetupUnits ctx={ctx} />} />
    </div>
  );
}
