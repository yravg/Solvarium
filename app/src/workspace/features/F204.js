import { defineFeature } from '../registry.js'; // F204 Feedback inbox (port of Clausarium F307): notes from the Feedback button, their pins, status, export

export default defineFeature({
  id: 'F204', name: 'Feedback', category: 'help',
  keywords: ['feedback', 'inbox', 'bug', 'report', 'note', 'pin', 'masukan', 'catatan'],
  stories: ['F307'], size: { w: 900, h: 620 }, minRole: 'viewer',
  load: () => import('../windows/F204Window.jsx'),
});
