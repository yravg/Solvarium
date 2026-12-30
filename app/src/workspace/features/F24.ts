import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F24 Filter builder, saved filters (on the project) and sort; the table (F09) and the Gantt show the result.
const descriptor: FeatureDescriptorInput = {
  id: 'F24', name: 'Filters and sort', category: 'compare',
  keywords: ['filter', 'by value', 'beam', 'topology', 'no predecessors', 'no successors', 'open ends', 'driving', 'saved filter', 'link filter', 'sort', 'initial order', 'show only selected', 'hide selected', 'invert'],
  hotkey: 'Alt+F',
  stories: ['SP-12-05', 'SP-AA-09', 'SP-17-37', 'SP-17-41'],
  size: { w: 1080, h: 640 }, minRole: 'viewer',
  load: () => import('../windows/F24Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
