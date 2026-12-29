// F90 PlanLab parity: every PlanLab feature we know of, marked Existing / Partial / Missing / Added now, with an Open button to the screen that holds it,
// a status filter, the backlog of what is missing, and a small runner under each feature added with this tab. Data: workspace/logic/planlabFeatures.js.
// Also the body of the "PlanLab parity" header tab (App.jsx), so the tab and the window are the same component.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F90', name: 'PlanLab parity', category: 'workspace',
  keywords: ['planlab', 'parity', 'features', 'matrix', 'missing', 'existing', 'partial', 'backlog', 'compare', 'gap', 'decision delay', 'shift', 'mobilisation', 'reporting age', 'scenario rank'],
  stories: ['PL-PARITY'], size: { w: 980, h: 680 },
  load: () => import('../windows/F90Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
