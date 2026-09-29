import React from 'react';
import SetupUnits from '../parity/SetupUnits.jsx';
import SetupMoney from '../timecost/SetupMoney.jsx';

// Projects · Setup (Setup.dc.html). Two sections owned by two builders:
// time units → parity/SetupUnits.jsx, contract + money → timecost/SetupMoney.jsx.
export default function Setup({ ctx }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10, padding: '10px 14px 12px', height: '100%', boxSizing: 'border-box', minHeight: 0 }}>
      <SetupUnits ctx={ctx} />
      <SetupMoney ctx={ctx} />
    </div>
  );
}
