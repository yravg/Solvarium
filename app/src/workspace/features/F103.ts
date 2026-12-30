// F103 Data transfer: rows of a document (F70) or a reference book (F48) go into the rows of a project table, matched by linking fields. Engine: logic/dataTransfer.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F103', name: 'Data transfer', category: 'plan',
  keywords: ['data transfer', 'transfer', 'linking fields', 'transfer fields', 'document', 'reference book', 'import rows', 'update resources', 'update materials', 'sync', 'synchronise'],
  stories: ['HELP-DATA-TRANSFER'], size: { w: 980, h: 720 }, minRole: 'planner',
  load: () => import('../windows/F103Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
