// F176 New community post (board Composer): type, channel, who can read it, the repro pack and what leaves your computer. Ask the community (COM-004) opens it filled in.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F176', name: 'New community post', category: 'help',
  keywords: ['new post', 'ask the community', 'compose', 'question', 'repro pack', 'bug report', 'feature request', 'draft'],
  stories: ['COM-002', 'COM-004'], size: { w: 980, h: 740 }, minRole: 'viewer',
  load: () => import('../windows/F176Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
