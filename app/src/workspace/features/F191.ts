// G37 Logic review: links inside a selection, soft or hard logic, and the driving path on the Gantt.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F191', name: 'Logic review', category: 'plan',
  keywords: ['logic review', 'soft logic', 'hard logic', 'driving path', 'batch links', 'tinjauan logika', 'logika lunak'],
  stories: ['PL-13', 'LG-02', 'LG-06'], size: { w: 760, h: 560 },
  load: () => import('../windows/F191Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
