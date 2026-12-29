// F197 Generator data (Intelligent Scheduling S7, docs/roadmap/intelligent-scheduling.md; boards IS10, IS13, IS15, IS16, IS17): task scope and
// activities with daily output, levelling on a range, the library package, scope update, cost versions and monthly snapshots.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F197', name: 'Generator data', category: 'plan',
  keywords: ['daily output', 'activities', 'level range', 'levelling', 'stretch', 'library', 'package', 'scope update', 'cost version', 'snapshot', 'generator', 'intelligent scheduling', 'versi biaya'],
  stories: ['SOLIS-010', 'SOLIS-025', 'SOLIS-052', 'SOLIS-053', 'SOLIS-070', 'SOLIS-072', 'SOLIS-074'], size: { w: 1000, h: 740 },
  load: () => import('../windows/F197Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
