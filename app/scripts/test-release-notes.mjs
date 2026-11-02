// One note per release: app/release-notes/v<version>.md. The version people run always has its note, so a release cannot ship without one.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { allReleases, parseChangelog, newestFirst } from '../src/help/releases.js';
import { NOTES, readNotes, draft } from './release-note.mjs';

let bad = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) bad++; };
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).version;
const notes = readNotes();

ok(fs.readFileSync(path.join(APP, 'src/analysis/reports/pack.js'), 'utf8').includes(`VERSION = 'Solvarium ${version}'`), 'the report footer names the same version');
ok(notes.length > 0 && notes[0].version === version, 'the newest note is package.json version ' + version + ' (' + (notes[0] && notes[0].version) + ')');
for (const f of fs.readdirSync(NOTES)) {
  const [r] = parseChangelog(fs.readFileSync(path.join(NOTES, f), 'utf8'));
  ok(r && f === 'v' + r.version + '.md', f + ': the heading names the same version');
  ok(r && /^\d{4}-\d{2}-\d{2}$/.test(r.date || ''), f + ': has a date');
  ok(r && r.sections.flatMap(s => s.items).every(t => /^\*\*[^*]+\*\* \S/.test(t)), f + ': every change is a bold headline and a sentence');
}
ok(newestFirst([{ version: '1.2.0' }, { version: '1.10.0' }, { version: '1.9.1' }]).map(r => r.version).join() === '1.10.0,1.9.1,1.2.0', 'versions sort as numbers');
const all = allReleases(['## 2.0.0 — 2026-01-02\n\n- **A.** b', '## 2.1.0 — 2026-02-02\n\n- **C.** d'], '## Unreleased\n\n- x\n\n## 2.0.0 — 2026-01-01\n\n- old\n\n## 1.0.0 — 2025-01-01\n\n- older');
ok(all.map(r => r.version).join() === '2.1.0,2.0.0,1.0.0' && all[1].date === '2026-01-02', 'notes first, the changelog fills older releases, Unreleased stays out');
const d = draft('9.0.0', '2026-12-01', '2026-11-01', [{ date: '2026-11-02', entries: [{ title: 'T', summary: 'S.', status: 'new' }, { title: 'Later', summary: 'S.', status: 'soon' }] }, { date: '2026-01-01', entries: [{ title: 'Old', summary: 'S.', status: 'new' }] }]);
ok(d === '## 9.0.0 — 2026-12-01\n\n- **T.** S.\n', 'a draft takes shipped What\'s new entries since the last note');
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
