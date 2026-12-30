// F187 BIM workspace (IFC / BIM 3D, docs/roadmap/ifc-bim-3d.md step 3; board BM12 in docs/design/ifc3d-canvas; matrix BIM-110 to BIM-116):
// the reference product's ten-tab ribbon, File menu, left / right / bottom docks and centre view tabs. Gated by the BIM edition flag (owner Q5).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F187', name: 'BIM workspace', category: 'plan',
  keywords: ['bim', 'ifc', '3d', '4d', 'model', 'building explorer', 'selection sets', 'quantity takeoff', 'clash', 'bcf', 'model viewer'],
  stories: ['BIM-110', 'BIM-111', 'BIM-112', 'BIM-113', 'BIM-114', 'BIM-115', 'BIM-116'], size: { w: 1280, h: 820 },
  load: () => import('../windows/F187Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
