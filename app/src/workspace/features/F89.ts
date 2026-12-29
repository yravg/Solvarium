// F89 Workspace home (WS-002 sections, UI-004 tab set per tenant, WS-001 workspace address): the sections of PlanLab's workspace home each opening
// the screen that holds it, what the workspace shows (hidden screens, Health / DCMA name, Optimize, Alerts) and the subdomain field.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F89', name: 'Workspace home', category: 'workspace',
  keywords: ['workspace', 'home', 'tenant', 'sections', 'hide', 'tabs', 'subdomain', 'address', 'dcma', 'health checks', 'alerts', 'optimize', 'bookmarks', 'fragnets', 'templates', 'wiki', 'tasks'],
  stories: ['WS-002', 'UI-004', 'WS-001'], size: { w: 860, h: 640 },
  load: () => import('../windows/F89Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
