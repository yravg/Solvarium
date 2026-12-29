// F127 Field report extract: PDF, Excel and Word (Solvarium Field XLG-105..117): PDFcraft, GridCraft and WordCraft: a field report read in place, values only, findings to Review.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F127', name: 'Field report extract: PDF, Excel and Word', category: 'exchange',
  keywords: ['extract', 'pdf', 'signature', 'ocr', 'excel', 'template', 'word', 'gridcraft', 'mom', 'tracked changes', 'ekstrak'],
  stories: ['XLG-105', 'XLG-106', 'XLG-107', 'XLG-108', 'XLG-109', 'XLG-110', 'XLG-111', 'XLG-112', 'XLG-113', 'XLG-114', 'XLG-115', 'XLG-116', 'XLG-117'], size: { w: 1000, h: 680 },
  load: () => import('../windows/F127Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
