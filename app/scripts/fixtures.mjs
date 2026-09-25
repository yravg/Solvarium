// Real P6/Excel fixtures live outside the repo under AIRL_P6_DIR. Client file
// names are kept off git too: scripts/fixtures.local.json (gitignored) maps a
// key to a path relative to AIRL_P6_DIR. A key that is not mapped resolves to
// a path that does not exist, so the checks that need it SKIP.
import { existsSync, readFileSync } from 'node:fs';

export const P6_DIR = (process.env.AIRL_P6_DIR || 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/').replace(/\\/g, '/').replace(/\/?$/, '/');

const LOCAL = new URL('./fixtures.local.json', import.meta.url);
const names = existsSync(LOCAL) ? JSON.parse(readFileSync(LOCAL, 'utf8')) : {};

export const clientFixture = (key) => P6_DIR + (names[key] || 'unmapped/' + key);
