import React from 'react';
import { tr } from '../i18n/index.ts';
import { openDemoProject } from '../projects/demo.ts';
import { DEMO, readSeen, markSeen, unseenCount, onWnLoad } from '../workspace/logic/whatsNewLazy.js';
import { canonGroup } from '../workspace/logic/headerNav.js';
import { tourTarget, tourTargetBox, useTourCardPosition } from './tourGeometry.ts';

// The What's new tour player (F102): a card with Back / Next / Skip tour and a spotlight ring on the control a step points at. One tour at a time, held in this module so the
// F102 window, the View and Help menus and the palette all start it the same way (startTour). The existing Take a tour walks (state.tour) are the simulation tab's own; this one
// walks any window, so it has its own small player.

let st = null;                       // { steps: [{ entry, step, i, n }], at, demo: 'opening' | 'ready' | 'failed', note, rect, refused }
let rev = 0;
const subs = new Set();
const emit = () => { rev++; subs.forEach(f => f()); };
const set = (patch) => { st = patch ? { ...st, ...patch } : null; emit(); };
onWnLoad(emit); // the unseen count is 0 until the release data arrives
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

/** Re-render when the tour or the seen marks change (the menus and the window use it for the unseen count). */
export function useTourRev() {
  return React.useSyncExternalStore(subscribe, () => rev, () => 0);
}
export const useSeen = () => { useTourRev(); return readSeen(); };
export const useUnseen = () => { useTourRev(); return unseenCount(); };
export const markAllSeen = (ids) => { markSeen(ids).then(emit); };

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const isDemo = (a) => !!a && new RegExp('^' + DEMO.code + '(-\\d+)?$').test((a.project && a.project.code) || '');

async function openDemo(app) {
  if (isDemo(app.projActive && app.projActive())) return true;
  return !!(await openDemoProject(app, { key: DEMO.key }));
}

const q = (id) => document.querySelector('[data-testid="' + id + '"]');
const selector = (id) => '[data-testid="' + CSS.escape(id) + '"]';
const find = (target, win) => tourTarget([target, win && 'ws-win-fid-' + win].filter(Boolean).map(selector).join(','));

let token = 0;
let opener;
async function enter(app, at) {
  const me = ++token, cur = st.steps[at];
  set({ at, rect: null, note: '', refused: '' });
  if (!cur) return;
  if (cur.demo) {
    set({ demo: 'opening' });
    const ok = await openDemo(app);
    if (me === token && st) set({ demo: ok ? 'ready' : 'failed' });
    return;
  }
  const { entry, step } = cur;
  markSeen([entry.id]).then(emit);
  if (step.tab) app.setState({ tab: step.tab, tour: -1, menu: null });
  if (step.select && app.project) { const a = app.project.activities[0]; if (a) app.setState({ selection: a.id }); }
  if (step.open) {
    const r = app.wsOpen(step.open, step.props);
    if (r && r.ok === false) { if (me === token) set({ refused: String(r.error || '') }); return; }
  }
  const want = step.target || (step.open ? 'ws-win-' + step.open : null);
  for (let i = 0; want && i < 30 && me === token && !tourTarget(selector(want)); i++) await sleep(100);
  if (me !== token || !st) return;
  const el = find(step.target, step.open), exact = !step.target || el?.getAttribute('data-testid') === step.target;
  set({ note: exact ? '' : tr('ws.wn.missing'), rect: tourTargetBox(el) });
  const next = q('wn-next'); if (next) next.focus({ preventScroll: true }); // a window that just opened takes the focus: give it back to the card so the arrow keys and Enter keep stepping
}

/** Start the tour over `entries` (the registry entries, in order). The first stop opens the demo project. */
export function startTour(app, entries) {
  opener = document.activeElement;
  const steps = [{ demo: true, entry: { id: 'demo' } }, ...entries.flatMap(entry => entry.steps.map((step, i) => ({ entry, step, i, n: entry.steps.length })))];
  st = { steps, at: 0, demo: 'opening', note: '', rect: null, refused: '', app };
  emit();
  enter(app, 0);
}
/** Open one recorded page directly, on the project that is open (no demo), with the ring on its control. area = the header group to show. */
export function jumpTo(app, entry, step, area) {
  opener = document.activeElement;
  const g = canonGroup(area); // an old group id (risk, new ...) shows its new group (NAV-008)
  if (g) app.setState({ ribbonGrp: { g, tab: app.state.tab } });
  st = { steps: [{ entry, step, i: 0, n: 1 }], at: 0, demo: 'ready', note: '', rect: null, refused: '', app };
  emit();
  enter(app, 0);
}
export const stopTour = () => { token++; set(null); opener?.focus({ preventScroll: true }); };
const go = (d) => { if (!st || st.at === 0 && st.demo === 'opening') return; const at = st.at + d; if (at < 0) return; if (at >= st.steps.length) { stopTour(); return; } enter(st.app, at); };

