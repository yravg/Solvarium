import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts'; // F207 Pipeline (option E): inputs -> engine runs -> checks -> views -> one report, as cards on a canvas; a window in Full, a tab in the app's Simple mode

const descriptor: FeatureDescriptorInput = {
  id: 'F207', name: 'Pipeline', category: 'control', dock: 'center',
  keywords: ['pipeline', 'canvas', 'flow', 'runs', 'run what changed', 'trace', 'lineage', 'report', 'issue', 'review', 'charts', 'templates', 'monte carlo', 'dcma', 'alur kerja'],
  stories: [], size: { w: 1200, h: 760 }, minRole: 'viewer', icon: 'flow',
  load: () => import('../windows/F207Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
