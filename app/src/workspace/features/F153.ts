// F153 Scenario compare (XLG-234, Solvarium for Excel add-in): the open schedule and every scenario side by side, deltas against a pinned baseline, finish per platform, Make it the plan. Logic: logic/xlgVessel.js compareScenarios.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F153', name: 'Scenario compare', category: 'compare',
  keywords: ['scenario', 'compare', 'what if', 'what-if', 'baseline', 'delta', 'bandingkan', 'skenario'],
  stories: ['XLG-234'], size: { w: 980, h: 700 },
  load: () => import('../windows/F153Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
