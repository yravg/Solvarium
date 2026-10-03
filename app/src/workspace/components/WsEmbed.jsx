// Mounts a c01 bar on a real screen without putting it in the main bundle: the chunk and the feature strings load on first render, a
// failure leaves the screen as it was (the bar is an addition, never the way to reach a feature: the windows stay in the Project Window).
import React, { Suspense } from 'react';
import { loadWsStrings } from '../strings.js';

let p = null;
const Lazy = React.lazy(() => (p = p || Promise.all([import('./EmbedBars.jsx'), loadWsStrings()]).then(([m]) => m)));

class Quiet extends React.Component {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch() { /* the host screen keeps working */ }
  render() { return this.state.bad ? null : this.props.children; }
}
export default function WsEmbed(props) {
  if (!props.app || !props.app.wsApi) return null;
  return <Quiet><Suspense fallback={null}><Lazy {...props} /></Suspense></Quiet>;
}
