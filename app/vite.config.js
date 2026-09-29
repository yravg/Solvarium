import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { folderLibrary } from './library.mjs';
import { modelSetup } from './modelsetup.mjs';
import { buildInfo } from './buildinfo.mjs';

const info = buildInfo();

// public/data/ holds local client schedules (gitignored). The dev server serves
// them; production builds drop them so dist/ never carries client data.
const dropLocalData = {
  name: 'drop-local-data',
  apply: 'build',
  closeBundle() { rmSync(fileURLToPath(new URL('./dist/data', import.meta.url)), { recursive: true, force: true }); },
};

export default defineConfig({
  plugins: [react(), dropLocalData, folderLibrary, modelSetup],
  // T-11-02: the footer shows the deployed version and commit.
  define: { __SM_VERSION__: JSON.stringify(info.version), __SM_COMMIT__: JSON.stringify(info.commit) },
  // One JS chunk on purpose: scripts/build-singlefile.mjs inlines exactly one
  // .js file, so code-splitting would break the single-file build.
  build: { chunkSizeWarningLimit: 800 },
  server: { port: 33033 },
  preview: { port: 33033 },
});
