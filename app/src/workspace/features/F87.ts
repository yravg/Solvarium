import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F87', name: 'Knowledge base: wiki pages, cited facts, conflicts, errata and specification links', category: 'automation',
  keywords: ['knowledge', 'wiki', 'page', 'source', 'citation', 'conflict', 'errata', 'specification', 'minutes', 'document'],
  stories: ['KB-001', 'KB-002', 'KB-003', 'KB-004', 'KB-005', 'KB-006'], size: { w: 900, h: 640 },
  load: () => import('../windows/F87Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
