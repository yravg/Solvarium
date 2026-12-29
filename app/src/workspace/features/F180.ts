// F180 Publish to the public store (PLG-060 screens, PRD docs/plans/extensions-community.prd.md 6.12): author profile, submit a .solx,
// my submissions with the reviewer's reason, and the review queue for instance admins.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F180', name: 'Publish to the store', category: 'automation',
  keywords: ['publish extension', 'public store', 'submit extension', 'author profile', 'review queue', 'terbitkan ekstensi', 'toko publik'],
  stories: ['PLG-060'], size: { w: 820, h: 600 }, minRole: 'viewer',
  load: () => import('../windows/F180Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
