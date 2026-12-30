// P6BP-300 / P6BP-301: lossless .plf reader and writer. Golden files live outside the repo.
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parsePlf, writePlf, writePlfBytes, findNode, getPair, setPair } from '../src/io/plf.ts';

let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };

const SYNTH = '(0||Root(view_name|Demo|note|\\A9 kept|source_fielKtask_type|Y)((0||UnknownNode(width|80)())(0||Damaged(PREDTASK183Crsrc_id|1)())))';

function roundTripBytes(name, raw) {
  let body = raw;
  if (name.endsWith('.plf') && raw.length >= 2 && raw[raw.length - 2] === 13 && raw[raw.length - 1] === 10) body = raw.subarray(0, raw.length - 2);
  const doc = parsePlf(body);
  if (doc.error) { ok(false, name + ' parse error at ' + doc.offset + ': ' + doc.error); return false; }
  const back = Buffer.from(writePlfBytes(doc));
  if (back.equals(body)) return true;
  let i = 0;
  while (i < back.length && i < body.length && back[i] === body[i]) i++;
  ok(false, name + ' mismatch at ' + i + ' raw=' + body.subarray(i, i + 40).toString('hex') + ' back=' + back.subarray(i, i + 40).toString('hex'));
  return false;
}

console.log('— synthetic —');
{
  const doc = parsePlf(SYNTH);
  ok(!doc.error && doc.kind === 'paren', 'paren synthetic parses');
  ok(writePlf(doc) === SYNTH, 'paren synthetic round-trips');
  ok(getPair(doc.root, 'note') === '\u00A9 kept', '\\\\A9 decodes to the copyright character');
  ok(writePlf(doc).includes('\\A9'), 'the source escape is kept');
  const unknown = findNode(doc.root, ['Root', 'UnknownNode']);
  const damaged = findNode(doc.root, 'Root/Damaged');
  ok(unknown && getPair(unknown, 'width') === '80', 'unknown node is kept and findable');
  ok(damaged && getPair(damaged, 'PREDTASK183Crsrc_id') === '1', 'damaged key is kept');
  ok(getPair(doc.root, 'source_fielKtask_type') === 'Y', 'damaged key on the root is kept');
  setPair(doc.root, 'view_name', 'Changed');
  const after = writePlf(doc);
  ok(after === SYNTH.replace('view_name|Demo', 'view_name|Changed'), 'setPair changes only that value');
  ok(after.includes('UnknownNode') && after.includes('PREDTASK183Crsrc_id') && after.includes('\\A9') && after.includes('source_fielKtask_type'), 'set leaves the unknown node, damaged key and escape');
}
{
  const nul = SYNTH + '\0';
  const doc = parsePlf(nul);
  ok(doc.nul === true && doc.kind === 'paren' && writePlf(doc) === nul, 'trailing NUL round-trips');
}
{
  const xml = '<GanttOptionsObject>\n\n  <Name>Tiny</Name>\n\n</GanttOptionsObject>';
  const doc = parsePlf(xml);
  ok(doc.kind === 'xml' && writePlf(doc) === xml, 'tiny XML round-trips');
}
{
  const low = '(0||L(t|\\a9)())';
  const doc = parsePlf(low);
  ok(writePlf(doc) === low && getPair(doc.root, 't') === '\u00A9', 'lowercase escape is kept and decoded');
  setPair(doc.root, 't', 'a|b(c)');
  ok(writePlf(doc) === '(0||L(t|a\\7Cb\\28c\\29)())', 'a set value escapes | ( )');
}
{
  const doc = parsePlf('(0||L(name|x)())');
  setPair(doc.root, 'name', 'x é\\ a|b (c)');
  ok(writePlf(doc) === '(0||L(name|x é\\5C a\\7Cb \\28c\\29)())', 'é stays raw and \\\\ | ( ) become \\\\5C \\\\7C \\\\28 \\\\29');
  doc.encoding = 'cp1252';
  doc.crlf = true;
  const bytes = Buffer.from(writePlfBytes(doc));
  const e9 = bytes.indexOf(0xE9);
  ok(bytes[bytes.length - 2] === 13 && bytes[bytes.length - 1] === 10 && e9 > 0 && bytes[e9 - 1] !== 0xC3, '.plf is cp1252 (é = E9) and ends with CRLF');
  const back = parsePlf(bytes);
  ok(!back.error && getPair(back.root, 'name') === 'x é\\ a|b (c)', 'a cp1252 .plf reads back the same text');
}
{
  const odd = '(0||L(onlykey)())';
  const doc = parsePlf(odd);
  ok(writePlf(doc) === odd && getPair(doc.root, 'onlykey') === null, 'odd pair keeps the bare key');
}
ok(writePlf(parsePlf('(0||()())\0')) === '(0||()())\0', 'empty paren node with NUL');
{
  const crlf = '(0||()())\r\n';
  const doc = parsePlf(crlf);
  ok(doc.crlf === true && writePlf(doc) === crlf, 'trailing CRLF round-trips');
}
{
  const e = parsePlf('');
  ok(e.kind === 'empty' && !e.error && writePlf(e) === '', 'blank input is empty');
  const z = parsePlf('\0');
  ok(z.kind === 'empty' && z.nul && writePlf(z) === '\0', 'lone NUL is empty');
}
{
  const cp = Buffer.concat([Buffer.from('(0||L(name|caf', 'ascii'), Buffer.from([0xE9]), Buffer.from(')())', 'ascii')]);
  const doc = parsePlf(cp);
  ok(doc.encoding === 'cp1252' && getPair(doc.root, 'name') === 'caf\u00e9' && Buffer.from(writePlfBytes(doc)).equals(cp), 'cp1252 byte round-trips');
  const utf = Buffer.from('(0||L(name|caf\u00e9)())', 'utf8');
  ok(Buffer.from(writePlfBytes(parsePlf(utf))).equals(utf), 'utf-8 non-ASCII byte round-trips');
}
{
  let threw = false;
  let bad;
  try { bad = parsePlf('(0||nope'); } catch { threw = true; }
  ok(!threw && bad && bad.error && typeof bad.offset === 'number', 'malformed input returns an error with an offset');
  ok(!!parsePlf(')))').error, 'a bare close returns an error');
  ok(!!parsePlf('(0||L()(junk))').error, 'junk children return an error');
  const deep = (n) => n === 0 ? '(0||L()())' : '(0||L()(' + deep(n - 1) + '))';
  ok(!parsePlf(deep(3)).error && writePlf(parsePlf(deep(3))) === deep(3), 'a shallow nest round-trips');
  ok(!!parsePlf(deep(80)).error, 'nesting past the cap returns an error');
  const big = Buffer.alloc(5 * 1024 * 1024 + 1);
  ok(!!parsePlf(big).error, 'over 5 MB returns an error');
}
{
  const src = readFileSync(new URL('../src/io/plf.ts', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/^import\s+.*from\s+['"]([^'"]+)['"]/gm)].map(m => m[1]);
  ok(imports.every(p => p.endsWith('ioWasmBridge.ts')) && !src.includes('workspace/') && !src.includes('DOMParser'), 'plf.ts imports only ioWasmBridge, no workspace or DOM');
}

