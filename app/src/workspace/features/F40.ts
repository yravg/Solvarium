// F40 Workplace settings and colours: decimals, backups, highlight overloads, calculation report, font, page format, flags, the colour set (Spider classic preset,
// per-user default and per-project override, EVA / trend legend, live Gantt thumbnail), the 20 px / 24 px density and the working / baseline / portfolio storages.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F40', name: 'Workplace settings and colours', category: 'workspace',
  keywords: ['settings', 'workplace', 'colours', 'colors', 'palette', 'spider classic', 'density', 'decimals', 'backups', 'font', 'page format', 'A3', 'A1', 'storage', 'flags', 'eva legend'],
  stories: ['SP-04-08', 'SP-18-02', 'SP-17-15', 'SP-17-14'],
  size: { w: 980, h: 700 },
  load: () => import('../windows/F40Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
