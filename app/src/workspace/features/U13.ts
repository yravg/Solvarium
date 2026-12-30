import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// U13 Project tree: the Navigation > Project tree view (Projects, Portfolios, Documents and the launchers of the selected object) as a window.
// Opens by itself when the header's Navigation switch says "Project tree"; float, dock or tab it like any window.
const descriptor: FeatureDescriptorInput = {
  id: 'U13', name: 'Project tree', category: 'workspace',
  keywords: ['tree', 'project tree', 'navigation', 'projects', 'portfolios', 'documents', 'launchers'],
  size: { w: 1400, h: 600 }, icon: 'nav',
  load: () => import('../windows/U13Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
