// F141 Production-rate dashboard (Solvarium Field XLG-215..219): close-out look of one vessel profile with basis chips, opened full screen.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F141', name: 'Production-rate dashboard', category: 'control',
  keywords: ['production rate', 'dashboard', 'learning curve', 's-curve', 'downtime', 'pareto', 'histogram', 'laju produksi'],
  stories: ['XLG-215', 'XLG-216', 'XLG-217', 'XLG-218', 'XLG-219'], size: { w: 1200, h: 780 },
  load: async () => {
    const [window, { preloadAnalysisWasm }] = await Promise.all([
      import('../windows/F141Window.tsx'),
      import('../../engine/analysisWasmBridge.ts'),
    ]);
    await preloadAnalysisWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
