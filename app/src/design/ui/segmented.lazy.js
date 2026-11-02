// Keeps the B1 SegmentedControl out of the entry chunk (perf.config.mjs). Eager twin: segmented.eager.js. Loaded when the browser is idle; once it is in, a screen renders it directly, so Suspense adds no second commit to a tab switch.
import { createElement, lazy } from 'react';

let mod = null;
const load = () => import('./segmented.jsx').then(m => (mod = m));
const pick = (name) => {
  const Lazy = lazy(() => load().then(m => ({ default: m[name] })));
  return (props) => createElement(mod ? mod[name] : Lazy, props);
};
export const SegmentedNav = pick('SegmentedNav');
export const TabsNav = pick('TabsNav');
globalThis.requestIdleCallback?.(() => { load(); import('./empty.jsx'); }); // the second keeps the shell module off the first switch to Risk
