import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { CHALLENGES } from '../src/community/challenge.js';
import { EMOJI_KINDS } from '../src/community/reactions.js';
import { FORMAT } from '../src/community/repro.js';
import { GROUPS, TYPES, STATUSES } from '../../server/community.mjs';
import { openApi, ROUTES } from '../src/workspace/logic/hostedApi.js';
import { RELEASES } from '../src/workspace/logic/whatsNew.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'engine-rs', 'crates', 'solvarium-server', 'data');
const projInput = (p) => ({
  horizon: p.horizon, defaultCal: p.defaultCal,
  calendars: Object.values(p.calendars).map((c) => ({
    id: c.id, name: c.name, week: c.week.map((w) => (w ? 1 : 0)), day0: c.day0, horizon: c.horizon,
    nonWorkDays: c.exceptions ?? [], workDays: c.workExceptions ?? [],
  })),
  resources: p.resources.map((r) => ({ id: r.id, cap: r.cap })),
  activities: p.activities.map((a) => ({ id: a.id, dur: a.dur, ...(a.cal ? { cal: a.cal } : {}), preds: a.preds, req: a.req || {} })),
});
const files = {
  'challenges.json': JSON.stringify({ challenges: CHALLENGES.map((c) => {
    const p = c.build();
    return { id: c.id, label: c.label, refOptimal: p.refOptimal ?? null, refCPM: p.refCPM ?? null, project: projInput(p) };
  }) }) + '\n',
  'community.json': JSON.stringify({ groups: GROUPS, types: TYPES, statuses: STATUSES, emoji: EMOJI_KINDS, format: FORMAT }) + '\n',
  'openapi.json': JSON.stringify(openApi(ROUTES)) + '\n',
  'releases.json': JSON.stringify({ releases: RELEASES.map((r) => ({
    id: r.id, date: r.date, title: r.title,
    entries: r.entries.map((e) => ({ id: e.id, status: e.status, title: e.title, summary: e.summary, ...(e.gap ? { gap: e.gap } : {}) })),
  })) }) + '\n',
};
let bad = 0;
for (const [name, text] of Object.entries(files)) {
  const file = join(dir, name);
  if (process.argv.includes('--check')) {
    let now = '';
    try { now = readFileSync(file, 'utf8'); } catch { /* missing: differs */ }
    if (now !== text) { console.log(`FAIL  ${name} differs from the JS sources: run node scripts/gen-server-rs-data.mjs`); bad++; } else console.log(`PASS  ${name} equals the JS sources`);
  } else {
    writeFileSync(file, text);
    console.log(`wrote ${file} (${text.length} bytes)`);
  }
}
process.exit(bad ? 1 : 0);
