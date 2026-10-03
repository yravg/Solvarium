// F51 Crews, skill pools and teams (cluster c05). Window: windows/F51Window.jsx; logic: logic/crews.js.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F51', name: 'Crews, skills and teams', category: 'resources',
  keywords: ['crew', 'crews', 'multi-resource', 'skill', 'skills', 'pool', 'team', 'teams', 'participants', 'assignment hierarchy', 'where used', 'kru', 'keahlian', 'tim'],
  stories: ['SP-05-06', 'SP-05-07', 'SP-07-02', 'SP-07-03', 'SP-18-14', 'SP-06-22', 'SP-07-11'],
  size: { w: 1220, h: 720 }, minRole: 'planner',
  load: () => import('../windows/F51Window.jsx'),
});
