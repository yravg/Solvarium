// Home tab step 5 (docs/roadmap/home-tab.md; PRD HOM-020 to 027, HOM-073, HOM-080; boards HM02, HM03): the pure core
// workspace/logic/homeDrop.js, the vendored B1 Dropzone (app/vendor/yravg-b1/components/dropzone.t1.jsx), its strings in every language,
// and the wiring (HomeDrop imports through importFile, the global drop overlay stays off on Home only).
// Usage: node scripts/test-home-drop.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as D from '../src/workspace/logic/homeDrop.js';
import { guardUpload, MAX_UPLOAD_BYTES } from '../src/io/uploadGuard.js';
import home from '../src/i18n/ws/home.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : ' :: got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));
const read = (p) => readFileSync(fileURLToPath(new URL('../' + p, import.meta.url)), 'utf8');

// ---- HOM-021: every extension the importer reads, .sprj included; nothing it refuses
eq(D.ACCEPT, ['.xer', '.xlsx', '.xlsm', '.json', '.xml', '.p6xml', '.sprj', '.sm', '.txt', '.csv'], 'accept list = the guard signature table, in its order');
ok(D.ACCEPT.includes('.sprj'), 'HOM-021: .sprj is accepted (the accept lists of today leave it out)');
ok(!D.ACCEPT.includes('.mpp') && !D.ACCEPT.includes('.pdf'), '.mpp and .pdf are not offered (the guard refuses them)');
eq(D.ACCEPT.filter(e => /cannot open/.test(guardUpload(new Uint8Array([0x41]), 'x' + e) || '')), [], 'the guard has a reader for every accepted extension (none answers "cannot open")');
ok(/cannot open/.test(guardUpload(new Uint8Array([0x41]), 'x.pdf') || ''), 'control: the guard does say "cannot open" for .pdf');
eq(D.MAX_BYTES, MAX_UPLOAD_BYTES, 'maxSize is the guard limit');
eq(D.MAX_BYTES, 52428800, '50 MB = 50 x 1024 x 1024 = 52 428 800 bytes');

// ---- HOM-025: several files, the first is imported and the page says how many were left out
eq(D.dropNote(0), null, 'no file: no note');
eq(D.dropNote(1), null, 'one file: no note');
eq(D.dropNote(2), { key: 'ws.home.dz_left_1', vals: { n: 1 } }, 'two files: one left out (singular)');
eq(D.dropNote(3), { key: 'ws.home.dz_left_n', vals: { n: 2 } }, 'three files: two left out');
eq(D.dropNote('x'), null, 'a bad count gives no note');
eq(home.en['ws.home.dz_left_n'].replace('{n}', '2'), '2 other files were not imported. Drop one file at a time.', 'HOM-025 sentence, as the PRD writes it');
eq([0, 1, 2, 3].map(D.takes), [true, false, false, false], 'first-of-many: only the first upload (index 0) of a batch imports');

// ---- the Dropzone's own text goes through tr: the guard messages on a refused row, ws.home.dz_* for the rest
eq(D.dzText('too_large', { size: 60 * 1048576 }), { key: 'import.guard_too_big', vals: { mb: '60.0', max: 50 } }, 'an oversize row shows the guard message (60 MB file)');
eq(D.dzText('unsupported', { ext: 'pdf' }), { key: 'parity.import_unsupported', vals: { ext: '.pdf' } }, 'a wrong type row shows the guard message');
eq(D.dzText('release', { n: 1 }), { key: 'ws.home.dz_release_1', vals: { n: 1 } }, 'release, one file');
eq(D.dzText('release', { n: 4 }), { key: 'ws.home.dz_release_n', vals: { n: 4 } }, 'release, four files');
eq(D.dzText('uploaded', { n: 1 }).key, 'ws.home.dz_uploaded_1', 'one file read');
eq(D.dzText('drop').key, 'ws.home.dz_drop', 'a plain key maps to ws.home.dz_<key>');
eq(D.dzText('nonsense'), null, 'an unknown key falls back to the vendored English');
const missing = D.DZ_KEYS.flatMap(k => ['en', 'id'].filter(l => !home[l]['ws.home.dz_' + k]).map(l => l + ':' + k));
eq(missing, [], 'every Dropzone key has a string in every language');
eq(['hint', 'left_1', 'left_n', 'one_at_a_time', 'region', 'release_1', 'release_n', 'uploaded_1', 'uploaded_n'].flatMap(k => ['en', 'id'].filter(l => !home[l]['ws.home.dz_' + k]).map(l => l + ':' + k)), [], 'the Home-only Dropzone strings exist in every language');

// ---- the vendored piece: copied, converted for React 18, names its source
const dz = read('vendor/yravg-b1/components/dropzone.t1.jsx');
ok(/src\/own\/components\/dropzone\.t1\.tsx/.test(dz) && /a86681b5de28c47e14abcb3d55d4caaa3d671593/.test(dz), 'the vendored file names its source path and commit');
ok(/export function Dropzone\(/.test(dz) && /ui-dzc__area/.test(dz) && /ui-dzc__bar/.test(dz), 'it is the B1 Dropzone (same component, same classes)');
ok(!/precedence="|<style href="/.test(dz), 'React 19 <style href precedence> is replaced (React 18 does not hoist it)');
ok(!/\buse\(|: React\.|type DragEvent|: string\b/.test(dz), 'no TypeScript and no React 19-only API left');
ok(/import \{ useCss \} from "\.\.\/_shared\.tsx"/.test(dz), 'the CSS is injected once with the shared useCss');
ok(/prefers-reduced-motion: reduce/.test(dz), 'HOM-073: the vendored CSS turns off animation under reduced motion');
ok(/`components\/dropzone\.t1\.jsx`/.test(read('vendor/yravg-b1/README.md')), 'the vendor README lists the file');

// ---- the view: one import path, the overlay rule, the mount
const view = read('src/views/HomeDrop.jsx');
ok(/app\.importFile\(file, \{ preview: true \}\)/.test(view), 'HOM-021: HomeDrop imports through importFile(file, { preview: true })');
ok(!/readSchedule|arrayBuffer|FileReader/.test(view), 'no new reader in the view');
ok(/accept=\{D\.ACCEPT\}/.test(view) && /maxSize=\{D\.MAX_BYTES\}/.test(view), 'HOM-027: accept and maxSize come from the guard');
ok(/<HomeDrop app=\{app\} v=\{v\} \/>/.test(read('src/views/HomeTab.jsx')), 'HomeTab mounts HomeDrop');
ok(/v\.dropOver && st\.tab !== 'home'|v\.dropOver && this\.state\.tab !== 'home'/.test(read('src/App.jsx')), 'HOM-020: the global drop overlay does not show on Home');
const css = read('src/views/home-page.css');
ok(/max-width: 1099px\)[^}]*\.home-drop \.ui-dzc/.test(css.replace(/\n/g, ' ')), 'HOM-080: no Dropzone below 1100 px');
ok(/prefers-reduced-motion: reduce/.test(css), 'HOM-073: the Home highlight does not animate under reduced motion');
ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), 'home-page.css holds no hex colour (tokens only)');
ok(/\.sprj/.test(read('src/views/Header.jsx')) && /\.sprj/.test(read('src/projects/ProjectsTab.jsx')), 'HOM-021: the Open file pickers accept .sprj too');

console.log(fails ? `test-home-drop: ${fails} FAILED` : 'test-home-drop: all passed');
process.exit(fails ? 1 : 0);
