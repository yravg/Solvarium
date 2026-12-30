// F108 Formulas (wave E2, Spider help parity): the Formula Table and window - formulas stored on the project, groups, Execute / Execute group, Execute automatically. Logic: logic/formulaTable.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F108', name: 'Formulas', category: 'plan',
  keywords: ['formula', 'formulas', 'formula table', 'action formulas', 'execute formula', 'execute group', 'execute automatically', 'rumus', 'tabel rumus'],
  stories: ['HELP-WAVE-E2'], size: { w: 900, h: 600 }, minRole: 'planner',
  load: () => import('../windows/F108Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
