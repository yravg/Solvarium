import React from 'react';
import { tr } from '../i18n/index.js';
import { bestEffort } from '../util/safe.js';
import { DEMO, readSeen, markSeen, unseenCount } from '../workspace/logic/whatsNew.js';

// The What's new tour player (F102): a card with Back / Next / Skip tour and a spotlight ring on the control a step points at. One tour at a time, held in this module so the
// F102 window, the View and Help menus and the palette all start it the same way (startTour). The existing Take a tour walks (state.tour) are the simulation tab's own; this one
// walks any window, so it has its own small player.

let st = null;                       // { steps: [{ entry, step, i, n }], at, demo: 'opening' | 'ready' | 'failed', note, rect, refused }
let rev = 0;
const subs = new Set();
const emit = () => { rev++; subs.forEach(f => f()); };
const set = (patch) => { st = patch ? { ...st, ...patch } : null; emit(); };
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

/** Re-render when the tour or the seen marks change (the menus and the window use it for the unseen count). */
export function useTourRev() {
  return React.useSyncExternalStore(subscribe, () => rev, () => 0);
}
export const useSeen = () => { useTourRev(); return readSeen(); };
export const useUnseen = () => { useTourRev(); return unseenCount(); };
export const markAllSeen = (ids) => { markSeen(ids); emit(); };

let demoGlob = {}; // the demo branch's openDemoProject; absent until it merges. Outside vite (the node bundles of the tests) import.meta.glob does not exist.
try { demoGlob = import.meta.glob('../projects/demo.js'); } catch (err) { bestEffort('no import.meta.glob outside vite')(err); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const isDemo = (a) => !!a && new RegExp('^' + DEMO.code + '(-\\d+)?$').test((a.project && a.project.code) || '');

// ponytail: the fallback below repeats projects/demo.js openDemoProject; delete it once that module is on this branch.
async function openDemo(app) {
  if (isDemo(app.projActive && app.projActive())) return true;
  try { const load = Object.values(demoGlob)[0]; if (load) return !!(await (await load()).openDemoProject(app, { key: DEMO.key })); } catch (err) { bestEffort('demo.js openDemoProject failed: the plain open follows')(err); }
  try {
    return !!(await app.wsGuard(async () => {
      let rows = await app.projLoad();
      let p = rows.find(r => r.kind === 'demo' && new RegExp('^' + DEMO.code + '(-\\d+)?$').test(r.code || ''));
      if (!p) { p = await app.projApi.createProject({ from_template: DEMO.key }); rows = await app.projLoad(); p = rows.find(r => r.id === p.id) || p; }
      if (!(await app.projOpen(p))) return false;
      for (let i = 0; i < 100 && !(app.project && app.project.spiderSource); i++) await sleep(50);
      return true;
    }));
  } catch { return false; }
}

const q = (id) => document.querySelector('[data-testid="' + id + '"]');
const find = (target, win) => (target && q(target)) || (win && q('ws-win-' + win)) || null;

let token = 0;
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
  markSeen([entry.id]); emit();
  if (step.tab) app.setState({ tab: step.tab, tour: -1, menu: null });
  if (step.select && app.project) { const a = app.project.activities[0]; if (a) app.setState({ selection: a.id }); }
  if (step.open) {
    const r = app.wsOpen(step.open, step.props);
    if (r && r.ok === false) { if (me === token) set({ refused: String(r.error || '') }); return; }
  }
  const want = step.target || (step.open ? 'ws-win-' + step.open : null);
  for (let i = 0; want && i < 30 && me === token && !q(want); i++) await sleep(100); // the window chunk loads lazily: wait up to 3 s for the control
  if (me !== token || !st) return;
  const el = find(step.target, step.open), exact = !step.target || !!q(step.target);
  if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  set({ note: exact ? '' : tr('ws.wn.missing'), rect: el ? el.getBoundingClientRect().toJSON() : null });
  const next = q('wn-next'); if (next) next.focus({ preventScroll: true }); // a window that just opened takes the focus: give it back to the card so the arrow keys and Enter keep stepping
}

/** Start the tour over `entries` (the registry entries, in order). The first stop opens the demo project. */
export function startTour(app, entries) {
  const steps = [{ demo: true, entry: { id: 'demo' } }, ...entries.flatMap(entry => entry.steps.map((step, i) => ({ entry, step, i, n: entry.steps.length })))];
  st = { steps, at: 0, demo: 'opening', note: '', rect: null, refused: '', app };
  emit();
  enter(app, 0);
}
export const stopTour = () => { token++; set(null); };
const go = (d) => { if (!st) return; const at = st.at + d; if (at < 0) return; if (at >= st.steps.length) { stopTour(); return; } enter(st.app, at); };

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
  // keep the ring on its control while windows move or the page scrolls
  React.useEffect(() => {
    if (!st) return undefined;
    const h = setInterval(() => {
      if (!st || st.demo === 'opening' && st.at === 0) return;
      const cur = st.steps[st.at];
      const el = cur && cur.step ? find(cur.step.target, cur.step.open) : null;
      const r = el ? el.getBoundingClientRect().toJSON() : null;
      const o = st.rect;
      if ((!r) !== (!o) || (r && o && (r.x !== o.x || r.y !== o.y || r.width !== o.width || r.height !== o.height))) set({ rect: r });
    }, 250);
    return () => clearInterval(h);
  }, [at]);
  React.useEffect(() => { const b = card.current && card.current.querySelector('[data-testid="wn-next"]'); if (b) b.focus({ preventScroll: true }); }, [at]);
  if (!st) return null;
  const cur = st.steps[st.at], last = st.at === st.steps.length - 1, r = st.rect;
  const demo = !!cur.demo;
  const title = demo ? tr('ws.wn.demo_title') : cur.entry.title;
  const text = demo ? tr(st.demo === 'opening' ? 'ws.wn.demo_open' : st.demo === 'failed' ? 'ws.wn.demo_fail' : 'ws.wn.demo_ready') : cur.step.text;
  const left = r && r.x + r.width / 2 > window.innerWidth / 2; // the card sits on the side away from the control
  return (
    <>
      {r ? <div data-testid="wn-spot" aria-hidden="true" style={{ position: 'fixed', left: r.x - 4, top: r.y - 4, width: r.width + 8, height: r.height + 8, zIndex: 530, pointerEvents: 'none', borderRadius: 8, outline: '2px solid var(--accent)', boxShadow: '0 0 0 9999px color-mix(in srgb, var(--ink) 38%, transparent)', transition: 'all .2s var(--ease)' }} /> : null}
      <div ref={card} role="dialog" aria-modal="false" aria-label={tr('ws.wn.card')} data-testid="wn-card" data-step={st.at} data-entry={cur.entry.id}
        style={{ position: 'fixed', bottom: 18, [left ? 'left' : 'right']: 18, zIndex: 540, width: 360, maxWidth: 'calc(100vw - 36px)', background: 'var(--panel)', color: 'var(--text)', border: '1px solid var(--line)', borderRadius: 10, boxShadow: 'var(--shadow-pop)', padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 6 }}>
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
          <button type="button" className="btn sm primary" data-testid="wn-next" onClick={() => go(1)}>{tr(last ? 'ws.wn.finish' : 'ws.wn.next')}</button>
        </div>
      </div>
    </>
  );
}
