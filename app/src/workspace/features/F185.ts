// F185 Recipes (ALICE parity, docs/roadmap/alice-parity.md G2, G3, G8, G9, G19, G22, G23): the recipes of a schedule opened from an ALICE
// Recipe Matrix: list with status, operations and their graph, adjacency groups, a recipe library, selective import and export back to a matrix.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F185', name: 'Recipes', category: 'plan',
  keywords: ['recipe', 'recipes', 'recipe matrix', 'alice', 'adjacency', 'starting point', 'library', 'operation', 'resep', 'kedekatan'],
  stories: ['ALICE-G2', 'ALICE-G3', 'ALICE-G8', 'ALICE-G22', 'ALICE-G23'], size: { w: 1100, h: 720 },
  load: () => import('../windows/F185Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
