import type { ReactNode } from 'react';

export interface RailRowProps {
  title: ReactNode;
  status?: ReactNode;
  open?: boolean;
  testid?: string;
  children?: ReactNode;
}

export default function RailRow({ title, status, open, testid, children }: RailRowProps) {
  return (
    <details className="vld-row" open={open} data-testid={testid}>
      <summary><span className="vld-row-t">{title}</span>{status != null ? <span className="vld-row-s">{status}</span> : null}</summary>
      <div className="vld-row-b">{children}</div>
    </details>
  );
}
