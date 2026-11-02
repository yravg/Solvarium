import { defineFeature } from '../registry.js';

// F28 Command palette, hotkeys sheet and shortcut map. Ctrl+K opens the palette overlay (workspace/quick/Palette.jsx); this window is the
// Spider 17.6 hotkey sheet, Settings > Keyboard (remap), the per-platform conflicts and the registry coverage + data structure / API page.
export default defineFeature({
  id: 'F28', name: 'Command palette and hotkeys', category: 'workspace', hotkey: 'Ctrl+K',
  keywords: ['palette', 'command', 'shortcut', 'hotkey', 'keyboard', 'keys', 'remap', 'search', 'api', 'data structure', 'help'],
  stories: ['SP-04-11', 'SP-17-01', 'SP-17-02', 'SP-17-03', 'SP-AA-27', 'SP-20-34'],
  size: { w: 980, h: 640 }, icon: 'search',
  minW: 580, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F28Window.jsx'),
});
