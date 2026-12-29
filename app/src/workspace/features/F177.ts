// F177 Community moderation: reported posts first, then hide, lock, move, merge as duplicate and set status. Admins only; the server checks again.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F177', name: 'Community moderation', category: 'help',
  keywords: ['moderation', 'moderate', 'reported', 'hide post', 'lock thread', 'merge duplicate', 'community admin'],
  stories: ['COM-002'], size: { w: 900, h: 640 }, minRole: 'admin',
  load: () => import('../windows/F177Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
