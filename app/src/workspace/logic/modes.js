// Mode (owner, 2026-11-07; a top-bar switch since ADR 0009): one plug-in point for the app type a user works in. The Mode switch draws MODES and runs each action through
// barActions, so a later wave adds a mode by adding one entry here. Per user, in the shell's panel store (header.mode); no project data changes.
//   MODES entry = { id, label, icon, desc, actions, note?, menuBar, layoutGroup }
//   action      = { key, label, icon, act }   (act = a barActions action: { do: 'layout-open' } | { do: 'open', id } | { do: 'tab', tab } | { do: 'gantt-style', style })
// menuBar: the P6 / Spider Mode bars land here (PM-002 / SM-003); layoutGroup: the Open Layout group (P6BP-232).
// The panel store registers itself (bindModeStore) so this module never imports panels.js: panels.js reads DEFAULT_MODE / MODE_IDS from here.
export const DEFAULT_MODE = 'solvarium';
// the top-bar Mode switch (shell/ModeSwitch.jsx) is open while app.state.menu holds this id; the P6 / Spider "Solvarium > Mode..." routes open it
export const MODE_MENU = 'hdr-mode';

const P6_ACTIONS = [
  { key: 'layout', label: 'ws.mode.a_layout', icon: 'p6:layout-open', act: { do: 'layout-open' } },
  { key: 'sched', label: 'ws.mode.a_sched', icon: 'p6:sc-settings', act: { do: 'open', id: 'F19' } },
];

// Coloured p6: icons only (owner rule, 2026-11-04: never stroke-only), all from the existing icon set.
export const MODES = [
  { id: 'solvarium', label: 'ws.mode.solvarium', icon: 'p6:gantt', desc: 'ws.mode.d_solvarium', actions: [], menuBar: null, layoutGroup: 'solvarium' },
  { id: 'p6', label: 'ws.mode.p6', icon: 'p6:schedule', desc: 'ws.mode.d_p6', note: 'ws.mode.note_p6', actions: P6_ACTIONS, menuBar: 'p6', layoutGroup: 'p6' },
  { id: 'spider', label: 'ws.mode.spider', icon: 'p6:network', desc: 'ws.mode.d_spider', note: 'ws.mode.note_spider', actions: P6_ACTIONS, menuBar: 'spider', layoutGroup: 'spider' },
  { id: 'planlab', label: 'ws.mode.planlab', icon: 'p6:chart-view', desc: 'ws.mode.d_planlab', actions: [
    { key: 'parity', label: 'ws.mode.a_parity', icon: 'p6:whats-new', act: { do: 'tab', tab: 'planlab' } },
    { key: 'timeline', label: 'ws.mode.a_timeline', icon: 'p6:gantt', act: { do: 'gantt-style', style: 'planlab' } },
  ], menuBar: null, layoutGroup: null },
];

export const MODE_IDS = MODES.map(m => m.id);

export const registerMenuBar = (modeId, comp) => {
  const m = MODES.find(x => x.id === modeId);
  if (m) m.menuBar = comp;
};

let readPanels = null;
// panels.js calls this once with getPanels; the store stays the one per-user memory of the shell.
export const bindModeStore = (get) => { readPanels = get; };

// The mode in force: the stored one, validated (storage is a trust boundary), else Solvarium.
export function currentMode() {
  const P = readPanels && readPanels();
  const m = P ? P.get('header').mode : null;
  return MODE_IDS.includes(m) ? m : DEFAULT_MODE;
}

// Remember a mode for this user; an unknown id changes nothing and returns the mode in force.
export function setMode(id) {
  if (!MODE_IDS.includes(id)) return currentMode();
  const P = readPanels && readPanels();
  if (P) P.patch('header', { mode: id });
  return id;
}

// What the ribbon body draws, from any list of modes (a fifth mode needs no Ribbon change).
export const modeOptions = (list = MODES) => list.map(m => ({ id: m.id, label: m.label, icon: m.icon, desc: m.desc, note: m.note || '', actions: m.actions || [], on: m.id === currentMode() }));
