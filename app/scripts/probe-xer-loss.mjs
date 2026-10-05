// IMP-001 loss report: for each .xer, import -> export (with source) and count rows per table in vs out.
// Usage: node scripts/probe-xer-loss.mjs [dir-or-file ...]   (default: the owner's P6 folder)
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import * as X from '../src/io/xer.js';
import { P6_DIR } from './fixtures.mjs';

export function xerFiles(args) {
  const out = [];
  for (const a of args.length ? args : [P6_DIR]) {
    if (!existsSync(a)) continue;
    if (statSync(a).isDirectory()) for (const f of readdirSync(a)) { if (/\.xer$/i.test(f)) out.push(a.replace(/\/?$/, '/') + f); } else out.push(a);
  }
  return out;
}
/** rows per table of the source vs the export; tables of other projects are counted separately as "other project". */
export function lossOf(text) {
  const first = X.xerToProject(text, {});
  const xer = X.projectToXER(first.project, null, { start: first.meta.day0, source: text, taskIdMap: first.meta.taskIdMap });
  const A = X.parseXER(text).tables, B = X.parseXER(xer).tables;
  const rows = {};
  for (const n of new Set([...Object.keys(A), ...Object.keys(B)])) rows[n] = [A[n] ? A[n].rows.length : 0, B[n] ? B[n].rows.length : 0];
  return { rows, xer };
}
if (process.argv[1] && process.argv[1].endsWith('probe-xer-loss.mjs')) {
  const agg = {};
  for (const f of xerFiles(process.argv.slice(2))) {
    let r; try { r = lossOf(decodeText(f)); } catch (e) { console.log('ERR', f, e.message); continue; }
    for (const [n, [a, b]] of Object.entries(r.rows)) { const g = agg[n] || (agg[n] = { files: 0, lost: 0, inRows: 0, outRows: 0 }); g.files++; g.inRows += a; g.outRows += b; if (b < a) g.lost++; }
  }
  console.table(agg);
}
function decodeText(f) { return X.decodeXERBytes(new Uint8Array(readFileSync(f))); }
