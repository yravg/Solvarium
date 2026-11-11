// A lazy panel body behind Suspense and an error boundary: while the chunk loads a quiet placeholder, if it cannot load (the single-file
// build has no lazy chunks yet) the same failure line and Retry the window frame shows.
import React, { Suspense, useState } from 'react';
import { tr } from '../../i18n/index.js';
import { Skeleton } from '../../design/ui/index.jsx';

class Boundary extends React.Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch() { /* shown in the panel; the rest of the app keeps running */ }
  render() {
    if (!this.state.err) return this.props.children;
    return <div className="ws-failed" role="alert"><b>{tr('shell.area_load_failed', { name: this.props.name })}</b><button type="button" className="btn sm" onClick={this.props.onRetry}>{tr('shell.area_retry')}</button></div>;
  }
}

export function LazyBody({ name, children }) {
  const [n, setN] = useState(0);
  return <Boundary key={n} name={name} onRetry={() => setN(x => x + 1)}><Suspense fallback={<div className="ws-loading"><Skeleton label={tr('ws.win.loading')} /></div>}>{children}</Suspense></Boundary>;
}
