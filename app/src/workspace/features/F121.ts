// F121 DSV registers and book health (XLG-50..59): spools register with removals and lift check, punch list and certificates, repair fragnet, workbook health with fixes, leftover sheets. Logic: analysis/xlg/dsvRegisters.js, bookHealth.js, workspace/logic/dsvStore.js.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F121', name: 'DSV registers and book health', category: 'resources',
  keywords: ['dsv', 'spools', 'flange', 'gasket', 'punch list', 'certificate', 'fragnet', 'health', 'workbook', 'crane', 'swl', 'register'],
  stories: ['XLG-50', 'XLG-51', 'XLG-52', 'XLG-53', 'XLG-54', 'XLG-55', 'XLG-56', 'XLG-57', 'XLG-58', 'XLG-59'], size: { w: 1200, h: 760 },
  load: () => import('../windows/F121Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
