import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F45', name: 'Interchange fidelity', category: 'exchange',
  keywords: ['fidelity', 'interchange', 'round trip', 'carried', 'lost', 'sprj', 'sdoc', 'ifc', '4d', 'matrix', 'spider only attributes', 'native format'],
  stories: ['SP-01-03', 'SP-02-13', 'SP-AD-03', 'SP-19-11', 'SP-02-11', 'SP-21-07'], size: { w: 980, h: 720 },
  load: async () => {
    const [window, { preloadIoWasm }] = await Promise.all([
      import('../windows/F45Window.tsx'),
      import('../../engine/ioWasmBridge.ts'),
    ]);
    await preloadIoWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
