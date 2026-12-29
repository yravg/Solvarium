// F50 Language, locale and date order: the language picker with reviewed / machine-draft marks and key coverage, runtime language hot keys, the per-project date order,
// PT-BR money and date formats and the locale-independence notice with the parity status.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F50', name: 'Language, locale and date order', category: 'workspace',
  keywords: ['language', 'locale', 'date order', 'dmy', 'mdy', 'ymd', 'pt-br', 'portuguese', 'reais', 'hot key', 'hotkey', 'translation', 'coverage', 'localisation', 'localization', 'machine draft'],
  stories: ['SP-04-07', 'SP-02-03', 'SP-17-13', 'SP-19-12', 'SP-21-06'],
  size: { w: 980, h: 700 },
  load: () => import('../windows/F50Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
