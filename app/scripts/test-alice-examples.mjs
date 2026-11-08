// G45: every ALICE example guide has English and Indonesian text, and every sample path it names exists.
// Usage: node scripts/test-alice-examples.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_IDS, parseGuide } from '../src/help/guides.js';
import { glossaryGuard } from '../src/i18n/glossary.js';

export const ALICE_GUIDE_IDS = [
  'alice-rates',
  'alice-acceleration',
  'alice-import-quality',
  'alice-overtime',
  'alice-export',
  'alice-cash-resources',
  'alice-use-cases',
];

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

export function checkAliceExamples(ok) {
  const sources = readFileSync(join(root, 'src/help/guideSources.js'), 'utf8');
  for (const id of ALICE_GUIDE_IDS) {
    ok(GUIDE_IDS.includes(id), id + ' is registered in GUIDE_IDS');
    const enP = join(root, 'src/help/guides/en', id + '.md');
    const idP = join(root, 'src/help/guides/id', id + '.md');
    const both = existsSync(enP) && existsSync(idP);
    ok(both, id + ' has English and Indonesian text');
    ok((sources.split("'" + id + "'").length - 1) >= 2, 'guideSources.js registers ' + id + ' for en and id');
    if (!both) continue;
    const enMd = readFileSync(enP, 'utf8');
    const idMd = readFileSync(idP, 'utf8');
    const en = parseGuide(id, enMd);
    const idg = parseGuide(id, idMd);
    ok(en.title !== id && en.sections.length >= 3 && en.sections.every(s => s.body) && idg.title !== id && idg.sections.every(s => s.body), id + ' has a title and at least three filled sections in both languages');
    ok(idg.sections.map(s => s.id).join() === en.sections.map(s => s.id).join(), id + ' Indonesian section anchors match English');
    const g = glossaryGuard(enMd, idMd, []);
    ok(g.ok, id + ' keeps glossary terms' + (g.ok ? '' : ': ' + g.missing.join('/')));
    for (const md of [enMd, idMd]) {
      for (const p of md.match(/\/uploads\/[A-Za-z0-9_./-]+/g) || []) {
        ok(existsSync(join(root, 'public', p.slice(1))), id + ' sample exists: ' + p);
      }
    }
  }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  let fails = 0;
  const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
  console.log('alice example guides (G45)');
  checkAliceExamples(ok);
  if (fails) { console.log('\n' + fails + ' failed'); process.exit(1); }
  console.log('\nalice example guides ok');
}
