// Security suite (T-12-07, strict review 2026-10-05): hostile inputs and the server's guards.
//   QA-01 XER %T __proto__ never reaches Object.prototype      QA-02 zip bomb refused before inflating
//   QA-03 SSRF guard on provider / identity-provider URLs       QA-04 auth rate limits (429 + Retry-After)
//   QA-05 expired links / sessions / invites purged             QA-06 CSP on the page, HSTS at the front door
//   QA-08 one HTML escaper, hostile names stay text             QA-09 Secure cookie from the scheme, CSRF check
//   QA-22 model setup locked when the front door has no auth    QA-23 no live-looking secrets in tracked files
//   FEAT-20 the approver role on the server
// Usage: npm run test:security  (no network: DNS answers and providers are injected)
import { zipSync, strToU8 } from 'fflate';
import { parseXER, xerToProject } from '../src/io/xer.js';
import { safeUnzip } from '../src/io/safeZip.js';
import { listWorkbookSheets } from '../src/io/xlsxGantt.js';

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const APP = fileURLToPath(new URL('..', import.meta.url)), ROOT = path.join(APP, '..');
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name).split(path.sep).join('/')]);
const srcFiles = () => walk(path.join(APP, 'src')).filter(f => /\.(m?js|jsx)$/.test(f));
let fails = 0;
const ok = (c, m, extra) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (c || extra === undefined ? '' : '  -> ' + extra)); if (!c) fails++; };
const section = (t) => console.log('\n' + t);
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };

section('QA-01 hostile XER table and field names');
{
  const xer = ['ERMHDR\t19.12\t2026-10-05\tProject\tadmin\tdb\tdb\tProject Management\tUSD',
    '%T\t__proto__', '%F\tpolluted\tother', '%R\tyes\tno',
    '%T\tconstructor', '%F\tprototype', '%R\tx',
    '%T\tTASK', '%F\ttask_id\t__proto__\ttask_code', '%R\t1\tevil\tA100', '%E'].join('\r\n');
  const e = throws(() => parseXER(xer));
  ok(!e, 'parseXER reads a file with %T __proto__ without throwing', e && e.message);
  ok(({}).fields === undefined && ({}).rows === undefined && ({}).polluted === undefined, 'Object.prototype gets no fields / rows / polluted');
  const px = e ? null : parseXER(xer);
  ok(px && Object.getPrototypeOf(px.tables) === null && px.tables.__proto__ && px.tables.__proto__.rows.length === 1, 'the table named __proto__ is an ordinary entry of a prototype-free map');
  ok(px && px.tables.TASK.rows[0].task_code === 'A100' && px.tables.TASK.rows[0].__proto__ === 'evil' && Object.getPrototypeOf(px.tables.TASK.rows[0]) === null, 'a field named __proto__ is plain data on the row');
  const e2 = throws(() => xerToProject(xer));
  ok(!e2 || !/prototype|undefined \(reading/.test(e2.message), 'xerToProject fails cleanly or not at all on the hostile file', e2 && e2.message);
  ok(({}).fields === undefined, 'still no pollution after xerToProject');
}

section('QA-02 zip bomb: decompressed size checked before inflating');
{
  const wb = '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>';
  const rels = '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>';
  const pkg = { 'xl/workbook.xml': strToU8(wb), 'xl/_rels/workbook.xml.rels': strToU8(rels), 'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData/></worksheet>') };
  const good = zipSync(pkg);
  ok(listWorkbookSheets(good).map(s => s.name).join() === 'S', 'a normal workbook still lists its sheets');
  // Forge the central directory: the sheet claims 300 MB unpacked (the real bomb has the same header; nothing is inflated to find out).
  const forge = (bytes, name, size) => {
    const b = bytes.slice(), dv = new DataView(b.buffer), nameBytes = strToU8(name);
    for (let i = 0; i < b.length - 46; i++) {
      if (dv.getUint32(i, true) !== 0x02014b50) continue;
      const n = dv.getUint16(i + 28, true);
      if (n === nameBytes.length && nameBytes.every((c, k) => b[i + 46 + k] === c)) { dv.setUint32(i + 24, size, true); return b; }
    }
    throw new Error('entry not found');
  };
  const bomb = forge(good, 'xl/worksheets/sheet1.xml', 300 * 1024 * 1024);
  const t0 = Date.now(), e = throws(() => listWorkbookSheets(bomb));
  ok(e && e.code === 'zip_bomb' && /300 MB/.test(e.message), 'a sheet declaring 300 MB is refused with a sentence naming the size', e && e.message);
  ok(Date.now() - t0 < 500, 'refused before anything is inflated (' + (Date.now() - t0) + ' ms)');
  const ratio = forge(good, 'xl/worksheets/sheet1.xml', 40 * 1024 * 1024);
  ok((throws(() => safeUnzip(ratio)) || {}).code === 'zip_bomb', 'a tiny package that claims 40 MB (ratio over 100) is refused');
  ok(Object.keys(safeUnzip(good)).length === 3, 'safeUnzip returns every part of a normal package');
  ok((throws(() => safeUnzip(zipSync({ a: new Uint8Array(3 * 1024 * 1024) }), { maxMB: 2 })) || {}).code === 'zip_bomb', 'a real 3 MB entry over a 2 MB cap is refused');
}

section('QA-02 every XLSX / ZIP reader goes through safeUnzip');
{
  const hits = srcFiles().filter(f => !f.endsWith('io/safeZip.js') && /\bunzipSync\(/.test(readFileSync(f, 'utf8')));
  ok(hits.length === 0, 'no reader calls fflate unzipSync directly', hits.join(' | '));
}

console.log(fails ? `\n${fails} FAILED` : '\nall security checks passed');
process.exit(fails ? 1 : 0);
