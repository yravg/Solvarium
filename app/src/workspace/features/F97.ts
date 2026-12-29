// F97 Licence and activation (E-02): paste or open an offline licence key, see the verdict, activate the edition on this device.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F97', name: 'Licence and activation', category: 'workspace',
  keywords: ['licence', 'license', 'key', 'activate', 'activation', 'edition', 'machine', 'offline', 'expired', 'holder'],
  stories: ['NFR-014', 'W-58'], size: { w: 680, h: 720 }, minRole: 'viewer',
  load: () => import('../windows/F97Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
