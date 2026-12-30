// F56 Themes, accessibility and contrast: light / dark / follow system with a Gantt preview in each, the scale preview, the critical-bar style (colour, hatched,
// outline), the contrast table, reduced motion (MOT-001..004), the keyboard map and accessible-name sample, and the automated check card.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F56', name: 'Themes, accessibility and contrast', category: 'workspace',
  keywords: ['theme', 'dark', 'light', 'system', 'contrast', 'wcag', 'accessibility', 'a11y', 'reduced motion', 'hatched', 'outline', 'critical bar', 'keyboard', 'screen reader', 'high dpi', 'scale', 'aria', 'audit'],
  stories: ['SP-17-11', 'SP-17-12', 'SP-19-13'],
  size: { w: 1000, h: 760 },
  load: () => import('../windows/F56Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
