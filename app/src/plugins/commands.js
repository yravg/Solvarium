// PLG-011: Spider-script commands of an extension (PRD 6.3). A command runs as a dry run on a copy (workspace/logic/cmdSession.js, the F71
// runner), its result is a proposal (what changes, before -> after), and only the planner's Accept writes it: one api.commit = one undo step.
// Placements: `palette` (every command is in the palette), `ribbon.group` (the extension group of the ribbon; `tab` = the ribbon group it
// shows on, none = every group), `gantt.rowMenu` (the activity row menu; `when.selected` activity | milestone). Pure apart from the runtime
// registry module state; the window is workspace/windows/XCommandWindow.jsx.
//
//   commandDescriptors(record, { taken })      -> [runtime descriptor x:<key>:<command>]   (runtime.js activate registers them with the windows)
//   placedAt(features, at, { gid, activity })  -> [descriptor]   the commands a surface shows (ribbon group id, the activity the row menu is on)
//   the run (dry run, proposal, Accept) is plugins/cmdRun.js, loaded with the window

export const commandId = (key, id) => 'x:' + key + ':' + id;

export function commandDescriptors(record, { taken = new Set(), canon = (k) => k } = {}) {
  const m = record.manifest; // manifest.js refuses a command id that is also a window id
  return (m.commands || []).map(c => {
    const pl = c.placements || [], hk = (pl.find(p => p.hotkey) || {}).hotkey || null;
    return {
      id: commandId(m.key, c.id), name: c.name || (pl.find(p => p.label) || {}).label || m.name + ': ' + c.id, category: 'automation',
      keywords: [m.key, m.name, c.id, 'extension', 'command', 'script'], hotkey: hk && !taken.has(canon(hk)) ? hk : null, size: { w: 620, h: 480 },
      icon: c.icon || m.icon || null, placements: pl.map(p => ({ ...p })),
      ext: { key: m.key, version: m.version, command: c.id, kind: c.kind, file: c.file, author: (m.author && m.author.name) || '', verified: !!(m.author && m.author.verified) },
      load: () => import('../workspace/windows/XCommandWindow.jsx'),
    };
  });
}

/** the commands placed on one surface: `ribbon.group` for group `gid`, `gantt.rowMenu` for an activity ({ milestone } decides `when.selected`) */
export function placedAt(features, at, { gid = null, activity = null } = {}) {
  return (features || []).filter(f => f.ext && f.ext.command && (f.placements || []).some(p => {
    if (p.at !== at) return false;
    if (at === 'ribbon.group') return !p.tab || p.tab === gid;
    if (at === 'gantt.rowMenu') { const sel = p.when && p.when.selected; return !!activity && (!sel || sel === 'activity' || (sel === 'milestone' && !(activity.dur > 0))); }
    return true;
  }));
}
export const placementLabel = (f, at) => ((f.placements || []).find(p => p.at === at && p.label) || {}).label || f.name;
