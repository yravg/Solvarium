import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F76', name: 'Alerts and recommendations', category: 'risk',
  keywords: ['alert', 'disruption', 'recommendation', 'recovery', 'do nothing', 'tier', 'acknowledge', 'inbound e-mail', 'alert@', 'milestone risk', 'duplicate'],
  stories: [], size: { w: 980, h: 720 },
  load: () => import('../windows/F76Window.jsx'),
});
