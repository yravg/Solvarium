// T-08-11 perf knobs: the ONE file the load-speed autoresearch loop edits (autoresearch-perf/program.md).
// vite.config.js imports it; nothing else does. Every knob is plain data so an experiment is a one-line change.
//
// Two editions build from the same source:
//   web    (default)          route/window-level code splitting: the entry carries the shell, the open screen loads its own chunk.
//   single (SM_SINGLE=1)      scripts/build-singlefile.mjs inlines ONE entry chunk; a lazy chunk that imports from the entry would not
//                             load from the single file, so every `lazyModules` loader is swapped for its eager twin (same exports).
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

export const PERF = {
  // Loader modules that hold dynamic import()s of whole screen groups. Each `x.lazy.js` has an `x.eager.js` twin with the same
  // exports; the single-file build aliases the lazy one to the eager one. Remove an entry to put that group back into the entry chunk.
  lazyModules: [],
  // The Noto subsets for Devanagari / Bengali / Arabic / CJK (330 KB of base64) load after first paint, only when the
  // document holds such a character or the locale needs them (i18n/fonts.js). false = register them at start (before T-08-11).
  lazyScriptFonts: false,
  // Latin UI fonts: 'self' = @font-face from the bundled CSS (no third-party request, font-display swap; QA-15),
  // 'google' = the old render-blocking Google Fonts stylesheet in index.html.
  uiFonts: 'google',
  // Self-hosted faces preloaded by index.html (uiFonts 'self'); [] = let the CSS discover them.
  preloadFonts: [],
  // Vite's modulepreload polyfill (a few hundred bytes in the entry). Chrome / Edge / Firefox / Safari 17+ preload natively.
  modulePreloadPolyfill: true,
  // Rollup manualChunks groups for the web edition: { chunkName: [path substrings] }. Empty = Rollup decides.
  manualChunks: {},
};

// Every lazy loader that exists (a `.lazy.js` with an `.eager.js` twin). lazyModules picks which of them stay lazy.
export const LOADERS = [];

const here = (p) => fileURLToPath(new URL('./' + p, import.meta.url));

/** vite `resolve.alias` entries: a loader not listed in lazyModules, and every loader in the single-file edition, resolves to its eager twin. */
export function perfAliases(single) {
  return LOADERS.filter(m => single || !PERF.lazyModules.includes(m)).map(m => ({ find: new RegExp(m.split('/').pop().replace(/\./g, '\\.') + '$'), replacement: here(m.replace('.lazy.js', '.eager.js')) }));
}

/** Rollup output options for the edition. */
export function perfOutput(single) {
  const groups = Object.entries(PERF.manualChunks);
  if (single || !groups.length) return {};
  return { manualChunks(id) { const n = id.replace(/\\/g, '/'); for (const [name, subs] of groups) if (subs.some(s => n.includes(s))) return name; return undefined; } };
}

/** index.html transform: the Google Fonts links stay only when uiFonts is 'google'. */
export const perfHtml = {
  name: 'perf-html',
  transformIndexHtml(html) {
    if (PERF.uiFonts === 'google') return html.replace('<!--sm-fonts-->', '<link rel="preconnect" href="https://fonts.googleapis.com" />\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous" />\n  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Space+Grotesk:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet" />');
    // 'self': the @font-face rules inline (no request before first paint) and a preload of the two faces the first screen draws
    const css = readFileSync(here('public/fonts/fonts.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').trim();
    const pre = PERF.preloadFonts.map(f => `<link rel="preload" href="/fonts/${f}" as="font" type="font/woff2" crossorigin />`).join('\n  ');
    return html.replace('<!--sm-fonts-->', (pre ? pre + '\n  ' : '') + '<style>' + css + '</style>');
  },
};
