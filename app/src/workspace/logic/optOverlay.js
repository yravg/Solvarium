// Live progress overlay of the app's ordering search (OPT-002): solutions tried, improvements found, best value, improvement sparkline, and Cancel,
// which keeps the best plan so far (completeSearch; the search is anytime). state/schedule.js runOptimize loads this module when a search starts; the
// overlay owns a small root on document.body, reads the app twice a second and removes itself when the search ends. No JSX: node tests import it.
import React from 'react';
import { loadWsStrings } from '../strings.js';
import { tr } from '../../i18n/index.js';

/** What the overlay shows, from the app's own search state. conv = [{ i, v, b }] (state/schedule.js pushConv), b = best so far.
 *  ponytail: improvements are counted on the convergence samples, which are thinned past 1,400 points; a counter kept by the search is the upgrade. */
export function progressOf(app) {
  const conv = app.conv || [], opt = app._opt;
  let improvements = 0; const spark = [];
  for (const c of conv) { if (spark.length && c.b < spark[spark.length - 1]) improvements++; if (!spark.length || c.b !== spark[spark.length - 1]) spark.push(c.b); }
  return { searching: !!opt && app.state.anim.phase === 'searching', tried: opt ? opt.iter || 0 : 0, total: app._optTarget || 0, improvements, best: conv.length ? conv[conv.length - 1].b : null, spark };
}

/** Points of the sparkline in a w x h box: the best value after each improvement, first on the left. */
export function sparkPoints(spark, w = 120, h = 24) {
  if (spark.length < 2) return '';
  const lo = Math.min(...spark), hi = Math.max(...spark), n = spark.length - 1;
  return spark.map((v, i) => Math.round((i / n) * w) + ',' + Math.round(hi === lo ? h / 2 : ((hi - v) / (hi - lo)) * (h - 2) + 1)).join(' ');
}

function Overlay({ app, onEnd }) {
  const [, tick] = React.useReducer(n => n + 1, 0);
  const p = progressOf(app);
  React.useEffect(() => { const h = setInterval(tick, 500); return () => clearInterval(h); }, []);
  React.useEffect(() => { if (!p.searching) onEnd(); });
  if (!p.searching) return null;
  const e = React.createElement, cost = app.state.objective === 'cost';
  return e('div', { role: 'status', 'aria-live': 'off', 'data-testid': 'opt-overlay', style: { position: 'fixed', right: 16, bottom: 72, zIndex: 9000, background: '#171717', color: '#F4EFE3', borderRadius: 8, padding: '10px 12px', font: '12px/1.5 system-ui, sans-serif', boxShadow: '0 8px 28px #0006', minWidth: 220 } },
    e('div', { style: { fontWeight: 600 } }, tr('ws.pls.ov_title')),
    e('div', { 'data-testid': 'opt-overlay-tried' }, tr('ws.pls.ov_tried', { n: p.tried.toLocaleString('en-GB'), total: p.total.toLocaleString('en-GB') })),
    e('div', { 'data-testid': 'opt-overlay-improved' }, tr('ws.pls.ov_improved', { n: p.improvements })),
    e('div', { 'data-testid': 'opt-overlay-best' }, tr('ws.pls.ov_best', { v: p.best == null ? '…' : cost ? Math.round(p.best).toLocaleString('en-GB') : p.best + ' ' + app.unit() })),
    e('svg', { width: 120, height: 24, role: 'img', 'aria-label': tr('ws.pls.ov_spark'), 'data-testid': 'opt-overlay-spark', style: { display: 'block', margin: '4px 0' } }, e('polyline', { points: sparkPoints(p.spark), fill: 'none', stroke: '#E9B44C', strokeWidth: 1.5 })),
    e('button', { type: 'button', 'data-testid': 'opt-overlay-cancel', onClick: () => { if (progressOf(app).searching) app.completeSearch(); }, style: { font: 'inherit', padding: '3px 10px', borderRadius: 4, border: '1px solid #F4EFE3', background: 'transparent', color: 'inherit', cursor: 'pointer' } }, tr('ws.pls.ov_cancel')));
}

let root = null;
export async function showOverlay(app) {
  if (root || typeof document === 'undefined') return;
  const [{ createRoot }] = await Promise.all([import('react-dom/client'), loadWsStrings()]);
  if (root) return;
  const host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
  root.render(React.createElement(Overlay, { app, onEnd: () => { const r = root; root = null; setTimeout(() => { r.unmount(); host.remove(); }, 0); } }));
}
