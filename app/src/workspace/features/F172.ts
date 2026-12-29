// F172 Extensions policy (PLG-041, PRD 6.13): what extensions may run and use, the kill list and the extension audit trail. Logic: plugins/policy.js, plugins/orgStore.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F172', name: 'Extensions policy', category: 'automation',
  keywords: ['extension', 'plugin', 'policy', 'security', 'kill list', 'audit', 'dev tools', 'scope', 'ekstensi', 'kebijakan'],
  stories: ['PLG-041'], size: { w: 760, h: 640 },
  load: () => import('../windows/F172Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
