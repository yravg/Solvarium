// A lazy panel body behind Suspense and an error boundary.
import React, { Suspense, useState } from 'react';
import { tr } from '../../i18n/index.ts';
import { Skeleton } from '../../design/ui/index.jsx';

export interface LazyBodyProps {
  name: string;
  children: React.ReactNode;
}

const ReactComponent = (React as any).Component as {
  new <P, S>(props: P): { props: P; state: S; render(): React.ReactNode };
};

class Boundary extends ReactComponent<{ name: string; onRetry: () => void; children: React.ReactNode }, { err: unknown }> {
  state = { err: null as unknown };
  static getDerivedStateFromError(err: unknown) { return { err }; }
  componentDidCatch(): void { /* shown in the panel; the rest of the app keeps running */ }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="ws-failed" role="alert"><b>{tr('shell.area_load_failed', { name: this.props.name })}</b><button type="button" className="btn sm" onClick={this.props.onRetry}>{tr('shell.area_retry')}</button></div>;
  }
}

const BoundaryEl = Boundary as unknown as (props: { key?: number; name: string; onRetry: () => void; children: React.ReactNode }) => React.ReactElement | null;

export function LazyBody({ name, children }: LazyBodyProps) {
  const [n, setN] = useState(0);
  return <BoundaryEl key={n} name={name} onRetry={() => setN((x) => x + 1)}><Suspense fallback={<div className="ws-loading"><Skeleton label={tr('ws.win.loading')} /></div>}>{children}</Suspense></BoundaryEl>;
}
