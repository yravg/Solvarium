// F60 Risk menu (Spider's Risk menu): Settings Ctrl+, / Analyze risks Ctrl+R / Success probability calculation / Re-create trends / Synchronize / Delete results.
// One menu that routes to the windows and actions the app already has (F66 setup and delete, F43 targets and value, F63 trends, F60 synchronize), plus the two hotkeys.
// Pure data and key matching: no React. `target` is { open, props } for another window or { local } for an action of the F60 window itself.
//   RISK_MENU                 -> [{ id, hotkey, target }]
//   riskKeyAction(event)      -> menu id of a keydown (Ctrl or Meta + , or R, no Alt / Shift), or null
//   riskMenuEntry(id)         -> the entry
export const RISK_MENU = Object.freeze([
  { id: 'settings', hotkey: 'Ctrl+,', target: { open: 'F66', props: { tab: 'setup' } } },
  { id: 'analyze', hotkey: 'Ctrl+R', target: { open: 'F43', props: { tab: 'targets' } } },
  { id: 'success', hotkey: null, target: { open: 'F43', props: { tab: 'value' } } },
  { id: 'trends', hotkey: null, target: { open: 'F63', props: { recreate: true } } },
  { id: 'sync', hotkey: null, target: { local: 'sync' } },
  { id: 'delete', hotkey: null, target: { open: 'F66', props: { tab: 'setup', menu: 'delete' } } },
]);
export const RISK_HOTKEYS = Object.freeze(RISK_MENU.filter(m => m.hotkey).map(m => m.hotkey));
export const riskMenuEntry = (id) => RISK_MENU.find(m => m.id === id) || null;

export function riskKeyAction(e) {
  if (!e || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return null;
  const key = String(e.key || '').toLowerCase(), code = e.code || '';
  if (key === ',' || code === 'Comma') return 'settings';
  if (key === 'r' || code === 'KeyR') return 'analyze';
  return null;
}
