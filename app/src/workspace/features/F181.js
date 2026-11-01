// F181 Project folders: the shelf of Projects home (projects/FolderLibrary.jsx) as a window, so it floats, docks or tabs beside the schedule.
import { defineFeature } from '../registry.js';

export default defineFeature({
  id: 'F181', name: 'Project folders', category: 'exchange',
  keywords: ['project folders', 'files', 'library', 'xer', 'open file', 'recent files', 'folder proyek', 'berkas'],
  size: { w: 1040, h: 640 },
  load: () => import('../windows/F181Window.jsx'),
});
