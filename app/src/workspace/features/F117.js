// F117 Vessel movement (XLG-9): the imported vessel Gantt on a field map (platform coordinates from the workbook) with a day slider, and a
// time-location chart with the SIMOPS days. Logic: analysis/xlg/tracks.js (Rust door engineApi.xlgTracks), workspace/logic/xlgMap.js.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F117', name: 'Vessel movement', category: 'resources',
  keywords: ['vessel', 'ship', 'map', 'field map', 'platform', 'coordinates', 'utm', 'transit', 'simops', 'time location', 'marine', 'offshore', 'kapal', 'peta'],
  stories: ['XLG-9'], size: { w: 1100, h: 720 },
  load: () => import('../windows/F117Window.jsx'),
});
