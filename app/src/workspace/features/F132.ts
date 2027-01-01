// F132 CD risk (XLG-179..182, board 64): P-dates and P(meet) per CD, LD exposure against the cap, dispute readings, EoT time bars, payment milestones.
// Logic: analysis/xlg/cdRisk.js (Rust contract.rs).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F132', name: 'CD risk', category: 'risk',
  keywords: ['cd risk', 'p80', 'p50', 'probability', 'liquidated damages', 'ld', 'ld cap', 'dispute', 'eot', 'extension of time', 'time bar', 'payment milestone', 'risiko cd'],
  stories: ['XLG-179', 'XLG-180', 'XLG-181', 'XLG-182'], size: { w: 1180, h: 760 },
  load: async () => {
    const [window, { preloadAnalysisWasm }] = await Promise.all([
      import('../windows/F132Window.tsx'),
      import('../../engine/analysisWasmBridge.ts'),
    ]);
    await preloadAnalysisWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
