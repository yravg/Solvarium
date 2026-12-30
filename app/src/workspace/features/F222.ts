import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F222',
  name: 'Value & SDPM Lifecycle',
  category: 'control',
  keywords: ['value', 'vbp', 'sdpm', 'pdrag', 'drag', 'npv', 'fever', 'buffer', 'what-if', 'cod', 'rfsu', 'handover', 'tender', 'rl'],
  stories: ['SDV01', 'SDV02', 'SDV03', 'SDV04', 'SDV06', 'SDV07', 'SDV08', 'SDV09', 'SDV10', 'SDV11', 'SDV12', 'SDV13', 'SDV14'],
  size: { w: 1200, h: 760 },
  minRole: 'viewer',
  load: () => import('../windows/F222Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
