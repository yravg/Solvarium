// Probe-pack parity, v26 / bridge scope: the cases the group fixed, each checked against Spider's own export.
// Pack-gated (PROBE_PACK, default the owner's copy) and SKIPS without it; the exactness gate runs the real harness (scripts/probe-parity.mjs) and
// requires every listed probe to be EXACT (dates to the second, floats 1e-9 relative), nothing is loosened here.
import { existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sprjToSpiderJSON } from '../src/io/sprj.js';

const PACK = (process.env.PROBE_PACK || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack').replace(/\\/g, '/').replace(/\/?$/, '/');
let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };

if (!existsSync(PACK + 'MANIFEST.csv')) { console.log(`SKIP  no probe pack at ${PACK} (set PROBE_PACK)`); process.exit(0); }
const sprj = (p) => sprjToSpiderJSON(new Uint8Array(readFileSync(PACK + p)), { name: p });

// ---- bridge: a levelling dependency Spider saved (flagged f_ResourLink, not used in scheduling) is read from the .sprj, so the CPM ignores it
{
  const link = sprj('bridge/sprj/Bridge_link.001.sprj'), none = sprj('bridge/sprj/Bridge_noreslinks.001.sprj');
  const res = link.links.filter((l) => l.f_ResourLink === 'Yes');
  check(link.links.length === 48 && res.length === 12 && res.every((l) => l.f_UseInSched === 'No'), 'Bridge_link.001: the 12 saved levelling dependencies read as f_ResourLink Yes, f_UseInSched No');
  check(none.links.length === 36 && !none.links.some((l) => l.f_ResourLink === 'Yes'), 'Bridge_noreslinks.001: 36 links, none a levelling dependency');
}

// ---- the harness, probe by probe
function harness(group) {
  const out = join(mkdtempSync(join(tmpdir(), 'probe-v26-')), 'r.json');
  const r = spawnSync(process.execPath, ['scripts/probe-parity.mjs', '--group', group, '--json', out], { encoding: 'utf8', env: { ...process.env, PROBE_PACK: PACK }, cwd: new URL('..', import.meta.url) });
  if (!existsSync(out)) { check(false, `harness ${group} ran: ${(r.stderr || r.stdout || '').slice(0, 200)}`); return []; }
  return JSON.parse(readFileSync(out, 'utf8')).probes;
}
const MUST_BE_EXACT = [
  'bridge:Bridge_link/cpm',
];
{
  const got = new Map(harness('bridge:Bridge_link').map((p) => [p.id, p]));
  for (const id of MUST_BE_EXACT.filter((i) => i.startsWith('bridge:Bridge_link'))) {
    const p = got.get(id);
    check(!!p && p.status === 'exact', `${id}: ${p ? p.status + (p.status === 'mismatch' ? ' (' + p.nDiff + ' diffs, first ' + JSON.stringify(p.diffs[0]) + ')' : '') : 'missing'}`);
  }
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
