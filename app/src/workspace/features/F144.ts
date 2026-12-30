// F144 Solvarium for Excel (XLG-231, design board 1): Excel's chrome with the three add-in ribbon tabs (Solvarium, Solvarium Field,
// Solvarium Contract); every command opens its feature's window as a task pane, a dialog or a sheet tab (xlhost/ribbon.js).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F144', name: 'Solvarium for Excel: the add-in ribbon over the linked workbook, every command in a task pane, dialog or sheet', category: 'compare',
  keywords: ['excel', 'add-in', 'addin', 'ribbon', 'office', 'workbook', 'task pane', 'xlsm', 'pita', 'solvarium for excel'],
  stories: ['XLG-231', 'XLG-232'], size: { w: 1280, h: 800 },
  load: () => import('../windows/F144Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
