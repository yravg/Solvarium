import { defineFeature } from '../registry.js'; // F202 Files (HOD-021): the granted folders of this computer, opened in the Home work pane

export default defineFeature({
  id: 'F202', name: 'Files', category: 'workspace',
  keywords: ['files', 'folder', 'folders', 'granted', 'browse', 'local', 'berkas', 'folder'],
  stories: ['HOD-021'], size: { w: 720, h: 640 }, minRole: 'viewer',
  load: () => import('../windows/F202Window.jsx'),
});
