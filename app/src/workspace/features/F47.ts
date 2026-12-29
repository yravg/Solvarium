import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

// F47 Report templates, period grids, print preview & page setup: the report designer (object, fields, grouping, totals, period grid), the 2D pivot with XLSX / CSV,
// schedule statistics and the resource overload report, the print preview (A4 / A3 / A1 / Letter, margins, fit to N pages, header / footer, repeated header row and
// time scale) on the geometry of the SVG export, and the report / variance / EVA / print templates stored with the project. Ctrl+P: the stories name it, nothing else uses it.
const descriptor: FeatureDescriptorInput = {
  id: 'F47', name: 'SolvaReport · Report templates, period grids, print preview & page setup', category: 'compare',
  keywords: ['report', 'template', 'print', 'preview', 'page setup', 'a4', 'a3', 'a1', 'margins', 'period', 'week', 'month', 'pivot', '2d', 'statistics', 'overload', 'xlsx', 'csv', 'svg', 'variance', 'eva', 'header', 'footer', 'recipient'],
  hotkey: 'Ctrl+P',
  stories: ['SP-11-17', 'SP-11-18', 'SP-11-07', 'SP-AA-03', 'SP-AA-23', 'SP-05-32', 'SP-AB-13'],
  size: { w: 1100, h: 760 }, minRole: 'viewer',
  load: () => import('../windows/F47Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
