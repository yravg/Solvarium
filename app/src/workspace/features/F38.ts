import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F38 Documentation hub: evidence tags, source register, project schema, requirement coverage, formulas, scope map.
const descriptor: FeatureDescriptorInput = {
  id: 'F38', name: 'Documentation hub: sources, schema, requirements & scope map', category: 'help',
  keywords: ['docs', 'documentation', 'evidence', 'tag', 'source', 'register', 'schema', 'requirement', 'coverage', 'formula', 'cpm', 'eva', 'scope', 'mvp', 'roadmap', 'phase', 'readme'],
  stories: ['SP-00-01', 'SP-AE-01', 'SP-05-03', 'SP-19-16', 'SP-03-01', 'SP-03-02', 'SP-03-03', 'SP-03-04'],
  size: { w: 1180, h: 740 }, minRole: 'viewer',
  load: () => import('../windows/F38Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
