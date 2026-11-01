// Keeps the B1 SegmentedControl out of the entry chunk (perf.config.mjs). Eager twin: segmented.eager.js. Loaded when the browser is idle, so a screen rarely waits for it.
import { lazy } from 'react';

const load = () => import('./segmented.jsx');
export const SegmentedNav = lazy(() => load().then(m => ({ default: m.SegmentedNav })));
export const TabsNav = lazy(() => load().then(m => ({ default: m.TabsNav })));
globalThis.requestIdleCallback?.(load);
