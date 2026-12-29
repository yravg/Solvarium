// F53 "Why?" trace and detailed schedule: explains a start, a finish or a cost from the schedule on screen (driving link, controlling constraint, calendar,
// resource reason), fills the reason of delay of every activity, and shows the working intervals of every activity. Opens from the Gantt (click a date cell).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F53', name: 'Why? trace', category: 'compare',
  keywords: ['why', 'trace', 'explain', 'driving', 'predecessor', 'constraint', 'calendar', 'resource delay', 'reason of delay', 'detailed schedule', 'working intervals', 'interruptions'],
  stories: ['SP-17-10', 'SP-06-10', 'SP-06-38'],
  size: { w: 1060, h: 700 },
  load: () => import('../windows/F53Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
