// F102 What's new tour: the recorded updates (new, improved, coming soon) and a guided walk-through of them on the 1km road #5 demo. Data: logic/whatsNew.js, player: onboarding/UpdatesTour.jsx.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F102', name: 'What\'s new tour', category: 'help',
  keywords: ['whats new', 'what is new', 'updates', 'tour', 'walk through', 'release', 'coming soon', 'new features', 'record', 'guided'],
  stories: ['UI-W7-TOUR'], size: { w: 760, h: 620 }, minRole: 'viewer',
  load: () => import('../windows/F102Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
