// F171 Extensions (PLG-012, PRD 6.12): the Installed list, install from a .solx file and the Solvarium catalogue, with the consent dialog.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F171', name: 'Extensions: installed list, install from file or the Solvarium catalogue, permissions before install', category: 'workspace',
  keywords: ['extensions', 'extension', 'store', 'plugin', 'add-in', 'install', 'solx', 'pack', 'ekstensi', 'pasang'],
  stories: ['PLG-012'], size: { w: 860, h: 620 },
  load: () => import('../windows/F171Window.jsx'),
});
