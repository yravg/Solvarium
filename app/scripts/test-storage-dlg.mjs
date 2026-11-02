// Projects and documents (Spider's Add a new storage window): a storage's Path to files joins the Project folders list,
// the server's folder dialog and folder list answer only this computer, and rows are grouped by file type.
// Usage: node scripts/test-storage-dlg.mjs
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { addLibraryFolder, libraryFolders, folderLibrary } from '../library.mjs';
import { projectCat, samePath } from '../src/projects/libraryCats.js';

let fails = 0;
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + msg + (ok ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b))); };

// file type of a saved project = the import kind its creator stamped
eq(['XER import', 'P6XML import', 'XLSX import', 'CSV import', 'SPJ import', 'SM import', 'MSPXML import', 'Construction', '', undefined].map(i => projectCat({ industry: i })),
  ['p6', 'p6', 'excel', 'excel', 'spider', 'psplib', 'other', 'other', 'other', 'other'], 'projectCat by import kind');
eq([samePath('C:\\A\\B\\', 'c:/a/b'), samePath('C:\\A\\B', 'C:\\A\\BC'), samePath('', ''), samePath('C:\\A', null)], [true, false, false, false], 'samePath ignores slashes, case, trailing slash');

// addLibraryFolder writes the config next to the existing folders and keeps other keys
const tmp = mkdtempSync(path.join(tmpdir(), 'storage-dlg-'));
const cfg = path.join(tmp, 'library.local.json'), a = path.join(tmp, 'FinMat.003 User A'), b = path.join(tmp, 'FinMat.004 User B');
mkdirSync(a); mkdirSync(b); writeFileSync(path.join(tmp, 'plain.txt'), 'x');
writeFileSync(cfg, JSON.stringify({ folders: [a], other: 1 }));
const envBefore = process.env.SCHEDMATE_LIBRARY_DIR;
delete process.env.SCHEDMATE_LIBRARY_DIR;
try {
  eq(addLibraryFolder(b, cfg), { dir: path.resolve(b) }, 'a new folder is added');
  eq(JSON.parse(readFileSync(cfg, 'utf8')), { folders: [path.resolve(a), path.resolve(b)], other: 1 }, 'config keeps its keys, folders appended');
  eq(addLibraryFolder('"' + b + '"', cfg), { dir: path.resolve(b) }, 'same folder in quotes: no duplicate');
  // the other-case spelling names the same folder only where the file system ignores case (Windows, default macOS); on Linux it is another, missing folder
  if (existsSync(b.toUpperCase())) eq(addLibraryFolder('"' + b.toUpperCase() + '"', cfg), { dir: path.resolve(b) }, 'same folder in other case: no duplicate');
  else eq(addLibraryFolder(b.toUpperCase(), cfg), { error: 'missing' }, 'case-sensitive file system: the other-case path is another folder, refused as missing');
  eq(libraryFolders(cfg).length, 2, 'still two folders');
  eq(addLibraryFolder('relative\\dir', cfg), { error: 'path' }, 'relative path refused');
  eq(addLibraryFolder(path.join(tmp, 'nope'), cfg), { error: 'missing' }, 'missing folder refused');
  eq(addLibraryFolder(path.join(tmp, 'plain.txt'), cfg), { error: 'missing' }, 'a file is not a folder');
  process.env.SCHEDMATE_LIBRARY_DIR = tmp;
  eq(addLibraryFolder(b, cfg), { error: 'fixed' }, 'a mounted library (deploy) cannot be changed');
} finally {
  if (envBefore === undefined) delete process.env.SCHEDMATE_LIBRARY_DIR; else process.env.SCHEDMATE_LIBRARY_DIR = envBefore;
  rmSync(tmp, { recursive: true, force: true });
}

// the middleware: POST only, this computer only (no dialog opens: both are refused before it)
let mw; folderLibrary.configureServer({ middlewares: { use: (fn) => { mw = fn; } } });
const call = (method, addr, url) => new Promise((done) => {
  const req = { method, url, headers: {}, socket: { remoteAddress: addr }, on() {} };
  const res = { statusCode: 200, setHeader() {}, end: (body) => done({ code: res.statusCode, body }) };
  mw(req, res, () => done({ code: 'next' }));
});
eq((await call('GET', '127.0.0.1', '/api/library/pick')).code, 405, 'GET pick refused');
eq((await call('POST', '10.0.0.5', '/api/library/pick')).code, 403, 'pick from another computer refused');
eq((await call('POST', '172.18.0.3', '/api/library/folders')).code, 403, 'folder add from another computer (a proxy) refused');
eq((await call('GET', '127.0.0.1', '/other')).code, 'next', 'other paths pass through');

console.log(fails ? fails + ' failed' : 'all ok');
process.exit(fails ? 1 : 0);