const DEFAULT_PLF = 'G:\\My Drive\\(00) yravergework\\devSchedule\\PrimaveraP6\\docs\\p6-layout';
const dir = process.env.AIRL_PLF_DIR || DEFAULT_PLF;
console.log('— golden —');
if (!existsSync(dir)) {
  console.log('SKIP  golden corpus: folder missing (' + dir + '). Set AIRL_PLF_DIR to the p6-layout spec. CI skips this.');
} else {
  const files = [];
  const corpus = join(dir, 'corpus');
  const live = join(dir, 'samples-live');
  if (existsSync(corpus)) {
    for (const name of readdirSync(corpus)) if (name.endsWith('.txt')) files.push(join(corpus, name));
  }
  if (existsSync(live)) {
    for (const name of readdirSync(live)) if (/\.(plf|bin)$/i.test(name)) files.push(join(live, name));
  }
  files.sort();
  let good = 0;
  for (const p of files) {
    if (!statSync(p).isFile()) continue;
    if (roundTripBytes(p.slice(dir.length + 1), readFileSync(p))) good++;
  }
  console.log('round trip ' + good + '/' + files.length);
  ok(files.length > 0 && good === files.length, 'golden round trip ' + good + '/' + files.length);
}

console.log(fail ? '\n' + fail + ' FAILED' : '\nall passed');
process.exit(fail ? 1 : 0);
