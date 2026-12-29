// Quick access, mounted once in App.jsx (one line, before the window host). This file is the whole eager part: the back / forward history store and a
// lazy mount of the core (quick/QuickCore.jsx: key dispatcher, command palette, go to, find, context menus, tooltips, drag and drop, focus mode).
// The single-file build is a lite edition and ships no lazy chunks: there the core stays away and nothing else breaks.
import React from 'react';
import { createHistory } from '../logic/history.js';
import { useSettingsReturn } from './settingsReturn.ts';

export const navHistory = createHistory(40);
const Core = React.lazy(() => import('./QuickCore.jsx'));

// A chunk that cannot load must never take the app down: an always-on layer just stays away (an overlay the user asked for uses LazyBoundary, which says so).
export class Z extends React.Component {
  state = { err: false };
  static getDerivedStateFromError() { return { err: true }; }
  render() { return this.state.err ? null : <React.Suspense fallback={null}>{this.props.children}</React.Suspense>; }
}

export default function QuickAccess(props) {
  useSettingsReturn(props.app, props.app.state.tab);
  return <Z><Core {...props} /></Z>;
}
