import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F30', name: 'Headless CLI, automation API & run console', category: 'automation', hotkey: 'Alt+J',
  keywords: ['cli', 'headless', 'batch', 'nightly', 'api', 'openapi', 'token', 'python', 'javascript', 'exit code', 'json report', 'regression', 'golden', 'macros'],
  stories: ['SP-15-03', 'SP-15-04', 'SP-15-05', 'SP-15-07', 'SP-01-05', 'SP-19-17', 'SP-15-14', 'SP-16-07', 'SP-20-36', 'SP-15-13'], size: { w: 1020, h: 720 },
  load: () => import('../windows/F30Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
