// F182 GridCraft: the full spreadsheet in a Solvarium window (roadmap docs/roadmap/gridcraft-link.md steps 4-5). Upstream GridCraft runs in a
// same-origin frame (?host=parent); a save comes back as a pending change with a cell diff that a person accepts or rejects.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F182', name: 'GridCraft spreadsheet', category: 'exchange',
  keywords: ['gridcraft', 'spreadsheet', 'excel', 'xlsx', 'workbook', 'edit workbook', 'lembar kerja', 'buku kerja'],
  stories: ['GC-5'], size: { w: 1100, h: 720 },
  load: () => import('../windows/F182Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
