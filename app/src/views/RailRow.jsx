import React from 'react';

// One accordion row of the Validation rail: native details keeps a closed body mounted and the row keyboard reachable.
export default function RailRow({ title, status, open, testid, children }) {
  return (
    <details className="vld-row" open={open} data-testid={testid}>
      <summary><span className="vld-row-t">{title}</span>{status != null ? <span className="vld-row-s">{status}</span> : null}</summary>
      <div className="vld-row-b">{children}</div>
    </details>
  );
}
