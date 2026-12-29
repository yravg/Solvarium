// F72 Time-location chart (line of balance) and 2D zones: activities as segments on a location axis against time, series by field with colour and line form,
// team clashes where two series cross, a scrub date shared with the Gantt playback, and 2D zones coloured by status at that date.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F72', name: 'SolvaTL · Time-location chart', category: 'compare',
  keywords: ['time-location', 'time location', 'line of balance', 'lob', 'linear', 'location', 'team clash', 'series', 'production rate', '2d', 'zones', 'playback', 'deliveries'],
  stories: ['SP-11-14', 'SP-11-15', 'SP-11-16', 'SP-18-25', 'SP-20-25'],
  size: { w: 1280, h: 780 },
  load: () => import('../windows/F72Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
