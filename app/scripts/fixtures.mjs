// Real P6/Excel fixtures live outside the repo under AIRL_P6_DIR. Client file
// names are kept off git too: scripts/fixtures.local.json (gitignored) maps a
// key to a path relative to AIRL_P6_DIR. A key that is not mapped resolves to
// a path that does not exist, so the checks that need it SKIP.
import { existsSync, readFileSync } from 'node:fs';

export const P6_DIR = (process.env.AIRL_P6_DIR || '/nonexistent/p6-local/').replace(/\\/g, '/').replace(/\/?$/, '/');

const LOCAL = new URL('./fixtures.local.json', import.meta.url);
// A folder made by synth-fixtures.mjs carries its own fixtures.map.json (synthetic files, no client data).
const DIR_MAP = P6_DIR + 'fixtures.map.json';
/** True when AIRL_P6_DIR is a synth-fixtures.mjs folder (CI): checks tied to real client values stand down. */
export const SYNTHETIC = existsSync(DIR_MAP);
const names = existsSync(DIR_MAP) ? JSON.parse(readFileSync(DIR_MAP, 'utf8')) : existsSync(LOCAL) ? JSON.parse(readFileSync(LOCAL, 'utf8')) : {};

export const clientFixture = (key) => P6_DIR + (names[key] || 'unmapped/' + key);

