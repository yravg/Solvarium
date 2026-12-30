import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F35', name: 'Command registry, policy & agent/audit bridge', category: 'automation', hotkey: 'Alt+K',
  keywords: ['command', 'registry', 'policy', 'role', 'audit', 'dry-run', 'script', 'agent', 'proposal', 'archived', 'read-only', 'viewer', 'PROJCALCSCHED'],
  stories: ['SP-15-06', 'SP-AB-01', 'SP-AB-19', 'SP-AB-02', 'SP-AB-04', 'SP-AB-05', 'SP-15-16', 'SP-AB-07', 'SP-AB-08', 'SP-15-15'], size: { w: 1020, h: 720 },
  load: () => import('../windows/F35Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
