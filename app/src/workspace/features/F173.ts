// F173 Agents and MCP (PLG-051 / PLG-052, PRD 6.14): MCP connections of outside agents (create with a token shown once, scope, last used, Revoke),
// "Allow in this tab" for the relay, and the agent tools of the installed extensions. Logic: plugins/mcp.js, plugins/mcpRelay.js, app/mcpserver.mjs.
import { defineFeature } from '../registry.js';
import type { FeatureDescriptor, FeatureDescriptorInput } from './featureTypes.ts';

const descriptor: FeatureDescriptorInput = {
  id: 'F173', name: 'Agents and MCP', category: 'automation',
  keywords: ['mcp', 'agent', 'agents', 'claude code', 'cursor', 'connection', 'token', 'tools', 'agen', 'koneksi'],
  stories: ['PLG-051', 'PLG-052'], size: { w: 820, h: 620 },
  load: () => import('../windows/F173Window.tsx'),
};

export default defineFeature(descriptor) as FeatureDescriptor;
