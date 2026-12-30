import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts'; // F206 Skills (port of Clausarium F306): every assistant skill, Auto set, last used dates, own skills, health

const descriptor: FeatureDescriptorInput = {
  id: 'F206', name: 'Skills', category: 'automation',
  keywords: ['skills', 'skill', 'assistant', 'auto', 'groups', 'duplicates', 'health', 'keahlian'],
  stories: ['F306'], size: { w: 860, h: 620 }, minRole: 'viewer',
  load: () => import('../windows/F206Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
