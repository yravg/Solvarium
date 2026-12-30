// F199 PdfCraft: the PDF editor in a Solvarium window (docs/handoff/ocr-pdf-sign.md, PDF-01). Upstream PdfCraft runs unmodified in a
// same-origin frame (?host=parent); each save comes back as a kept version, and the shown version can go to the Home chat as a reference.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F199', name: 'PdfCraft PDF editor', category: 'exchange',
  keywords: ['pdf', 'pdfcraft', 'edit pdf', 'pdf editor', 'sign', 'signature', 'ocr', 'scan', 'redact', 'annotate', 'comment pdf', 'fill form', 'editor pdf', 'tanda tangan', 'pindai'],
  stories: ['PDF-01'], size: { w: 1100, h: 760 },
  load: () => import('../windows/F199Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
