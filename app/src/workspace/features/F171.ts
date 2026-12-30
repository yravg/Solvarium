// F171 Store (PLG-012 local part, PLG-040 org store, COM-006 discussion; PRD 6.12): nav, categories, search, works-with, sort, cards, detail
// tabs, install from a .solx file, the consent dialog, Request install under admin approval, public store switch.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F171', name: 'Store: Solvarium catalogue, company store and installed extensions, permissions before install', category: 'workspace',
  keywords: ['extensions', 'extension', 'store', 'plugin', 'add-in', 'install', 'solx', 'pack', 'marketplace', 'ekstensi', 'pasang', 'toko'],
  stories: ['PLG-012', 'PLG-040', 'COM-006'], size: { w: 960, h: 680 },
  load: () => import('../windows/F171Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
