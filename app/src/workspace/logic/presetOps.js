// App side of the workspace presets (U09): take a snapshot, apply a built-in or user preset as one step, undo it, save the current
// workspace as a preset. The undo is the workspace's own (the strip shows "Undo"), never the project undo: a preset switch cannot
// overwrite or trigger the single project undo step.
import * as D from './dock.js';
import * as P from './presets.js';
import { getPins } from './pins.js';
import { getQuick } from './quick.js';
import { tr } from '../../i18n/index.ts';
import { tickFlag } from './discover.js';
import { canEditNow } from './appOps.js';

const store = () => (typeof localStorage !== 'undefined' ? localStorage : null);
export const mine = (app) => P.createMine(store(), app.wsUser ? app.wsUser() : 'local');
const prefs = (app) => app.wsApi().prefs('U09');
export const layoutLocked = (app) => P.lockedFor(canEditNow(app) ? app.wsRole() : 'viewer', !!prefs(app).get('locked', false)); // the workspace lock in force: a viewer, or the U09 pref
export const canUnlockLayout = (app) => canEditNow(app) && !!prefs(app).get('locked', false); // the lock a planner can lift from the status bar
export function unlockLayout(app) { prefs(app).set('locked', false); app.setState((s) => ({ wsRev: (s.wsRev || 0) + 1 })); } // lift the lock where the user meets it: a stopped drag or the status bar chip

export function snapshot(app) {
  const g = (app.state.gantt || {});
  return { ws: app.state.ws || D.emptyWs(), pins: getPins().list().slice(), tab: app.state.tab, view: g.view || 'act', locked: !!prefs(app).get('locked', false), active: prefs(app).get('active', null) };
}

// The rail shows exactly these pins in this order.
function setPins(list) {
  const p = getPins();
  for (const id of p.list().slice()) p.unpin(id);
  for (const id of list) p.pin(id);
}

// Put a snapshot back (undo, or a user preset).
export function restore(app, s) {
  app.wsSet(() => D.fitToHost(s.ws, app.wsHostSize()));
  setPins(s.pins || []);
  app.setState(st => ({ tab: s.tab || st.tab, gantt: { ...(st.gantt || {}), view: s.view || (st.gantt || {}).view || 'act' } }));
  prefs(app).set('locked', !!s.locked);
  prefs(app).set('active', s.active == null ? null : s.active);
  app.setState(st => ({ wsRev: (st.wsRev || 0) + 1 }));
}

const remember = (app, label, before) => getQuick().undoNote({ label, run: () => { restore(app, before); getQuick().undoNote(null); } });

// Apply a built-in preset by id. Returns the plan ({ opened, docked, minimised, skipped, pins, tab }) or null.
export function applyBuiltin(app, id) {
  const preset = P.presetById(id);
  if (!preset) return null;
  const before = snapshot(app);
  const plan = P.planApply(before.ws, preset, { features: app.wsFeatures(), role: app.wsRole(), host: app.wsHostSize(), keep: ['U09'] });
  app.wsSet(() => plan.ws);
  setPins(plan.pins);
  app.setState(st => ({ tab: plan.tab, gantt: { ...(st.gantt || {}), ...(plan.view ? { view: plan.view } : null) }, menu: null }));
  prefs(app).set('active', id);
  prefs(app).set('locked', !!plan.locked && app.wsRole() !== 'viewer'); // a viewer is locked by role (lockedFor); persisting it would keep the lock after sign-in
  app.setState(st => ({ wsRev: (st.wsRev || 0) + 1 }));
  remember(app, tr('ws.ps.applied', { name: tr('ws.ps.p_' + id) }), before);
  tickFlag('preset');
  return plan;
}

export function applyMine(app, name) {
  const known = app.wsKnown ? app.wsKnown() : null;
  const m = mine(app).get(name, known);
  if (!m) return false;
  const before = snapshot(app);
  restore(app, { ...m, active: 'mine:' + name });
  remember(app, tr('ws.ps.applied', { name }), before);
  return true;
}

// Save the current workspace as a user preset ("Save current as preset", "Customize": base = the built-in it was copied from).
export function saveMine(app, name, base) {
  const s = snapshot(app);
  const ok = mine(app).set(name, { ws: s.ws, pins: s.pins, tab: s.tab, view: s.view, locked: s.locked, base: base || null });
  if (ok) { prefs(app).set('active', 'mine:' + String(name).trim()); app.setState(st => ({ wsRev: (st.wsRev || 0) + 1 })); }
  return ok;
}

// Customize a built-in: apply it, then keep that arrangement as "<name> (mine)" the user can change freely.
export function customize(app, id) {
  const plan = applyBuiltin(app, id);
  if (!plan) return null;
  const name = tr('ws.ps.p_' + id) + ' ' + tr('ws.ps.mine_suffix');
  return saveMine(app, name, id) ? name : null;
}

// The default preset of a role is applied once when the role first shows up in a session (a viewer gets the read-only one).
export function applyRoleDefault(app) {
  const id = P.ROLE_PRESET[app.wsRole()] || 'planner';
  return applyBuiltin(app, id);
}
