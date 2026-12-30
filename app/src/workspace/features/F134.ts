// F134 Report standards (Solvarium report standard XLG-140..158): the DPR core, the DSV / HLV / PLV profile blocks, MOM and POB on synthetic samples, file naming and revisions.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F134', name: 'Report standards', category: 'control',
  keywords: ['dpr', 'report standard', 'cut-off', 'time log', 'dive log', 'lift register', 'pipelay', 'mom', 'pob', 'revision', 'sign-off', 'standar laporan'],
  stories: ['XLG-140', 'XLG-141', 'XLG-142', 'XLG-143', 'XLG-144', 'XLG-145', 'XLG-146', 'XLG-147', 'XLG-148', 'XLG-149', 'XLG-150', 'XLG-151', 'XLG-152', 'XLG-153', 'XLG-154', 'XLG-155', 'XLG-156', 'XLG-157', 'XLG-158'], size: { w: 1080, h: 720 },
  load: () => import('../windows/F134Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