// Spider Project JSON exports (ProjTabJSONExport, the files with the calendars / days / assigns tables) live outside the repo too:
// AIRL_SPIDER_DIR is the folder, the keys below map to file names in scripts/fixtures.local.json (or in the JSON file AIRL_SPIDER_MAP
// names, for a map kept outside the repo). Unset or unmapped = SKIP.
// A key may also have a '-cpd' twin (spider-client-a-cpd ...): the withCPD export of the same project, the one that carries f_DRAGH (test-spider-golden.mjs).
const spiderNames = process.env.AIRL_SPIDER_MAP && existsSync(process.env.AIRL_SPIDER_MAP) ? JSON.parse(readFileSync(process.env.AIRL_SPIDER_MAP, 'utf8')) : names;
export const SPIDER_DIR = (process.env.AIRL_SPIDER_DIR || '').replace(/\\/g, '/').replace(/\/?$/, '/');
export const SPIDER_KEYS = ['spider-client-a', 'spider-client-b', 'spider-client-c', 'spider-client-d', 'spider-client-e', 'spider-client-f'];
// a mapped value may be an absolute path (a folder that is not under AIRL_SPIDER_DIR, e.g. the in-progress SP Demo exports)
export const spiderFixture = (key) => (process.env.AIRL_SPIDER_DIR ? (/^([a-z]:)?\//i.test(spiderNames[key] || '') ? spiderNames[key] : SPIDER_DIR + (spiderNames[key] || 'unmapped/' + key)) : '/nonexistent/spider/' + key);
// In-progress exports (actual dates + data date CurTime; test-spider-minute-cpm.mjs section 12): CPM exports whose stored dates the progress rules reproduce.
export const SPIDER_PROGRESS_KEYS = ['spider-progress-cpm-1', 'spider-progress-cpm-2', 'spider-progress-cpm-3', 'spider-progress-cpm-5'];
// ... and the resource-levelled in-progress exports (RSC Advance / Optimization Plus, scored by the RSC parity card: levelled start and finish, project dates)
export const SPIDER_PROGRESS_RSC_KEYS = ['spider-progress-cpm-4', ...[1, 2, 3, 4, 5].flatMap(n => ['spider-progress-rsc-' + n, 'spider-progress-opt-' + n])];

// Spider float-set gate (test-spider-floats.mjs): the exports that carry the float / super / flex columns.
//   CPM exports ('-cpd' = with the drag / super / flex options): the CPM of the file is scored against them;
//   levelled exports ('-rsc', '-dep', '-opt'): resource-constrained files whose own levelled dates and resource dependencies (in the file) are the base
//   of an independent check of the same rules; '-findir' = the export with a FinDir and a hammock.
// Keys map to file names in AIRL_SPIDER_MAP / fixtures.local.json; unmapped or missing = SKIP.
export const SPIDER_CPM_FLOAT_KEYS = ['spider-client-a-cpd', 'spider-client-b-cpd', 'spider-client-c', 'spider-client-d-cpd', 'spider-client-e-cpd', 'spider-client-e-findir'];
// '-gendep' keys: RSC exports that carry no resource dependencies, scored with the ones our levelling generates (spider-float-gate.mjs genDeps)
export const SPIDER_LEVELLED_GENDEP_KEYS = ['spider-client-b-rsc', 'spider-client-b-opt'];
export const SPIDER_LEVELLED_KEYS = ['spider-client-a-dep', 'spider-client-a-opt-dep', 'spider-client-b-rsc', 'spider-client-b-rsc-plain', 'spider-client-b-opt', 'spider-client-e-rsc'];
export const SPIDER_FLOAT_KEYS = [...SPIDER_CPM_FLOAT_KEYS, ...SPIDER_LEVELLED_KEYS];
export const spiderFloatFixture = (key) => spiderFixture(key);
// Spider RESOURCE-CONSTRAINED exports (the *_RSC* files: Advance, Optimization Plus, the *_withCPD ones with drag): same folder and map, keys spider-rsc-a ...
export const SPIDER_RSC_KEYS = 'abcdefghijklmnopq'.split('').map(c => 'spider-rsc-' + c);
export const spiderRscFixture = spiderFixture;

// Spider exports of IMPORTED P6 files (test-spider-p6-import.mjs): AIRL_SPIDER_P6_DIR is the folder holding both the SP .json and the .xer that
// was imported into Spider; AIRL_SPIDER_MAP maps `<key>` to the .json and `<key>-xer` to the .xer. Unset or unmapped = SKIP.
export const SPIDER_P6_KEYS = ['spider-p6-corp00103'];
export const spiderP6Fixture = (key) => {
  const dir = (process.env.AIRL_SPIDER_P6_DIR || '/nonexistent/spider-p6').replace(/\\/g, '/').replace(/\/?$/, '/');
  return { json: dir + (spiderNames[key] || 'unmapped/' + key), xer: dir + (spiderNames[key + '-xer'] || 'unmapped/' + key + '-xer') };
};

// Spider relational text exports (PROJFILEEXPORT folders of <table>.txt): keys map to a folder in fixtures.local.json (test-spider-tsv-export.mjs). Unmapped = SKIP.
export const SPIDER_TSV_KEYS = ['spider-tsv-1', 'spider-tsv-2'];

// Acumen Risk exports (test-acumen-risk-golden.mjs): the folder is AIRL_ACUMEN_DIR (or key 'acumen-dir' in fixtures.local.json); keys
// acumen-risk-a ... map to { xer, uncertainty, register, briefing, iterations } with file names relative to it (the P6 file, Acumen's Activity
// Uncertainty and Risk Register exports and the Risk Executive Briefing .docx of the same run; optional workbook = the .afw that holds the
// run's stored results). Unset or unmapped = SKIP.
const acumenNames = process.env.AIRL_ACUMEN_MAP && existsSync(process.env.AIRL_ACUMEN_MAP) ? JSON.parse(readFileSync(process.env.AIRL_ACUMEN_MAP, 'utf8')) : names;
export const ACUMEN_DIR = (process.env.AIRL_ACUMEN_DIR || acumenNames['acumen-dir'] || '').replace(/\\/g, '/').replace(/\/?$/, '/');
export const ACUMEN_RISK_KEYS = 'abcdef'.split('').map(c => 'acumen-risk-' + c);
export const acumenRiskFixture = (key) => {
  const m = acumenNames[key];
  if (ACUMEN_DIR === '/' || !m || typeof m !== 'object') return null;
  return Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === 'string' ? ACUMEN_DIR + v : v]));
};

const rawPrivRoot = process.env.SOLVARIUM_PROJECT_DIR || (process.env.SCHEDMATE_LIBRARY_DIR ? process.env.SCHEDMATE_LIBRARY_DIR.replace(/[\\/]+projects[\\/]*$/, '') : '');
export const SOLVARIUM_PROJECT_DIR = rawPrivRoot ? rawPrivRoot.replace(/\\/g, '/').replace(/\/?$/, '/') : '';
export const officialDemoDir = (rel = '') => (SOLVARIUM_PROJECT_DIR ? SOLVARIUM_PROJECT_DIR + 'fixtures/official-demos/' + rel.replace(/^\/+/, '') : '');
export const officialDemoFile = (rel) => { const p = officialDemoDir(rel); return p && existsSync(p) ? p : null; };
