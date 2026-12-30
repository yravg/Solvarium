import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F213',
  name: 'Enterprise Dictionaries',
  category: 'resources',
  keywords: ['enterprise', 'dictionaries', 'step', 'templates', 'rates', 'rsrcrate', 'roles', 'shifts', 'cost', 'accounts', 'expenses', 'shared'],
  stories: ['SLV-13', 'SLV-14', 'SLV-15', 'SLV-16', 'SLV-17', 'SLV-18', 'SLV-19'],
  size: { w: 1080, h: 700 },
  minRole: 'viewer',
  load: () => import('../windows/F213Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
