import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F08 Acceptance suite runner and golden datasets: the register of acceptance tests, the golden Spider set scored against independent dates, the success metrics and the requirement coverage.
const descriptor: FeatureDescriptorInput = {
  id: 'F08', name: 'Acceptance suite runner & golden datasets (Test & compare)', category: 'help',
  keywords: ['acceptance', 'test', 'golden', 'dataset', 'house a', 'sw001', 'finmat', 'j30', 'j12051', 'self-test', 'dcma', 'parity', 'requirements', 'success metrics', 'licence'],
  stories: ['SP-00-02', 'SP-20-38', 'SP-19-05', 'SP-01-12', 'SP-AE-02', 'SP-18-35', 'SP-20-01', 'SP-20-02', 'SP-20-03', 'SP-20-06', 'SP-20-47'],
  size: { w: 1100, h: 700 }, minRole: 'viewer',
  load: () => import('../windows/F08Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
