import { defineFeature } from '../registry.js';

// F28 Command palette, hotkeys sheet and shortcut map: the Spider 17.6 key table with live status, Settings > Keyboard (remap, conflicts, export / import),
// the per-platform conflict table, the command registry coverage and the link to the data structure page. The palette itself is the Ctrl+K overlay
// (workspace/kit/Overlays.jsx); this window is also where the header's Search button leads.
export default defineFeature({
  id: 'F28', name: 'Command palette, hotkeys sheet & shortcut map', category: 'workspace', hotkey: 'Ctrl+K',
  keywords: ['palette', 'command', 'commands', 'hotkey', 'hotkeys', 'shortcut', 'shortcuts', 'keyboard', 'key', 'keys', 'remap', 'conflict', 'ctrl+k', 'f9', 'spider keys', 'help', 'papan ketik', 'pintasan'],
  stories: ['SP-04-11', 'SP-17-01', 'SP-17-02', 'SP-17-03', 'SP-AA-27', 'SP-20-34'],
  size: { w: 1020, h: 700 }, icon: 'search',
  load: () => import('../windows/F28Window.jsx'),
});
