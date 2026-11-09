// G45: every ALICE example guide has English and Indonesian text, and every sample path it names exists.
// Usage: node scripts/test-alice-examples.mjs
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_IDS, parseGuide } from '../src/help/guides.js';
import { glossaryGuard } from '../src/i18n/glossary.js';
import * as X from '../src/io/xer.js';
import { xerUserData } from '../src/workspace/logic/importWizard.js';
import * as E from '../src/engine/engine.js';
import { codeTypes } from '../src/workspace/logic/codeLoad.js';
import { areaDensity } from '../src/workspace/logic/areaDensity.js';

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
  checkCodeLoadPath(ok);
}

// W04: the guide names a sample whose import carries activity codes, and the Assignments window with its Load by code panel
export function checkCodeLoadPath(ok) {
  const sample = join(root, 'public/uploads/alice-examples/sample-resource-by-code.xer');
  ok(existsSync(sample), 'W04 sample file exists');
  if (!existsSync(sample)) return;
  const text = readFileSync(sample, 'latin1'), imp = X.xerToProject(text, {});
  const t = codeTypes({ ...imp.project, ext: { F16: xerUserData(X.parseXER(text), imp.meta.taskIdMap) } }).find(c => c.type === 'Trade');
  ok(t && t.values.length >= 2, 'W04 sample imports with a Trade code type holding two or more values');
  const panel = readFileSync(join(root, 'src/workspace/windows/F11Window.jsx'), 'utf8').includes('<CodeLoad ') && existsSync(join(root, 'src/workspace/windows/F11CodeLoad.jsx'));
  ok(panel, 'W04 the Assignments window mounts the Load by code panel');
  for (const lang of ['en', 'id']) {
    const md = readFileSync(join(root, 'src/help/guides', lang, 'alice-cash-resources.md'), 'utf8');
    ok(md.includes('{#code-load}') && md.includes('sample-resource-by-code.xer'), 'W04 ' + lang + ' guide has the code-load section naming the sample');
  }
  // W19: the Area density tab is mounted in Resource loading, and the guide's numbers are what the sample gives on its CPM schedule
  ok(readFileSync(join(root, 'src/workspace/windows/F14Window.jsx'), 'utf8').includes('<AreaTab ') && existsSync(join(root, 'src/workspace/windows/F14AreaTab.jsx')), 'W19 Resource loading mounts the Area density tab');
  const p = { ...imp.project, ext: { F16: xerUserData(X.parseXER(text), imp.meta.taskIdMap) } }, c = E.solveCPM(p);
  const d = areaDensity(p, { S: c.S, F: c.F }, { limit: 15 }), by = (n) => d.areas.find(r => r.area === n);
  ok(d.source === 'code' && by('North') && by('South'), 'W19 sample areas come from the Area code');
  ok(by('North').peak === 13 && by('North').peakDay === 18 && by('South').peak === 17 && by('South').peakDay === 71 && by('North').overDays === 0 && by('South').overDays === 3, 'W19 sample numbers: North 13 on day 18, South 17 on day 71, limit 15 flags South on 3 days');
  for (const lang of ['en', 'id']) {
    const md = readFileSync(join(root, 'src/help/guides', lang, 'alice-cash-resources.md'), 'utf8'), sec = md.slice(md.indexOf('{#area-density}'));
    ok(md.includes('{#area-density}') && sec.includes('sample-resource-by-code.xer') && /\b13\b/.test(sec) && /\b17\b/.test(sec) && /\b15\b/.test(sec), 'W19 ' + lang + ' guide has the area-density section with the sample numbers');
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
