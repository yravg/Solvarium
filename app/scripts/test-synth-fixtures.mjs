// Synthetic client fixtures (T-08-03, D6): the generator writes .xer and .xlsx files that import, solve and
// round-trip, the same seed gives the same bytes, fixtures.mjs finds them through fixtures.map.json, and no
// client or project name from the local fixtures.local.json appears in any generated file.
// Usage: npm run test:synth-fixtures
import { mkdtempSync, readFileSync, rmSync, existsSync, readdirSync } from 'node:fs';
import { join, basename, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { unzipSync, strFromU8 } from 'fflate';
import * as E from '../src/engine/engine.js';
import { parseXER, xerToProject, roundTrip } from '../src/io/xer.js';
import { readGanttWorkbook } from '../src/io/xlsxGantt.js';
import { writeFixtures, SYNTH } from './synth-fixtures.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const dir = mkdtempSync(join(tmpdir(), 'sm-synth-')), again = mkdtempSync(join(tmpdir(), 'sm-synth-'));

try {
  const out = writeFixtures(dir);
  writeFixtures(again);
  ok(Object.keys(SYNTH).every(k => existsSync(out[k])) && existsSync(join(dir, 'fixtures.map.json')), 'the generator writes 3 .xer, 3 .xlsx and fixtures.map.json');
  const files = readdirSync(dir, { recursive: true }).filter(f => !f.endsWith('SP Demo'));
  ok(files.every(f => readFileSync(join(dir, f)).equals(readFileSync(join(again, f)))), 'the same seeds give byte-identical files');
  ok(existsSync(join(dir, 'SP Demo/1km_road_1.xer')) && existsSync(join(dir, 'SP Demo/1km_road_1.json')), 'Spider demo stand-ins for test-io-ui.mjs (SP Demo/1km_road_1.xer and .json)');

  console.log('xer');
  for (const k of Object.keys(SYNTH).filter(x => x.startsWith('xer'))) {
    const text = readFileSync(out[k], 'utf8'), px = parseXER(text), { project, meta } = xerToProject(px);
    const links = project.activities.reduce((s, a) => s + a.preds.length, 0);
    ok(project.activities.length === SYNTH[k].n && meta.tasks.unresolvedLinks === 0 && links === px.tables.TASKPRED.rows.length, `${k}: ${SYNTH[k].n} activities, all ${links} links resolved`);
    ok(E.solveCPM(project).ok && roundTrip(text).ok, `${k}: solves and round-trips with 0 mismatches`);
  }

  console.log('xlsx');
  const firstStart = (k) => { const g = readGanttWorkbook(readFileSync(out[k])); return g.rows.filter(r => r.kind === 'vessel').flatMap(v => v.spans).map(s => s.start).sort()[0]; };
  const rev00 = readGanttWorkbook(readFileSync(out['xlsx-client-a-rev00']));
  const crews = rev00.rows.filter(r => r.kind === 'vessel');
  ok(crews.length === 6 && crews.every(v => v.spans.length > 0), 'rev00 re-reads with one row per WBS group (6), each with bars');
  const d = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  ok(d(firstStart('xlsx-client-a-rev00'), firstStart('xlsx-client-a-rev08a')) === 3 && d(firstStart('xlsx-client-a-rev00'), firstStart('xlsx-client-a-rev08b')) === 5, 'rev08a and rev08b are the same plan moved 3 and 5 days');

  console.log('fixtures.mjs');
  process.env.AIRL_P6_DIR = dir;
  const { clientFixture } = await import('./fixtures.mjs?synth');
  ok(Object.keys(SYNTH).every(k => existsSync(clientFixture(k))), 'with AIRL_P6_DIR at the folder, every fixture key resolves to a synthetic file');

  console.log('no client data');
  // Everyday schedule words in file names (plan, project, final…) are not client data; names and codes are.
  const GENERIC = new Set(['detail', 'work', 'time', 'schedule', 'final', 'draft', 'offshore', 'package', 'moving', 'preliminary', 'update', 'plan', 'copy', 'development', 'project', 'phase', 'built', 'spool']);
  const local = new URL('./fixtures.local.json', import.meta.url);
  if (!existsSync(local)) console.log('  · no fixtures.local.json on this machine: name check skipped');
  else {
    const words = [...new Set(Object.values(JSON.parse(readFileSync(local, 'utf8'))).flat(Infinity).filter(p => typeof p === 'string').flatMap(p => basename(p, extname(p)).split(/[^A-Za-z0-9]+/)).filter(w => w.length >= 4 && !/^(rev|xer|xlsx|\d+)$/i.test(w) && !GENERIC.has(w.toLowerCase())))];
    const text = files.map(f => f.endsWith('.xlsx') ? Object.values(unzipSync(new Uint8Array(readFileSync(join(dir, f))))).map(strFromU8).join('\n') : readFileSync(join(dir, f), 'utf8')).join('\n').toLowerCase();
    const hits = words.filter(w => text.includes(w.toLowerCase()));
    ok(hits.length === 0, `none of the ${words.length} words from client file names appears in the generated files` + (hits.length ? ' (found ' + hits.length + ')' : ''));
  }
} finally {
  rmSync(dir, { recursive: true, force: true }); rmSync(again, { recursive: true, force: true });
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exitCode = fails ? 1 : 0;
