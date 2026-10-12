// Probe-pack parity, v26 / bridge scope: the cases the group fixed, each checked against Spider's own export.
// Pack-gated (PROBE_PACK, default the owner's copy) and SKIPS without it; the exactness gate runs the real harness (scripts/probe-parity.mjs) and
// requires every listed probe to be EXACT (dates to the second, floats 1e-9 relative), nothing is loosened here.
import { existsSync, readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { sprjToSpiderJSON } from '../src/io/sprj.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';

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

// ---- bridge RSC: with PRIOROPER Y the Prior of a successor, propagated to its predecessors, outranks every priority field (Spider v26, 36 activities, 3 variants);
// the levelled Start / Fin of all 36 activities equal Spider's. The late dates (AlapStart / AlapFin / Reserv) are resource-feasible and are checked by the harness gate below.
// The runs without Prior (rsc_*_noprior, 32 of 36 Start / Fin) are NOT exact: Spider's dispatch order on the crew differs, open.
const DT = (s) => { const m = /^(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+):?(\d*)/.exec(s); return m ? Date.UTC(2000 + +m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] || 0)) : null; };
const oper = (p) => { const L = readFileSync(PACK + p, 'utf8').split('\n').map((x) => x.replace(/\r$/, '')).filter(Boolean), H = L[0].split('\t'); return L.slice(1).map((l) => Object.fromEntries(l.split('\t').map((v, i) => [H[i], v]))); };
const LEVEL = { field: 'alapStart', direction: 'asc', variant: 'advance', unit: 1000 };
for (const [variant, run] of [['Bridge_noreslinks', 'rsc_adv_prior'], ['Bridge_noreslinks', 'rsc_std_prior'], ['Bridge_noreslinks', 'rsc_stored'], ['Bridge_link', 'rsc_adv_prior']]) {
  // PROJCALCSCHEDRES recalculates from scratch: the dependencies of an earlier levelling (Bridge_link) are dropped, as the harness does
  const src = sprj(`bridge/sprj/${variant}.001.sprj`); src.links = src.links.filter((l) => l.f_ResourLink !== 'Yes');
  const out = runSpiderLevel({ spiderSource: src }, { ...LEVEL, priorityModel: { first: true } });
  const exp = oper(`bridge/out/${variant}/${run}/raw/oper.txt`);
  const bad = out.ok ? exp.filter((e) => { const r = out.rows.get(e.Code); return !r || r.S !== DT(e.Start) || r.F !== DT(e.Fin); }).map((e) => e.Code) : ['engine: ' + out.error];
  check(exp.length === 36 && !bad.length, `${variant}/${run}: priorityModel.first reproduces Start and Fin of all 36 activities${bad.length ? ' (wrong: ' + bad.slice(0, 5).join(' ') + ')' : ''}`);
  if (variant === 'Bridge_noreslinks' && run === 'rsc_adv_prior') {
    const old = runSpiderLevel({ spiderSource: src }, LEVEL);
    check(old.ok && exp.filter((e) => old.rows.get(e.Code).S === DT(e.Start)).length < 36, 'without it (Prior only breaks ties of the field) the same run misses Spider: the rule is what makes it exact');
  }
}

// ---- the harness, probe by probe
function harness(group) {
  const out = join(mkdtempSync(join(tmpdir(), 'probe-v26-')), 'r.json');
  const r = spawnSync(process.execPath, ['scripts/probe-parity.mjs', '--group', group, '--json', out], { encoding: 'utf8', env: { ...process.env, PROBE_PACK: PACK }, cwd: new URL('..', import.meta.url) });
  if (!existsSync(out)) { check(false, `harness ${group} ran: ${(r.stderr || r.stdout || '').slice(0, 200)}`); return []; }
  return JSON.parse(readFileSync(out, 'utf8')).probes;
}
const MUST_BE_EXACT = [
  'bridge:Bridge_link/cpm', 'bridge:Bridge_link/rsc_adv_prior', 'bridge:Bridge_link/rsc_stored',
  'bridge:Bridge_noreslinks/cpm', 'bridge:Bridge_noreslinks/rsc_adv_prior', 'bridge:Bridge_noreslinks/rsc_std_prior', 'bridge:Bridge_noreslinks/rsc_stored',
];
for (const g of ['bridge:Bridge_link', 'bridge:Bridge_noreslinks']) {
  const got = new Map(harness(g).map((p) => [p.id, p]));
  for (const id of MUST_BE_EXACT.filter((i) => i.startsWith(g + '/'))) {
    const p = got.get(id);
    check(!!p && p.status === 'exact', `${id}: ${p ? p.status + (p.status === 'mismatch' ? ' (' + p.nDiff + ' diffs, first ' + JSON.stringify(p.diffs[0]) + ')' : '') : 'missing'}`);
  }
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
