import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F26 Bulk editing: search and replace with scope, group properties ("mixed"), fill / propagate / distribute / series, clipboard, rows and phases.
const descriptor: FeatureDescriptorInput = {
  id: 'F26', name: 'Bulk editing', category: 'plan',
  keywords: ['search', 'replace', 'find', 'group properties', 'mixed', 'fill', 'propagate', 'distribute', 'series', 'copy', 'paste', 'clipboard', 'excel', 'new row', 'delete row', 'new phase'],
  hotkey: 'Ctrl+H',
  stories: ['SP-17-35', 'SP-17-36', 'SP-AA-07', 'SP-17-42', 'SP-17-43', 'SP-11-10', 'SP-17-06'],
  size: { w: 980, h: 600 }, minRole: 'viewer',
  load: () => import('../windows/F26Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
