// G36 Site canvas: a whiteboard on the site plan beside the Gantt (docs/design/site-canvas, C-01..C-08; C-09 is the built F187).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F193', name: 'Site canvas', category: 'plan',
  keywords: ['site canvas', 'site plan', 'whiteboard', 'blocks', 'timelapse', 'zones', 'kanvas lokasi', 'denah lokasi', 'blok'],
  stories: ['C-01', 'C-02', 'C-03', 'C-04', 'C-05', 'C-06', 'C-07', 'C-08'], size: { w: 1100, h: 720 },
  load: () => import('../windows/F193Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
