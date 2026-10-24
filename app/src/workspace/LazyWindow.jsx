// A feature window's content: the descriptor's lazy chunk behind Suspense and an error boundary that shows the failure and a Retry.
import { loadWsStrings } from './strings.js';
import React, { Suspense, useState } from 'react';
import { tr } from '../i18n/index.js';
import { lockOf } from './logic/editions.js';
import EditionLocked from './shell/EditionLocked.jsx';
import AskButton from '../community/AskButton.jsx';

const cache = new Map();
function lazyOf(feature, attempt) {
  const k = feature.id + '#' + attempt;
  if (!cache.has(k)) cache.set(k, React.lazy(() => Promise.all([Promise.resolve().then(() => feature.load()), loadWsStrings()]).then(([m]) => (m && m.default ? m : { default: m }))));
  return cache.get(k);
}

class Boundary extends React.Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch() { /* shown in the window; the rest of the app keeps running */ }
  render() {
    if (!this.state.err) return this.props.children;
    const msg = (this.state.err && (this.state.err.message || String(this.state.err))) || '';
    return (
      <div className="ws-failed" role="alert" data-testid={'ws-failed-' + this.props.id}>
        <b>{tr('ws.win.load_failed', { name: this.props.name })}</b>
        <pre>{msg.slice(0, 600)}</pre>
        <button type="button" className="btn sm" onClick={this.props.onRetry} data-testid={'ws-retry-' + this.props.id}>{tr('ws.win.retry')}</button>
        <AskButton from="error" className="btn sm ghost" info={{ name: this.props.name, message: msg }} />
      </div>
    );
  }
}

export default function LazyWindow({ feature, api, win, props, close }) {
  const [attempt, setAttempt] = useState(0);
  if (!feature || typeof feature.load !== 'function') return <div className="ws-failed"><b>{tr('ws.win.missing', { id: (win && win.id) || '' })}</b></div>;
  const lock = lockOf(feature.id, feature.name); // E-01: re-read each render, so a licence activated meanwhile lifts the lock
  if (lock) return <EditionLocked feature={feature} lock={lock} api={api} close={close} />;
  const C = lazyOf(feature, attempt);
  return (
    <Boundary key={attempt} id={feature.id} name={feature.name} onRetry={() => setAttempt(a => a + 1)}>
      <Suspense fallback={<div className="ws-loading">{tr('ws.win.loading')}</div>}>
        <C api={api} win={win} props={props || {}} close={close} />
      </Suspense>
    </Boundary>
  );
}
