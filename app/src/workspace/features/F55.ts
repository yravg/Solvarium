// F55 Diagrams hub: View > Diagrams (what each entry opens), the activity network with a layered layout and drag-to-link proposals, the predecessor /
// successor diagram of one activity, and the WBS and OBS org charts with roll-ups. Every diagram exports to SVG.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F55', name: 'Diagrams', category: 'compare',
  keywords: ['diagram', 'diagrams', 'network', 'activity network', 'layered', 'wbs chart', 'obs chart', 'org chart', 'predecessor', 'successor', 'drag to link', 'svg', 'export'],
  stories: ['SP-11-11', 'SP-11-12', 'SP-04-13', 'SP-AA-28'],
  size: { w: 1180, h: 760 },
  load: () => import('../windows/F55Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
