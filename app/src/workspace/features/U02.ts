import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U02 Windows and layouts: the open windows, named layouts (save / restore / delete), reset, and the keyboard path.
const descriptor: FeatureDescriptorInput = {
  id: 'U02', name: 'Windows and layouts', category: 'workspace',
  keywords: ['dock', 'float', 'snap', 'tabs', 'layout', 'reset layout', 'window manager'],
  stories: ['SP-UX-02-01', 'SP-UX-02-02', 'SP-UX-02-03', 'SP-UX-02-04', 'SP-UX-02-05', 'SP-UX-02-06'],
  size: { w: 560, h: 560 }, icon: 'windows',
  load: () => import('../windows/U02Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
