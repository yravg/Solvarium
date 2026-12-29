// F157 SIMOPS board (XLG-234, Solvarium for Excel add-in): SIMOPS windows (two vessels at one platform) with status, permit to work, 500 m zone rule and the checklist. Logic: analysis/xlg/vesselUse.js simopsWindows, logic/xlgVessel.js simopsBoard.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F157', name: 'SIMOPS board', category: 'resources',
  keywords: ['simops', 'simultaneous operations', 'permit', '500 m', 'zone', 'oim', 'vessel', 'izin'],
  stories: ['XLG-234'], size: { w: 980, h: 760 },
  load: () => import('../windows/F157Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
