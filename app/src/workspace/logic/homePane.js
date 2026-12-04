// Home as hub, the work pane (docs/requirements/home-hub.prd.md HUB-001 to 010, HUB-024; canvas board HM16). The pane is the dock zone
// `home` of the window system (dock.js); this module holds the rules around it, pure (no React, no DOM, no storage), so node tests drive it
// (scripts/test-home-pane.mjs).
//
//   paneRoute({ tab, mode, feature, paneW }) -> 'pane' | 'float-note' | 'pass'   where wsOpen puts a feature opened on Home
//   needsSchedule(feature) -> boolean                                            HUB-007: the pane shows "Needs an open schedule" instead
//   showsNeeds(feature, datasetKey) -> boolean                                   HUB-007: ... while only the built-in sample is loaded
//   overlay(hostW, paneW, otherW), overlayWidth(px, hostW)                       HUB-006: when the pane slides over the page
//   tabKey(e, keys, active) -> { to } | { close } | { composer } | null          HUB-005: keys on a pane tab
//   replyOpens(msgs, from, known) -> [{ feature, props }]                        HUB-024: the Open chips of the latest Skedy reply
//   paneFeature(ws, tab) -> feature id | null                                    HUB-009: the window the user sees in the pane

export const OVERLAY_BELOW = 1100, OVERLAY_SHARE = 0.9;

// HUB-002 / Q2 / Q6. On Home a plain open (no mode) of a window feature goes to the pane; an explicit mode (Pop out, Ctrl+Click, Shift+Click),
// another tab, the Project Window and action features keep today's behaviour. A window whose measured minimum width (descriptor `minW`)
// is wider than the pane opens as a float with a note (Q6, owner default 2026-11-02).
export function paneRoute({ tab, mode, feature, paneW } = {}) {
  if (!feature || typeof feature.load !== 'function' || feature.id === 'U01') return 'pass';
  if (mode === 'dock-home') return 'pane';
  if (mode || tab !== 'home') return 'pass';
  if (Number.isFinite(feature.minW) && Number.isFinite(paneW) && feature.minW > paneW) return 'float-note';
  return 'pane';
}

// HUB-007: a feature reads or edits the open schedule unless its category is about the app itself. Every category of registry.js is in one
// list (the test checks it); a descriptor can decide for itself with needs: 'schedule' | false.
export const NEEDS_SCHEDULE = ['plan', 'control', 'resources', 'risk', 'cost', 'compare'];
export const NO_SCHEDULE = ['workspace', 'help', 'automation', 'exchange'];
export function needsSchedule(feature) {
  if (!feature) return false;
  if (feature.needs === false) return false;
  if (feature.needs === 'schedule') return true;
  return NEEDS_SCHEDULE.includes(feature.category);
}
// An open schedule is any user dataset (key 'custom'): one from the Projects store or a file imported from disk. The built-in sample is not.
export const showsNeeds = (feature, datasetKey, project) => {
  if (!needsSchedule(feature)) return false;
  if (project && Array.isArray(project.activities) && project.activities.length > 0) return false;
  return datasetKey !== 'custom';
};

// HUB-006, and the room Home keeps: the pane slides over the page below 1100 px, or when docking it (paneW) next to the other right-hand
// panels (otherW, the Session rail) would leave the Home page under PAGE_MIN.
export const PAGE_MIN = 695; // measured: under it the Home menu bar overflows (2026-11-03, rail closed by default)
export const overlay = (hostW, paneW = 0, otherW = 0) => Number.isFinite(hostW) && (hostW < OVERLAY_BELOW || (paneW > 0 && hostW - paneW - otherW < PAGE_MIN));
export const overlayWidth = (px, hostW) => Math.min(px, Math.floor(hostW * OVERLAY_SHARE));

// HUB-005: Left and Right move between the pane tabs (wrapping), Delete closes the active one, Esc hands the focus back to the composer.
export function tabKey(e, keys, active) {
  const i = keys.indexOf(active), n = keys.length;
  if (!n) return null;
  if (e.key === 'ArrowRight') return { to: keys[(i + 1) % n] };
  if (e.key === 'ArrowLeft') return { to: keys[(i - 1 + n) % n] };
  if (e.key === 'Delete') return { close: active };
  if (e.key === 'Escape') return { composer: true };
  return null;
}

// HUB-024: the features the first Skedy reply after message `from` names (its `opens`, then its sources in the Knowledge base F87), each once,
// only ones this build knows. On Home they show as "Open <feature>" chips and open in the pane.
export function replyOpens(msgs, from, known) {
  const m = (msgs || []).slice(Math.max(0, from || 0)).find(x => x && x.role === 'agent');
  if (!m) return [];
  const out = [], seen = new Set();
  const add = (feature, props) => { if (feature && known && known.has(feature) && !seen.has(feature)) { seen.add(feature); out.push({ feature, props: props || null }); } };
  for (const o of m.opens || []) add(o && o.feature, o && o.props);
  for (const s of m.sources || []) if (s && s.factId) add('F87', { factId: s.factId });
  return out;
}

// HUB-009: the feature of the active tab of the work pane, so Skedy knows what "this screen" is. Only on Home with the pane shown: elsewhere
// the pane tabs are kept but not seen, and a hidden pane (min) is not what the user looks at.
export function paneFeature(ws, tab) {
  if (tab !== 'home' || !ws || !Array.isArray(ws.groups)) return null;
  const g = ws.groups.find(x => x && x.mode === 'dock' && x.zone === 'home' && !x.min);
  const w = g && ws.wins && ws.wins[g.active];
  return (w && w.id) || null;
}
