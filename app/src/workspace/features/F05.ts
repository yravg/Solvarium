import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F05', name: 'Storage, Save as and versions', category: 'control',
  keywords: ['storage', 'save as', 'open', 'version', 'baseline', 'backup', 'restore', 'autosave', 'recovery', 'lifecycle', 'without costs', 'format', 'journal'],
  hotkey: 'Ctrl+O',
  stories: ['SP-04-05', 'SP-04-09', 'SP-05-35', 'SP-05-36', 'SP-05-37', 'SP-05-39', 'SP-AA-02', 'SP-08-07', 'SP-02-09', 'SP-19-06', 'SP-19-18'], size: { w: 960, h: 680 },
  load: () => import('../windows/F05Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
