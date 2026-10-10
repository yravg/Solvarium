// Spider native .sprj importer (io/sprj.js): refusals always run; the real-file gate reads AIRL_SPRJ_DIR (default: the owner's probe pack) and SKIPS without it.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sprjToSpiderJSON, isSprj, SPRJ_MAGIC } from '../src/io/sprj.js';
import { readSchedule, detectFormat } from '../src/io/readSchedule.js';
import { guardUpload } from '../src/io/uploadGuard.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const thrown = (f) => { try { f(); return null; } catch (e) { return e; } };

// ---- always: refusals
const junk = new Uint8Array(200).fill(7), magic = new Uint8Array(200); new DataView(magic.buffer).setUint32(0, SPRJ_MAGIC, true);
check(!isSprj(junk) && isSprj(magic), 'isSprj checks the magic 0x2E539A16');
check(/magic/.test(thrown(() => sprjToSpiderJSON(junk))?.message || ''), 'wrong magic is refused by name');
check(!!guardUpload(junk, 'x.001.sprj') && guardUpload(magic, 'x.001.sprj') === null, 'upload guard: .sprj needs the magic');
check(detectFormat(magic, 'x.sprj').kind === 'SPJ', 'detectFormat: magic -> SPJ');
const bare = sprjToSpiderJSON(magic);
check(bare._decoder.status === 'ERROR' && bare._decoder.errors.length > 0, 'a file with the magic but no tables is ERROR, never OK');
check(/not read/.test(thrown(() => readSchedule(magic.buffer, 'x.sprj'))?.message || ''), 'readSchedule refuses an ERROR decode with the reason');

// ---- real files
const DIR = process.env.AIRL_SPRJ_DIR || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack';
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.sprj$/i.test(n) ? [p] : []; });
if (!existsSync(DIR)) console.log(`SKIP  no .sprj folder at ${DIR}`);
else {
  const files = walk(DIR);
  let n = 0, bad = [];
  for (const f of files) {
    const bytes = new Uint8Array(readFileSync(f)), j = sprjToSpiderJSON(bytes, { name: f });
    if (j._decoder.status === 'ERROR') { bad.push(f + ': ' + j._decoder.errors[0]); continue; }
    const r = readSchedule(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), f.split(/[\/]/).pop());
    const real = r.project.activities.filter((a) => !a.spider?.synthetic).length;
    if (r.kind !== 'SPJ' || real !== j.activities.length) bad.push(`${f}: ${real} project activities vs ${j.activities.length} decoded`);
    const nc = new Set((j.costs || []).map((c) => String(c.Code))).size, got = ((r.project.ext && r.project.ext.F32 && r.project.ext.F32.components) || []).filter((c) => c.id.startsWith('sp_')).length;
    if (nc !== got) bad.push(`${f}: ${nc} cost components decoded vs ${got} in the cost model`);
    n++;
  }
  check(files.length > 0 && !bad.length, `${n}/${files.length} real .sprj files decode and open with the decoder's activity count${bad.length ? ' — ' + bad.slice(0, 3).join(' | ') : ''}`);
  const one = files.find((f) => /Bridge_link\.001\.sprj$/.test(f));
  if (one) {
    const j = sprjToSpiderJSON(new Uint8Array(readFileSync(one)));
    check(j.activities.length === 36 && j._decoder.status === 'OK' && j.links.length > 0 && j.calendars.length > 0, 'Bridge_link.001: 36 activities, links and calendars, status OK');
  }
}
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
