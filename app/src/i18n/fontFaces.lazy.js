// T-08-11: the Noto script subsets (fonts.gen.js, ~330 KB of base64) as their own chunk, fetched after first paint.
// perf.config.mjs decides whether this loader or fontFaces.eager.js (same export, bundled into the entry) is used.
export const loadFaces = () => import('./fonts.gen.js').then(m => m.default);
