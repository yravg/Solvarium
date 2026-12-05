import { defineFeature } from '../registry.js'; // F205 People & Access (port of Clausarium C110): people, roles, projects granted, per-member AI access, access log

export default defineFeature({
  id: 'F205', name: 'People & Access', category: 'automation',
  keywords: ['people', 'access', 'members', 'invite', 'role', 'grant', 'permission', 'ai access', 'access log', 'orang', 'akses', 'anggota', 'undang'],
  stories: ['C110'], size: { w: 960, h: 640 }, minRole: 'viewer',
  load: () => import('../windows/F205Window.jsx'),
});
