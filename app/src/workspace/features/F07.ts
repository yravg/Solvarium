// F07 Gantt view: the control window of the Gantt surface (lower panes with legend and y-axis, bar legend and per-project palette, time scale,
// link display and filters, assignment rows, splitter fit). The drawing is the Gantt tab itself (views/GanttTab.jsx, state/ganttView.js).
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F07', name: 'SolvaGantt · Gantt view', category: 'compare',
  keywords: ['gantt', 'panes', 'legend', 'palette', 'time scale', 'zoom', 'links', 'driving', 'beam', 'assignment rows', 'splitter', 'cursor', 'histogram', 'EVA', 'materials'],
  stories: ['SP-11-01', 'SP-11-02', 'SP-11-03', 'SP-11-05', 'SP-11-06', 'SP-17-25', 'SP-17-30'],
  size: { w: 940, h: 640 },
  load: () => import('../windows/F07Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
