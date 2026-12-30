// F131 Time to CD (XLG-175..178, board 63): days left per open CD, forecast and float per schedule with the Driver picker, driving path with drag,
// interfaces. Logic: analysis/xlg/cdMonitor.js (Rust contract.rs), workspace/logic/xlgContract.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F131', name: 'Time to CD', category: 'control',
  keywords: ['time to cd', 'countdown', 'completion date', 'forecast', 'driver', 'float to cd', 'driving path', 'drag', 'interface', 'rft', 'storage', 'seasonal window', 'waktu menuju cd'],
  stories: ['XLG-175', 'XLG-176', 'XLG-177', 'XLG-178'], size: { w: 1180, h: 760 },
  load: async () => {
    const [window, { preloadAnalysisWasm }] = await Promise.all([
      import('../windows/F131Window.tsx'),
      import('../../engine/analysisWasmBridge.ts'),
    ]);
    await preloadAnalysisWasm();
    return window;
  },
};

export default defineFeature(descriptor) as FeatureDescriptor;
