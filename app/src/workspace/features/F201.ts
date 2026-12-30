// F201 Tutorials: the real-user workflows as animated stages (app/src/tutorials/README.md), a gallery with search and rank tiers, each
// with its steps, Try it on Home and the recorded walk-through when one exists. Also the #tab=tutorials page (Assist group).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F201', name: 'Tutorials', category: 'help',
  keywords: ['tutorial', 'tutorials', 'learn', 'how to', 'walk-through', 'walkthrough', 'workflow', 'example', 'demo', 'video', 'try it', 'panduan', 'belajar'],
  stories: ['TUT-01'], size: { w: 1120, h: 760 }, minRole: 'viewer',
  load: () => import('../windows/F201Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
