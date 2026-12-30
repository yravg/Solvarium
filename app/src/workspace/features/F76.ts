import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F76', name: 'Alerts and recommendations', category: 'risk',
  keywords: ['alert', 'disruption', 'recommendation', 'recovery', 'do nothing', 'tier', 'acknowledge', 'inbound e-mail', 'alert@', 'milestone risk', 'duplicate'],
  stories: [], size: { w: 980, h: 720 },
  load: () => import('../windows/F76Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
