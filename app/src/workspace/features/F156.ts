// F156 Vessel utilisation (XLG-234, Solvarium for Excel add-in): days on hire per state (working, transit, standby, off hire) per vessel and period, cost at the day rate. Logic: analysis/xlg/vesselUse.js vesselUtilisation.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F156', name: 'Vessel utilisation', category: 'resources',
  keywords: ['vessel', 'utilisation', 'utilization', 'standby', 'day rate', 'hire', 'cost', 'utilisasi', 'kapal'],
  stories: ['XLG-234'], size: { w: 980, h: 720 },
  load: () => import('../windows/F156Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
