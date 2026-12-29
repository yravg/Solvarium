import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F216',
  name: 'Check Setup',
  category: 'automation',
  keywords: ['doctor', 'check setup', 'connection status', 'diagnostics', 'ollama', 'cli', 'proxy', 'network', 'ai', 'agents'],
  stories: ['AHR-24', 'AHR-25'],
  size: { w: 780, h: 560 },
  minRole: 'viewer',
  load: () => import('../windows/F216Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
