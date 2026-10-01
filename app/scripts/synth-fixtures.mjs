// Synthetic stand-ins for the client P6 (.xer) and Excel (.xlsx) fixtures (T-08-03, decision D6: client
// schedules never enter the repo, so CI gets generated files instead). Every name, id and number comes from
// a seeded generator; no client file is read. Writes the files plus fixtures.map.json, which fixtures.mjs
// reads when AIRL_P6_DIR points at the folder.
// Usage: node scripts/synth-fixtures.mjs [outDir]   (default: <tmp>/schedmate-synth-fixtures)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import * as E from '../src/engine/engine.js';
import { projectToXER } from '../src/io/xer.js';
import { projectToGanttWorkbook } from '../src/io/xlsxGantt.js';
import { projectToSpiderJSON } from '../src/io/spider.js';

const rng = (seed) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const WBS = ['Site Preparation', 'Foundations', 'Structure', 'Services', 'Finishes', 'Commissioning'];
const VERBS = ['Survey', 'Excavate', 'Pour', 'Erect', 'Install', 'Test', 'Inspect', 'Paint', 'Connect', 'Handover'];

/** A generated project: n activities over 6 WBS groups, 1-2 finish-to-start links back, 3 crews. */
export function synthProject(seed, n) {
  const r = rng(seed), pick = (xs) => xs[Math.floor(r() * xs.length)];
  const resources = ['Crew A', 'Crew B', 'Crew C'].map((name, i) => ({ id: 'R' + (i + 1), name, cap: 2, rate: 0, color: ['#4472C4', '#ED7D31', '#70AD47'][i] }));
  const activities = [];
  for (let i = 0; i < n; i++) {
    const id = 'SYN' + String(i + 1).padStart(4, '0'), wbs = WBS[Math.min(WBS.length - 1, Math.floor(i / n * WBS.length))];
    const preds = [];
    if (i > 0) for (let k = 0, m = 1 + Math.floor(r() * 2); k < m; k++) {
      const p = activities[Math.max(0, i - 1 - Math.floor(r() * 6))].id;
      if (!preds.some(x => x.id === p)) preds.push({ id: p, type: 'FS', lag: r() < 0.2 ? 1 + Math.floor(r() * 3) : 0 });
    }
    activities.push({ id, name: pick(VERBS) + ' ' + wbs.toLowerCase() + ' ' + (i + 1), dur: 1 + Math.floor(r() * 12), preds, req: { [pick(resources).id]: 1 }, cal: r() < 0.8 ? 'wd5' : 'all7', wbs });
  }
  const horizon = n * 20;
  return { key: 'custom', name: 'Synthetic project ' + seed, unit: 'd', horizon, defaultCal: 'wd5',
    calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, horizon), wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, horizon) }, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: 'USD', resources, activities };
}

export const SYNTH = {
  'xer-client-a': { file: 'synthetic-a.xer', seed: 11, n: 60 },
  'xer-client-b': { file: 'synthetic-b.xer', seed: 22, n: 150 },
  'xer-client-c': { file: 'synthetic-c.xer', seed: 33, n: 300 },
  'xlsx-client-a-rev00': { file: 'synthetic-a-rev00.xlsx', seed: 44, n: 24, shift: 0 },
  'xlsx-client-a-rev08a': { file: 'synthetic-a-rev08a.xlsx', seed: 44, n: 24, shift: 3 },
  'xlsx-client-a-rev08b': { file: 'synthetic-a-rev08b.xlsx', seed: 44, n: 24, shift: 5 },
};

/** Write every synthetic fixture and fixtures.map.json into dir; returns { key: path }. */
export function writeFixtures(dir) {
  mkdirSync(dir, { recursive: true });
  const map = {}, out = {};
  for (const [key, f] of Object.entries(SYNTH)) {
    const project = synthProject(f.seed, f.n), cpm = E.solveCPM(project);
    if (!cpm.ok) throw new Error('synthetic ' + key + ' does not solve');
    const bytes = f.file.endsWith('.xer')
      ? projectToXER(project, cpm, { cpm, start: '2027-01-04' })
      : Buffer.from(projectToGanttWorkbook(project, { S: Object.fromEntries(Object.entries(cpm.S).map(([k, v]) => [k, v + f.shift])), F: Object.fromEntries(Object.entries(cpm.F).map(([k, v]) => [k, v + f.shift])) },
        { day0: '2027-01-04', sheetName: 'REV SYN ' + f.shift, title: 'Synthetic workbook' }));
    writeFileSync(join(dir, f.file), bytes);
    map[key] = f.file; out[key] = join(dir, f.file);
  }
  writeFileSync(join(dir, 'fixtures.map.json'), JSON.stringify(map, null, 2) + '\n');
  // T-08-02: stand-ins at the Spider demo paths test-io-ui.mjs opens (P6_DIR + 'SP Demo/…'), so CI skips no file.
  const road = synthProject(55, 40), roadCpm = E.solveCPM(road);
  mkdirSync(join(dir, 'SP Demo'), { recursive: true });
  // Spider exports this file with a Cyrillic ERMHDR field in Windows-1251, not UTF-8; test-xer.mjs checks the encoding
  // fallback on it, so the stand-in carries the same kind of header (А-я map to 0xC0-0xFF in cp1251).
  const cp1251 = (str) => Buffer.from([...str].map(ch => { const c = ch.charCodeAt(0); return c >= 0x410 && c <= 0x44F ? c - 0x350 : c; }));
  const roadXer = projectToXER(road, roadCpm, { cpm: roadCpm, start: '2027-01-04' });
  const nl = roadXer.indexOf('\n');
  writeFileSync(join(dir, 'SP Demo/1km_road_1.xer'), Buffer.concat([cp1251(roadXer.slice(0, nl).replace(/\r$/, '') + '\t\u041F\u0440\u043E\u0435\u043A\u0442'), cp1251(roadXer.slice(roadXer.charAt(nl - 1) === '\r' ? nl - 1 : nl))]));
  writeFileSync(join(dir, 'SP Demo/1km_road_1.json'), projectToSpiderJSON(road, roadCpm, { day0: '2027-01-04' }));
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] || join(tmpdir(), 'schedmate-synth-fixtures');
  const out = writeFixtures(dir);
  console.log('synthetic fixtures in ' + dir + ':\n' + Object.keys(out).map(k => '  ' + k).join('\n'));
  console.log('run the fixture suites against them with AIRL_P6_DIR=' + dir);
}
