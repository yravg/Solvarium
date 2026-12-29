// F155 Weather windows (XLG-234, Solvarium for Excel add-in): a weather window and a downtime model (fixed share per vessel or sea-state limits against an Hs series): days lost, moved finish, Apply as a scenario. Logic: analysis/xlg/weather.ts weatherDowntime, logic/xlgVessel.js shareDowntime.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F155', name: 'Weather windows', category: 'resources',
  keywords: ['weather', 'downtime', 'monsoon', 'hs', 'wave', 'wind', 'sea state', 'cuaca', 'muson'],
  stories: ['XLG-234'], size: { w: 900, h: 760 },
  load: () => import('../windows/F155Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
