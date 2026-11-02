// F14 Resource loading: peaks, overload window and report, histograms, resource Gantt (cluster c05). Window: windows/F14Window.jsx; logic: logic/loading.js.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F14', name: 'Resource loading', category: 'resources', hotkey: 'Ctrl+F8',
  keywords: ['resource loading', 'peak', 'peaks', 'overload', 'overloads', 'histogram', 'deficit', 'availability', 'resource gantt', 'centre', 'package', 'overloaded', 'beban sumber daya'],
  stories: ['SP-07-08', 'SP-06-40', 'SP-07-18', 'SP-07-19', 'SP-11-13', 'SP-20-04'],
  size: { w: 1280, h: 740 },
  minW: 1110, // home-hub Q6: measured by scripts/audit-pane-width.mjs
  load: () => import('../windows/F14Window.jsx'),
});
