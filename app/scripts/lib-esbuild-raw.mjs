// esbuild plugin for the test harnesses that bundle app views: `import X from './file?raw'` gives the file's text, as Vite does.
// The views reach the extension frame (ExtFrame.jsx imports plugins/sdk/sol.js?raw) through lazy imports esbuild still follows.
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
export const rawPlugin = {
  name: 'raw',
  setup(b) {
    b.onResolve({ filter: /\?raw$/ }, (a) => ({ path: resolve(dirname(a.importer), a.path.replace(/\?raw$/, '')), namespace: 'raw' }));
    b.onLoad({ filter: /.*/, namespace: 'raw' }, (a) => ({ contents: readFileSync(a.path, 'utf8'), loader: 'text' }));
  },
};
