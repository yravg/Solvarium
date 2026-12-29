// F183 Agent team (canvas S24): Skedy leads, the specialists of agent/roster.js work. Reached from the Assist ribbon on the Agent page.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F183', name: 'Agent team', category: 'automation',
  keywords: ['skedy', 'agent', 'agents', 'team', 'specialist', 'roster', 'tim', 'agen', 'spesialis'],
  stories: ['S24'], size: { w: 980, h: 640 },
  load: () => import('../windows/F183Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
