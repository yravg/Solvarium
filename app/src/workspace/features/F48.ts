// F48 Fragnet library, reference books and norm application: copy a phase as a fragnet, insert it with a multiplier, code rules and validated tie-ins,
// typed reference books (JSON / XLSX), and a productivity book applied to the assignments with a diff preview.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F48', name: 'Fragnets & reference books', category: 'plan',
  keywords: ['fragnet', 'copy phase', 'insert phase', 'multiplier', 'cmult', 'cpref', 'cpost', 'reference book', 'norm', 'productivity', 'library', 'zem_ex'],
  stories: ['SP-13-01', 'SP-13-02', 'SP-13-04', 'SP-18-10', 'SP-20-10'],
  size: { w: 1060, h: 720 },
  load: () => import('../windows/F48Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
