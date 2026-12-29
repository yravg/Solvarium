// F61 Switch & trigger activities (decision branches, risk events). Logic: workspace/logic/switches.js + analysis/parity/branches.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F61', name: 'Switch & Trigger', category: 'plan',
  keywords: ['switch', 'trigger', 'decision', 'branch', 'cancelled', 'risk event', 'probability', 'most likely schedule', 'formula', 'alternative'],
  stories: ['SP-05-46', 'SP-05-47', 'SP-06-27', 'SP-06-28', 'SP-09-11', 'SP-18-07', 'SP-20-07', 'SP-03-05'],
  size: { w: 1260, h: 820 },
  load: () => import('../windows/F61Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
