import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { folderLibrary } from './library.mjs';
import { modelSetup } from './modelsetup.mjs';
import { cliPty } from './cliPty.mjs';
import { cliModels } from './cliModels.mjs';
import { storageTargets } from './storagetargets.mjs';
import { recordSync } from './recordsync.mjs';
import { webViewer } from './webviewer.mjs';
import { buildInfo } from './buildinfo.mjs';
import { ALLOWED_HOSTS, DEV_HEADERS } from './allowed-hosts.mjs';
import { PERF, perfAliases, perfOutput, perfHtml, previewCache } from './perf.config.mjs';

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

// the /api prefixes server/index.mjs answers; the rest of /api (model setup, library, storage targets, web viewer, mcp) stays with the plugins above
const API_PREFIXES = ['auth', 'review-links', 'orgs', 'v1', 'triggers', 'challenge', 'ops', 'ai', 'openapi', 'licence', 'webhooks', 'tenant', 'store', 'community', 'alerts', 'feedback', 'admin'];
const apiProxy = (target) => ({
  ['^/api/(' + API_PREFIXES.join('|') + ')(/|$|\\?)']: {
    target,
    configure: (proxy) => proxy.on('error', (e, req, res) => { if (res && !res.headersSent && res.writeHead) { res.writeHead(502, { 'content-type': 'text/plain' }); res.end('accounts API not running'); } }),
  },
});

export default defineConfig({
  plugins: [react(), dropLocalData, folderLibrary, recordSync, modelSetup, cliModels, cliPty, storageTargets, webViewer, perfHtml(single), previewCache],
  resolve: { alias: perfAliases(single) },
  // T-11-02: the footer shows the deployed version and commit.
  define: { __SM_VERSION__: JSON.stringify(info.version), __SM_COMMIT__: JSON.stringify(info.commit) },
  // One entry JS chunk on purpose: scripts/build-singlefile.mjs inlines the entry named by index.html plus
  // import-free lazy chunks (the locale tables). A lazy chunk that imports from the entry would not load
  // from the single file, and splitting would not shrink that file anyway (docs/RELEASE.md, size budget).
  build: { chunkSizeWarningLimit: 800, modulePreload: { polyfill: PERF.modulePreloadPolyfill }, rollupOptions: { output: perfOutput(single) } },
  // RS-WASM.2: the engine worker imports engineApi.js, whose lazy WASM import splits the worker bundle (IIFE cannot); every worker is type: 'module'
  worker: { format: 'es' },
  // docs/roadmap/login-page.md step 2: the accounts API (server/index.mjs, `npm run api`) behind the dev server. When it is not running the
  // proxy answers 502 quietly, readAccount says 'none' and the app opens without sign-in as before.
  // allowedHosts / headers: app/allowed-hosts.mjs (the Node API checks the same list; the hardening.rs header set, no CSP so HMR works)
  server: { port: 33033, allowedHosts: ALLOWED_HOSTS, headers: DEV_HEADERS, proxy: apiProxy(process.env.SOLV_API_URL || 'http://127.0.0.1:33034') },
  preview: { port: 33033, allowedHosts: ALLOWED_HOSTS, headers: DEV_HEADERS, proxy: apiProxy(process.env.SOLV_API_URL || 'http://127.0.0.1:33034') }, // the built app reaches the same accounts API as the dev server
});
