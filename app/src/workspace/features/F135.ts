// F135 New book (Solvarium report standard XLG-159): project, vessels with their profile and the R0 file names by the naming rule.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F135', name: 'New book', category: 'control',
  keywords: ['new project', 'book', 'vessel', 'profile', 'file name', 'cut-off', 'time zone', 'buku baru'],
  stories: ['XLG-159'], size: { w: 860, h: 620 },
  load: () => import('../windows/F135Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
