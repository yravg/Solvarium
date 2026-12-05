import { defineFeature } from '../registry.js'; // F206 Skills (port of Clausarium F306): every assistant skill, Auto set, last used dates, own skills, health

export default defineFeature({
  id: 'F206', name: 'Skills', category: 'automation',
  keywords: ['skills', 'skill', 'assistant', 'auto', 'groups', 'duplicates', 'health', 'keahlian'],
  stories: ['F306'], size: { w: 860, h: 620 }, minRole: 'viewer',
  load: () => import('../windows/F206Window.jsx'),
});
