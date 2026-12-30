// T-08-11 perf knobs: the ONE file the load-speed autoresearch loop edits (autoresearch-perf/program.md).
// vite.config.js imports it; nothing else does. Every knob is plain data so an experiment is a one-line change.
//
// Two editions build from the same source:
//   web    (default)          route/window-level code splitting: the entry carries the shell, the open screen loads its own chunk.
//   single (SM_SINGLE=1)      scripts/build-singlefile.mjs inlines ONE entry chunk; a lazy chunk that imports from the entry would not
//                             load from the single file, so every loader is swapped for its eager twin (same exports).
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';

export const PERF = {
  // Which loaders of LOADERS stay lazy. Each `x.lazy.js` has an `x.eager.js` twin with the same exports; a loader not listed here
  // (and every loader in the single-file build) resolves to its eager twin, i.e. back into the entry chunk.
  lazyModules: [
    'src/i18n/fontFaces.lazy.ts', // the Noto subsets for Devanagari / Bengali / Arabic / CJK (330 KB base64), after first paint (i18n/fonts.ts)
    'src/views/analysis/areas.lazy.ts', // Assurance, Forensics, Risk, Time-Cost, Reports, Projects sub-screens: one chunk per area
    'src/design/ui/segmented.lazy.js',  // the B1 SegmentedControl behind Segmented and Tabs, 5 KB gzip the first paint does not need
    'src/views/tabs.lazy.ts',           // Models, Team, Simulate, How it works, Drag Lab, Data, Validation, Dashboard tabs (React.lazy)
  ],
  // Latin UI fonts: 'self' = @font-face from the bundled CSS (no third-party request, font-display swap; QA-15),
  // 'google' = the old render-blocking Google Fonts stylesheet in index.html,
  // 'system' = no web font: the stacks fall to system-ui / Segoe UI and Consolas, which is what the four-panel mock
  // (docs/prds/four-panel-layout-mock.html) renders, since it names the two families and loads neither. Owner, 2026-10-10.
  uiFonts: 'system',
  // Self-hosted faces preloaded by index.html (uiFonts 'self'); [] = let the CSS discover them.
  preloadFonts: [],
  // Vite's modulepreload polyfill (a few hundred bytes in the entry). Chrome / Edge / Firefox / Safari 17+ preload natively.
  modulePreloadPolyfill: true,
  // Rollup manualChunks groups for the web edition: { chunkName: [path substrings] }. Empty = Rollup decides.
  manualChunks: {},
};

// Every lazy loader that exists: each `src/**/x.lazy.js` (with its `x.eager.js` twin), found on disk, so a loader is inert
// (eager) until lazyModules names it, whatever this file held when it was written.
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(d + '/' + e.name) : /\.lazy\.(js|ts)$/.test(e.name) ? [d + '/' + e.name] : []));
const srcRoot = fileURLToPath(new URL('./src', import.meta.url)).replace(/\\/g, '/');
// A split on "/src" also cuts a parent directory named src. Docker's workdir is /src/app, so that split
// turned src/i18n/x.lazy.js into src/app/src/i18n/x.lazy.js and the image build could not find the eager twin.
export function loaderId(absFile, root) {
  const file = absFile.replace(/\\/g, '/');
  const base = root.replace(/\\/g, '/').replace(/\/$/, '');
  return 'src' + file.slice(base.length);
}
export const LOADERS = walk(srcRoot).map(f => loaderId(f, srcRoot));

const here = (p) => fileURLToPath(new URL('./' + p, import.meta.url));

/** vite `resolve.alias` entries: a loader not listed in lazyModules, and every loader in the single-file edition, resolves to its eager twin. */
export function perfAliases(single) {
  return LOADERS.filter(m => single || !PERF.lazyModules.includes(m)).map(m => ({ find: new RegExp('^(?:.*[\\\\/])?' + m.split('/').pop().replace(/\./g, '\\.') + '$'), replacement: here(m.replace(/\.lazy\.(js|ts)$/, '.eager.$1')) }));
}

/** Rollup output options for the edition. */
export function perfOutput(single) {
  const groups = Object.entries(PERF.manualChunks);
  // the single file holds every module: a plain import() (React.lazy, the late strings, the command system) would otherwise stay a separate
  // chunk that a file:// or offline page cannot fetch; the x.lazy.js / x.eager.js twins cover the loaders listed above, this covers the rest
  if (single) return { inlineDynamicImports: true };
  if (!groups.length) return {};
  return { manualChunks(id) { const n = id.replace(/\\/g, '/'); for (const [name, subs] of groups) if (subs.some(s => n.includes(s))) return name; return undefined; } };
}

/** Preview server middleware: a hashed build file (`/assets/<name>-<8 char hash>.<ext>`) never changes, so a revisit can skip the revalidation
 *  round trip each of the ~150 files cost (`vite preview` sends no-cache for all of them: a warm revisit of the SP-ROAD-5 deep link at 100 ms latency
 *  went from 3.1 s to 2.0 s). index.html and the unhashed public files keep revalidating. */
export function immutableAssets(req, res, next) {
  if (/^\/assets\/[^?#]*-[A-Za-z0-9_-]{8}\.[a-z0-9]+(\?|$)/.test(req.url || '')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  next();
}
export const previewCache = { name: 'preview-cache', configurePreviewServer(server) { server.middlewares.use(immutableAssets); } };

/** index.html transform: the edition marker, and the Google Fonts links only when uiFonts is 'google'. */
export const perfHtml = (single) => ({
  name: 'perf-html',
  transformIndexHtml(html) {
    // the edition marker scripts/build-singlefile.mjs checks: only the one-entry edition can be inlined into one file
    html = html.replace('<!--sm-fonts-->', '<meta name="sm-edition" content="' + (single ? 'single' : 'web') + '" />\n  <!--sm-fonts-->');
    if (PERF.uiFonts === 'google') return html.replace('<!--sm-fonts-->', '<link rel="preconnect" href="https://fonts.googleapis.com" />\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />\n  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet" />');
    if (PERF.uiFonts === 'system') return html.replace('<!--sm-fonts-->', '');
    // 'self': the @font-face rules inline (no request before first paint) and a preload of the two faces the first screen draws
    const css = readFileSync(here('public/fonts/fonts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const pre = PERF.preloadFonts.map(f => `<link rel="preload" href="/fonts/${f}" as="font" type="font/woff2" crossorigin />`).join('\n  ');
    return html.replace('<!--sm-fonts-->', (pre ? pre + '\n  ' : '') + '<style>' + css + '</style>');
  },
});
