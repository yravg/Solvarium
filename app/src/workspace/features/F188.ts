// F188 Google Drive and Sheets (GDS, docs/requirements/google-drive-sheets.prd.md): open from Drive, save to Drive, activity table to a
// Google Sheet and back with a review. Logic: io/google/drive.js; browser-only Google tokens, nothing loads until Connect.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F188', name: 'Google Drive and Sheets', category: 'exchange',
  keywords: ['google', 'drive', 'google drive', 'sheets', 'google sheets', 'spreadsheet', 'cloud', 'gdrive', 'awan'],
  stories: ['GDS-001', 'GDS-002', 'GDS-003', 'GDS-005', 'GDS-006', 'GDS-009'], size: { w: 760, h: 620 },
  load: () => import('../windows/F188Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
