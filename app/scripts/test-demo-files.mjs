// Demos folders (owner ask 2026-11-02): every listed P6 / Spider demo file ships with the app, opens through the importer, and opens as Admin with no password.
// Usage: node scripts/test-demo-files.mjs
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEMO_FOLDERS, demoFileUrl } from '../src/projects/demoFiles.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { isSprj, sprjAccess } from '../src/io/sprj.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const DIR = fileURLToPath(new URL('../public/uploads/demo-files/', import.meta.url));

ok(DEMO_FOLDERS.map(f => f.name).join('|') === 'Primavera P6 24.12|Primavera P6 25.12|Spider Project', 'three folders, in order');
ok(demoFileUrl('p6-25.12', 'a b.xer') === '/uploads/demo-files/p6-25.12/a%20b.xer', 'file names are URL-encoded');
for (const folder of DEMO_FOLDERS) {
  const onDisk = readdirSync(join(DIR, folder.id)).sort();
  ok(JSON.stringify(onDisk) === JSON.stringify(folder.files.map(f => f[0]).sort()), folder.name + ': list equals the folder (' + onDisk.length + ' files)');
  let opened = 0;
  const locked = [], bad = [];
  for (const [name, size] of folder.files) {
    const path = join(DIR, folder.id, name);
    if (statSync(path).size !== size) bad.push(name + ': size');
    const buf = readFileSync(path);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), bytes = new Uint8Array(ab);
    // Spider stores local paths: only the vendor's own and the scrubbed folders may remain
    if (name.endsWith('.sprj')) for (const m of buf.toString('latin1').matchAll(/Users[\\/]([^\\/]+)[\\/][^\0]*?Spider Project[\\/]([^\\/\0]+)/g)) if (m[1] !== 'Vladimir' && !(m[1] === 'Spider Demo User' && /^(Dem|Demo Projects)$/.test(m[2]))) bad.push(name + ': local path ' + m[1] + ' / ' + m[2]);
    const access = isSprj(bytes) ? sprjAccess(bytes) : null;
    if (access && !access.users.some(u => u.login === 'Admin' && !u.password && !u.hash)) locked.push(name); // DemoFolders opens as Admin
    try {
      const r = await readSchedule(ab, name, {});
      if (r.project && r.project.activities && r.project.activities.length) opened++; else bad.push(name + ': no activities');
    } catch (e) { bad.push(name + ': ' + e.message); }
  }
  ok(!bad.length, folder.name + ': ' + opened + ' of ' + folder.files.length + ' open with activities' + (bad.length ? ' | ' + bad.join(' | ') : ''));
  ok(!locked.length, folder.name + ': every Spider login opens as Admin with no password' + (locked.length ? ' | ' + locked.join(', ') : ''));
}
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
