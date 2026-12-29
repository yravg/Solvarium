// F69 Interruptible activities & work interruption stages. Logic: workspace/logic/interruptions.js; engine: timeCpm.js fitContinuous,
// spiderRsc.js placeSplit (both gated by the activity flags and the project's interruption option).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F69', name: 'Interruptions', category: 'plan',
  keywords: ['interruption', 'interruptible', 'split', 'continuous work', 'stages', 'pause', 'restrict interruptions', 'split bar', 'interupsi'],
  stories: ['SP-05-15', 'SP-05-24', 'SP-06-24', 'SP-06-25', 'SP-06-26', 'SP-18-11', 'SP-20-12'],
  size: { w: 1220, h: 780 },
  load: () => import('../windows/F69Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
