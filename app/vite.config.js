import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { folderLibrary } from './library.mjs';
import { modelSetup } from './modelsetup.mjs';
import { storageTargets } from './storagetargets.mjs';
import { webViewer } from './webviewer.mjs';
import { buildInfo } from './buildinfo.mjs';
import { PERF, perfAliases, perfOutput, perfHtml } from './perf.config.mjs';

const info = buildInfo();
// T-08-11: SM_SINGLE=1 builds the one-entry edition scripts/build-singlefile.mjs inlines; the default is the code-split web edition.
const single = process.env.SM_SINGLE === '1';

// public/data/ holds local client schedules (gitignored). The dev server serves
// them; production builds drop them so dist/ never carries client data.
const dropLocalData = {
  name: 'drop-local-data',
  apply: 'build',
  closeBundle() { rmSync(fileURLToPath(new URL('./dist/data', import.meta.url)), { recursive: true, force: true }); },
};

export default defineConfig({
  plugins: [react(), dropLocalData, folderLibrary, modelSetup, storageTargets, webViewer, perfHtml(single)],
  resolve: { alias: perfAliases(single) },
  // T-11-02: the footer shows the deployed version and commit.
  define: { __SM_VERSION__: JSON.stringify(info.version), __SM_COMMIT__: JSON.stringify(info.commit) },
  // One entry JS chunk on purpose: scripts/build-singlefile.mjs inlines the entry named by index.html plus
  // import-free lazy chunks (the locale tables). A lazy chunk that imports from the entry would not load
  // from the single file, and splitting would not shrink that file anyway (docs/RELEASE.md, size budget).
  build: { chunkSizeWarningLimit: 800, modulePreload: { polyfill: PERF.modulePreloadPolyfill }, rollupOptions: { output: perfOutput(single) } },
  // RS-WASM.2: the engine worker imports engineApi.js, whose lazy WASM import splits the worker bundle (IIFE cannot); every worker is type: 'module'
  worker: { format: 'es' },
  server: { port: 33033 },
  preview: { port: 33033 },
});
