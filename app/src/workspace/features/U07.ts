import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U07 Drag and drop everywhere: drop a schedule file on the window, drag a resource chip onto an activity, drag rows to re-order and
// re-parent, drag a bar edge to change a duration, drag a link handle to connect two bars, drag an activity into the Agent as a mention.
// The drag layer is always on (workspace/quick/DndLayer.jsx); this window explains the six drags, holds the chips and the switches.
const descriptor: FeatureDescriptorInput = {
  id: 'U07', name: 'Drag and drop', category: 'workspace',
  keywords: ['drag', 'drop', 'resource chip', 'assign', 'reorder', 'reparent', 'wbs', 'duration', 'link', 'import file', 'mention'],
  stories: ['SP-UX-07-01', 'SP-UX-07-02', 'SP-UX-07-03', 'SP-UX-07-04', 'SP-UX-07-05', 'SP-UX-07-06'],
  size: { w: 940, h: 640 }, icon: 'float',
  load: () => import('../windows/U07Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
