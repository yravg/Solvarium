// F186 BoQ to zones (Intelligent Scheduling S2, docs/roadmap/intelligent-scheduling.md; PRD rev B SOLIS-002, 030, 031): a bill of quantities
// becomes scope items, zone sets from its location columns and zone relations, kept on the project as the input of the schedule generator.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F186', name: 'BoQ to zones', category: 'plan',
  keywords: ['boq', 'bill of quantities', 'scope', 'zone', 'zones', 'location', 'generator', 'intelligent scheduling', 'quantity', 'volume', 'zona', 'lingkup'],
  stories: ['SOLIS-002', 'SOLIS-030', 'SOLIS-031'], size: { w: 980, h: 720 },
  load: () => import('../windows/F186Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
