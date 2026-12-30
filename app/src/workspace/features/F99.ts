// F99 General Report: the spend report builder. Controls make the PROJSETSPENDREP* / PROJMAKESPENDREP* script lines, one script session builds the table,
// the window previews it, opens it in the F70 document sheet and exports it (Excel, HTML, JSON, CSV). Board S-02 of the scripts console mock.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F99', name: 'General Report', category: 'compare',
  keywords: ['general report', 'spend report', 'cost per period', 'work per period', 'cumulative', 'wbs report', 'obs report', 'PROJMAKESPENDREPWBS', 'PROJSETSPENDREP', 'period grid'],
  size: { w: 1120, h: 720 },
  load: () => import('../windows/F99Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
