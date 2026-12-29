// F101 Project menu dialogs: Send notifications and Create standard reference books (board S-06 of the scripts console mock). Opened from the Project menu with props { dlg }.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F101', name: 'Project menu dialogs', category: 'plan',
  keywords: ['send notifications', 'notices', 'SM_NOTIFY', 'create standard reference books', 'standard books', 'PROJCREATESTANDARDDOC', 'productivity', 'unit cost'],
  size: { w: 640, h: 560 },
  load: () => import('../windows/F101Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
