// F181 Project folders: the shelf of Projects home (projects/FolderLibrary.jsx) as a window, so it floats, docks or tabs beside the schedule.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F181', name: 'Project folders', category: 'exchange',
  keywords: ['project folders', 'files', 'library', 'xer', 'open file', 'recent files', 'folder proyek', 'berkas'],
  size: { w: 1040, h: 640 },
  load: () => import('../windows/F181Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
