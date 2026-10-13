// Item 6: the structure tables (kind 118) of a native .sprj are named by what they hold, not by a fixed position: the first is the WBS, the second the OBS, the others are told
// by the default name of their root node ("All materials" = MBS, "All risks" = RBS); the rest stay structure_<n>. Position alone was wrong: the 3rd table (not the 5th) was called
// rbsCont, and files with a structure of the user's own moved every later one.
// Real-file gate (SKIPS without the probe pack): for every probe with a Spider export, the root row of obsCont / mbsCont / rbsCont equals the same row of obs_cont / mbs_cont / rbs_cont.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { sprjToSpiderJSON } from '../src/io/sprj.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const DIR = process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack';
if (!existsSync(DIR)) { console.log(`SKIP  no probe pack at ${DIR}`); process.exit(0); }
const rd = (file) => { if (!existsSync(file)) return null; const [h, ...rs] = readFileSync(file, 'latin1').split(/\r?\n/).filter(Boolean); const f = h.split('\t'); return rs.map((l) => { const c = l.split('\t'); return Object.fromEntries(f.map((k, i) => [k, c[i] ?? ''])); }); };
const slim = (r) => (r ? [r.Code, r.Name, r.Level, r.f_UniId].join('|') : '-');
let probes = 0, rbsSeen = 0; const bad = [];
for (const probe of readdirSync(join(DIR, 'exports'))) {
  const spr = join(DIR, 'sprj', 'v26', probe + '.001.sprj'); if (!existsSync(spr)) continue;
  const runs = readdirSync(join(DIR, 'exports', probe)).filter((r) => existsSync(join(DIR, 'exports', probe, r, 'raw', 'oper.txt'))), run = runs.find((r) => /^v26/.test(r)) || runs[0]; if (!run) continue;
  const j = sprjToSpiderJSON(new Uint8Array(readFileSync(spr)), { name: spr }); if (j._decoder.status === 'ERROR') continue; probes++;
  for (const [key, tbl] of [['wbsCont', 'wbs_cont'], ['obsCont', 'obs_cont'], ['mbsCont', 'mbs_cont'], ['rbsCont', 'rbs_cont']]) {
    const real = rd(join(DIR, 'exports', probe, run, 'raw', tbl + '.txt')), got = j[key] || [];
    if (tbl === 'rbs_cont' && real && real.length) rbsSeen++;
    if (!real) { if (tbl === 'rbs_cont' && got.length) bad.push(`${probe}: rbsCont has rows but Spider writes no rbs_cont`); continue; }
    if (slim(real[0]) !== slim(got[0])) bad.push(`${probe} ${key}: ${slim(got[0])} vs Spider ${slim(real[0])}`);
  }
}
check(probes > 0 && rbsSeen > 0, `${probes} probes with an export, ${rbsSeen} with an rbs_cont`);
check(!bad.length, `root rows of the WBS, OBS, MBS and RBS tables equal Spider's own export${bad.length ? ' - ' + bad.length + ': ' + bad.slice(0, 4).join(' | ') : ''}`);
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
