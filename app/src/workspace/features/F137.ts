// F137 Standards library (XLG-187..190, XLG-204..206): company, client and contract standards with inheritance and rights, pins per project version with the upgrade diff, shipped packs with their binds row and the release gate per build, .solstd export and import.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F137', name: 'Standards library', category: 'control',
  keywords: ['standard', 'standards', 'library', 'rules', 'pack', 'inherit', 'pin', 'solstd', 'tenant', 'release gate', 'pustaka standar'],
  stories: ['XLG-187', 'XLG-188', 'XLG-189', 'XLG-190', 'XLG-204', 'XLG-205', 'XLG-206'], size: { w: 1100, h: 720 },
  load: async () => {
    const [window, { preloadAnalysisWasm }] = await Promise.all([
      import('../windows/F137Window.tsx'),
      import('../../engine/analysisWasmBridge.ts'),
    ]);
    await preloadAnalysisWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
