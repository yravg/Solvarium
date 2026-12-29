// F179 Engine rules (PLG-031..033): compare the priority rules of the installed extensions, run their other rule points, see the rules recorded on this version.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F179', name: 'Engine rules: compare priority rules, run extension checks, fields, calendars, durations, risk, cost, objectives and file formats', category: 'automation',
  keywords: ['engine rules', 'extension', 'priority rule', 'compare rules', 'check pack', 'calculated field', 'calendar pack', 'aturan mesin', 'ekstensi'],
  stories: ['PLG-031', 'PLG-032', 'PLG-033'], size: { w: 900, h: 640 },
  load: () => import('../windows/F179Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
