// parseErrors(root) -> { files, errors: [{ file, message }] }: every .js / .jsx / .mjs under root through esbuild's parser.
// One buildSync per extension over all files (bundle off, nothing written): esbuild parses them in parallel, far faster than a transformSync per file.
import { readdirSync } from 'fs';
import { join } from 'path';
import { buildSync } from 'esbuild';

const EXT = /\.(js|jsx|mjs)$/;
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (EXT.test(e.name)) out.push(p);
  }
  return out;
};

const LOADER = { js: 'jsx', jsx: 'jsx', mjs: 'js' }; // the app writes JSX in .js files too, as Vite does here

export function parseErrors(root) {
  const files = walk(root), errors = [];
  for (const ext of Object.keys(LOADER)) { // one build per extension: foo.js and foo.jsx would share an output path
    const entryPoints = files.filter(f => f.endsWith('.' + ext));
    if (!entryPoints.length) continue;
    try { buildSync({ entryPoints, bundle: false, write: false, outdir: join(root, '.parse-gate-out'), outbase: root, loader: { ['.' + ext]: LOADER[ext] }, logLevel: 'silent' }); }
    catch (e) {
      const found = (e.errors || []).map(x => ({ file: x.location ? join(process.cwd(), x.location.file) : root, message: x.text + (x.location ? ' (line ' + x.location.line + ')' : '') }));
      errors.push(...(found.length ? found : [{ file: root, message: String(e.message) }]));
    }
  }
  return { files: files.length, errors };
}
