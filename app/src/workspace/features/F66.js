import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F66', name: 'Risk analysis (Monte Carlo)', category: 'risk',
  keywords: ['monte carlo', 'risk', 'simulation', 'tornado', 'risk gantt', 'trigger chart', 'common risks', 'p80', 'criticality', 'seed', 'set project values', 'sdpm'],
  hotkey: 'F8', // Spider's Setup key (the window also catches it while open)
  stories: ['SP-09-10', 'SP-09-12', 'SP-09-13', 'SP-11-25', 'SP-AA-12', 'SP-AA-24'], size: { w: 1060, h: 740 },
  load: () => import('../windows/F66Window.jsx'),
});
