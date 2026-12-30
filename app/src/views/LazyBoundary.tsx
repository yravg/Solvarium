// @ts-nocheck
// A lazy view panel must never take the app down: when its chunk cannot load (the offline single-file build ships none of them) the panel shows a note.
import React from 'react';
import type { ReactNode } from 'react';
import { tr } from '../i18n/index.js';

export interface LazyBoundaryProps {
  name?: string;
  children?: ReactNode;
}

interface LazyBoundaryState {
  err: boolean;
}

export default class LazyBoundary extends React.Component<LazyBoundaryProps, LazyBoundaryState> {
  state: LazyBoundaryState = { err: false };
  static getDerivedStateFromError(): LazyBoundaryState { return { err: true }; }
  render(): ReactNode {
    if (!this.state.err) return <React.Suspense fallback={null}>{this.props.children}</React.Suspense>;
    return <div role="alert" style={{ padding: 8, fontSize: 12, color: '#8A6A2F' }}>{tr('ws.win.load_failed', { name: this.props.name })}</div>;
  }
}
