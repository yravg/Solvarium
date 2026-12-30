// F175 Community post: one thread with its repro pack, Open in my sandbox, replies and the accepted answer (board ReproPost); a Showcase post installs from here (COM-006).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F175', name: 'Community post', category: 'help',
  keywords: ['community post', 'thread', 'replies', 'answer', 'repro pack', 'sandbox', 'install', 'discussion'],
  stories: ['COM-002', 'COM-006'], size: { w: 1040, h: 720 }, minRole: 'viewer',
  load: () => import('../windows/F175Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