// Esc closes, arrows step. On window in the capture phase and installed at import, so it runs before the shell hotkeys (QuickCore stops Esc for its own bindings) while a tour is on.
const onKey = (e) => {
  if (!st) return;
  const typing = /INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '');
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stopTour(); }
  else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !typing) { e.preventDefault(); e.stopPropagation(); go(e.key === 'ArrowRight' ? 1 : -1); }
};
if (typeof window !== 'undefined') window.addEventListener('keydown', onKey, true);

export default function UpdatesTour() {
  useTourRev();
  const card = React.useRef(null);
  const at = st ? st.at : -1;
  const position = useTourCardPosition(card, at >= 0, st?.rect ?? null);
  // keep the ring on its control while windows move or the page scrolls
  React.useEffect(() => {
    if (!st) return undefined;
    const h = setInterval(() => {
      if (!st || st.demo === 'opening' && st.at === 0) return;
      const cur = st.steps[st.at];
      const el = cur && cur.step ? find(cur.step.target, cur.step.open) : null;
      const r = tourTargetBox(el);
      const o = st.rect;
      if ((!r) !== (!o) || (r && o && (r.left !== o.left || r.top !== o.top || r.width !== o.width || r.height !== o.height))) set({ rect: r });
    }, 250);
    return () => clearInterval(h);
  }, [at]);
  const opening = st?.demo === 'opening';
  React.useEffect(() => { const b = card.current?.querySelector(opening ? '[data-testid="wn-skip"]' : '[data-testid="wn-next"]'); b?.focus({ preventScroll: true }); }, [at, opening]);
  if (!st) return null;
  const cur = st.steps[st.at], last = st.at === st.steps.length - 1, r = st.rect;
  const demo = !!cur.demo;
  const title = demo ? tr('ws.wn.demo_title') : cur.entry.title;
  const text = demo ? tr(st.demo === 'opening' ? 'ws.wn.demo_open' : st.demo === 'failed' ? 'ws.wn.demo_fail' : 'ws.wn.demo_ready') : cur.step.text;
  return (
    <>
      {r ? <div data-testid="wn-spot" aria-hidden="true" style={{ position: 'fixed', ...r, zIndex: 530, pointerEvents: 'none', borderRadius: 8, outline: '2px solid var(--accent)', boxShadow: '0 0 0 9999px color-mix(in srgb, var(--ink) 38%, transparent)' }} /> : null}
      <div ref={card} className="wn-tour-card" role="dialog" aria-modal="false" aria-label={tr('ws.wn.card')} data-testid="wn-card" data-step={st.at} data-entry={cur.entry.id}
        style={position}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <b data-testid="wn-title" style={{ flex: 1 }}>{title}</b>
          {!demo && cur.entry.status ? <span className={'pill on'} data-testid="wn-status">{tr('ws.wn.c_' + cur.entry.status)}</span> : null}
        </div>
        <div className="cap" data-testid="wn-step">{tr('ws.wn.step_of', { n: st.at + 1, m: st.steps.length })}{!demo && cur.n > 1 ? ' · ' + (cur.i + 1) + '/' + cur.n : ''}</div>
        <div role="status" aria-live="polite" data-testid="wn-text">{text}</div>
        {st.note ? <div className="cap" role="status" data-testid="wn-missing">{st.note}</div> : null}
        {st.refused ? <div className="cap" role="alert" data-testid="wn-refused">{tr('ws.wn.refused', { why: st.refused })}</div> : null}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <button type="button" className="btn ghost sm" data-testid="wn-skip" onClick={stopTour}>{tr('ws.wn.skip')}</button>
          <div style={{ flexGrow: 1 }} />
          <button type="button" className="btn sm" data-testid="wn-prev" disabled={st.at === 0} onClick={() => go(-1)}>{tr('ws.wn.prev')}</button>
          <button type="button" className="btn sm primary" data-testid="wn-next" disabled={demo && opening} onClick={() => go(1)}>{tr(last ? 'ws.wn.finish' : 'ws.wn.next')}</button>
        </div>
      </div>
    </>
  );
}
