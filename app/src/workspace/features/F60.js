import { defineFeature } from '../registry.js';
import { RISK_HOTKEYS } from '../logic/riskMenu.js';

export default defineFeature({
  id: 'F60', name: 'Three scenarios', category: 'risk',
  keywords: ['three scenarios', 'optimistic', 'pessimistic', 'expected', 'sdpm', 'save as scenario', 'synchronize actual data', 'goal', 'buffer', 'generate'],
  hotkeys: RISK_HOTKEYS, // the Risk menu keys (Settings, Analyze risks): matched by the window while it is open, listed here for the hotkey sheet
  stories: ['SP-09-01', 'SP-09-06', 'SP-05-40', 'SP-AA-11', 'SP-18-30', 'SP-20-26', 'SP-01-08', 'SP-13-05', 'SP-09-15'], size: { w: 1040, h: 720 },
  minW: 780, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F60Window.jsx'),
});
