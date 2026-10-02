// Real P6/Excel fixtures live outside the repo under AIRL_P6_DIR. Client file
// names are kept off git too: scripts/fixtures.local.json (gitignored) maps a
// key to a path relative to AIRL_P6_DIR. A key that is not mapped resolves to
// a path that does not exist, so the checks that need it SKIP.
import { existsSync, readFileSync } from 'node:fs';

export const P6_DIR = (process.env.AIRL_P6_DIR || 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/').replace(/\\/g, '/').replace(/\/?$/, '/');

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
const spiderNames = process.env.AIRL_SPIDER_MAP && existsSync(process.env.AIRL_SPIDER_MAP) ? JSON.parse(readFileSync(process.env.AIRL_SPIDER_MAP, 'utf8')) : names;
export const SPIDER_DIR = (process.env.AIRL_SPIDER_DIR || '').replace(/\\/g, '/').replace(/\/?$/, '/');
export const SPIDER_KEYS = ['spider-client-a', 'spider-client-b', 'spider-client-c', 'spider-client-d', 'spider-client-e', 'spider-client-f'];
export const spiderFixture = (key) => (process.env.AIRL_SPIDER_DIR ? SPIDER_DIR + (spiderNames[key] || 'unmapped/' + key) : '/nonexistent/spider/' + key);

// Spider RESOURCE-CONSTRAINED exports (the *_RSC* files: Advance, Optimization Plus, the *_withCPD ones with drag): same folder and map, keys spider-rsc-a ...
export const SPIDER_RSC_KEYS = 'abcdefghijklmnopq'.split('').map(c => 'spider-rsc-' + c);
export const spiderRscFixture = spiderFixture;
