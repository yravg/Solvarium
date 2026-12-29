import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U12 Discoverability: the shortcut overlay (?), tooltips that show the shortcut, helpful empty states, F1 context help, tips that never
// block, what is new and a role-aware first-steps checklist. The overlay, F1 card and tip chip are always available
// (workspace/quick/*); this window shows them together and holds the switches.
const descriptor: FeatureDescriptorInput = {
  id: 'U12', name: 'Discoverability', category: 'workspace',
  keywords: ['help', 'tips', 'shortcuts', 'overlay', 'tooltip', 'empty state', 'what is new', 'onboarding', 'checklist', 'get started', 'f1'],
  stories: ['SP-UX-12-01', 'SP-UX-12-02', 'SP-UX-12-03', 'SP-UX-12-04', 'SP-UX-12-05'],
  size: { w: 900, h: 600 }, icon: 'star',
  load: () => import('../windows/U12Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
