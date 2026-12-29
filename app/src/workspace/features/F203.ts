import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts'; // F203 Web preview (HOD-024 / 025): an http(s) page in a sandboxed frame, viewport and zoom

const descriptor: FeatureDescriptorInput = {
  id: 'F203', name: 'Web preview', category: 'workspace',
  keywords: ['web', 'browser', 'url', 'preview', 'page', 'site', 'docs', 'halaman'],
  stories: ['HOD-024'], size: { w: 960, h: 700 }, minRole: 'viewer',
  load: () => import('../windows/F203Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
