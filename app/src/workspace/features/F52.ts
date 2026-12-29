// F52 Signals, markers, type styles and indicator tiles: one signal (value intervals with colour and icon) colours table cells, Gantt bars, markers and the
// Dashboard tiles (finish, cost, SPI, CPI, success probability, buffer); a types table gives the six DPH types a colour and a line form; View > Other lists the rest.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F52', name: 'Signals & indicators', category: 'compare',
  keywords: ['signal', 'signals', 'marker', 'markers', 'traffic light', 'indicator', 'tile', 'spi', 'cpi', 'buffer', 'success probability', 'type', 'colour', 'color', 'line form', 'view other'],
  stories: ['SP-05-27', 'SP-12-06', 'SP-05-29', 'SP-13-03', 'SP-AA-25', 'SP-11-20'],
  size: { w: 1040, h: 660 },
  load: () => import('../windows/F52Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
