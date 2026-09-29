import React from 'react';
import SetupUnits from '../parity/SetupUnits.jsx';
import SetupMoney from '../timecost/SetupMoney.jsx';

// Projects · Setup (Setup.dc.html). Two sections owned by two builders:
// time units → parity/SetupUnits.jsx, contract + money → timecost/SetupMoney.jsx.
// SetupMoney's root is display:contents, so its banner and B/C/D panels land in this grid:
// banner across the top, A over D on the left (450px), B over C on the right.
export default function Setup({ ctx }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '450px minmax(0, 1fr)', gridTemplateRows: 'auto auto auto minmax(0, 1fr)', gridTemplateAreas: '"banner banner" "a b" "a c" "d c"', alignItems: 'start', gap: 10, padding: '10px 14px 12px', height: '100%', boxSizing: 'border-box', minHeight: 0, overflow: 'auto' }}>
      <div style={{ gridArea: 'a', minWidth: 0, display: 'flex', flexDirection: 'column' }}><SetupUnits ctx={ctx} /></div>
      <SetupMoney ctx={ctx} />
    </div>
  );
}
