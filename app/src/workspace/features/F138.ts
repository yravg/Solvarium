// F138 Rules and bindings (XLG-191..196, XLG-198, XLG-199): the rules in effect by section with range, clause and state, the rule editor with test vectors, bindings to the core engines resolved against the installed core, the evidence stamp.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F138', name: 'Rules and bindings', category: 'control',
  keywords: ['rule', 'rules', 'binding', 'engine', 'test vector', 'validation', 'draft', 'evidence stamp', 'aturan'],
  stories: ['XLG-191', 'XLG-192', 'XLG-193', 'XLG-194', 'XLG-195', 'XLG-196', 'XLG-198', 'XLG-199'], size: { w: 1150, h: 740 },
  load: async () => {
    const [window, { preloadAnalysisWasm }] = await Promise.all([
      import('../windows/F138Window.tsx'),
      import('../../engine/analysisWasmBridge.ts'),
    ]);
    await preloadAnalysisWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
