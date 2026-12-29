// F51 Crews, skill pools and teams (cluster c05). Window: windows/F51Window.tsx; logic: logic/crews.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F51', name: 'Crews, skills and teams', category: 'resources',
  keywords: ['crew', 'crews', 'multi-resource', 'skill', 'skills', 'pool', 'team', 'teams', 'participants', 'assignment hierarchy', 'where used', 'kru', 'keahlian', 'tim'],
  stories: ['SP-05-06', 'SP-05-07', 'SP-07-02', 'SP-07-03', 'SP-18-14', 'SP-06-22', 'SP-07-11'],
  size: { w: 1220, h: 720 }, minRole: 'planner',
  load: () => import('../windows/F51Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
