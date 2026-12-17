import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F215',
  name: 'AI & Agents Hub',
  category: 'automation',
  keywords: ['ai', 'agents', 'hub', 'models', 'ollama', 'hermes', 'claude', 'openai', 'gemini', 'mcp', 'permissions', 'skills', 'skedy', 'providers'],
  stories: ['AHR-01', 'AHR-02', 'AHR-03', 'AHR-04', 'AHR-05', 'AHR-06', 'AHR-07', 'AHR-08', 'AHR-09', 'AHR-10'],
  size: { w: 1080, h: 700 },
  minRole: 'viewer',
  load: () => import('../windows/F215Window.jsx'),
});
