// F158 Transit calculator (XLG-234, Solvarium for Excel add-in): one transit leg between two platforms: distance table, speed, weather allowance, ETA, Apply as a transit bar. Logic: analysis/xlg/tracks.ts transitLeg / distanceTable.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F158', name: 'Transit calculator', category: 'resources',
  keywords: ['transit', 'eta', 'distance', 'nm', 'knots', 'speed', 'leg', 'jarak', 'kapal'],
  stories: ['XLG-234'], size: { w: 820, h: 720 },
  load: () => import('../windows/F158Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
