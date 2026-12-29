import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F84', name: 'Schedule changes', category: 'compare',
  keywords: ['delta', 'fragnet', 'critical path', 'search'],
  stories: ['GNT-004', 'GNT-005', 'GNT-012', 'GNT-014', 'GNT-015', 'GNT-016', 'GNT-017', 'GNT-019', 'GNT-020', 'GNT-021', 'GNT-022'], size: { w: 980, h: 660 },
  load: () => import('../windows/F84Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
