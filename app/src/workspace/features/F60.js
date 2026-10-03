import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F60', name: 'Three scenarios', category: 'risk',
  keywords: ['three scenarios', 'optimistic', 'pessimistic', 'expected', 'sdpm', 'save as scenario', 'synchronize actual data', 'goal', 'buffer', 'generate'],
  stories: ['SP-09-01', 'SP-09-06', 'SP-05-40', 'SP-AA-11', 'SP-18-30', 'SP-20-26', 'SP-01-08', 'SP-13-05', 'SP-09-15'], size: { w: 1040, h: 720 },
  load: () => import('../windows/F60Window.jsx'),
});
