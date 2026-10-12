// Item 5: the enumerated values of a user field (the text after a field-dictionary entry, ended by ff ff ff 7f) must not run on into binary table data when that
// end marker is missing. Real defect seen once on an owner's road project (binary column bytes read as enumerated values, F49 over the size guard); that file is not in
// the probe pack, so this builds the shape by hand: 3 adjacent dictionary entries, the middle one without its marker.
import { parseDictionaries } from '../src/io/sprj.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const u16 = (n) => [n & 255, n >> 8];
const str = (t) => [...Buffer.from(t, 'latin1')];
const rec = (tag, t) => [tag, 0, 5, 0, ...u16(t.length), ...str(t)]; // 01|02 00 05 00 <len> <text>
/** one 0x67 dictionary entry: header, code, caption, tag/typ tail, then the enumerated values and (unless `open`) the ff ff ff 7f end marker */
const entry = (code, enums, open) => [0x67, 0, 0x24, 0, 0, 0, ...rec(1, code), ...rec(2, code.toUpperCase()), ...u16(0xFC00), ...u16(0x0105), 0x0a, 0, 0, 0, 0, 0x04, 0, 0,
  ...enums.flatMap((v) => [...u16(v.length), ...str(v)]), ...(open ? [] : [0xff, 0xff, 0xff, 0x7f])];
const bytes = Uint8Array.from([...new Array(16).fill(0), ...entry('zone', ['North', 'South']), ...entry('open', [], true), ...entry('size', ['S', 'M', 'L']), ...new Array(40).fill(0xAB)]);
const { entries } = parseDictionaries(bytes, Buffer.from(bytes).toString('latin1'));
const by = Object.fromEntries(entries.map((e) => [e.code, e]));
check(entries.length === 3, `3 dictionary entries found, got ${entries.length}`);
check(by.zone && by.zone.enums.join() === 'North,South' && by.size && by.size.enums.join() === 'S,M,L', 'values that end with the marker are read as before');
check(by.open && by.open.enums.length === 0, `an entry without its end marker keeps no garbage values (got ${by.open && by.open.enums.length})`);
check(by.open && by.size && by.open.end === by.size.off, 'the open entry stops where the next entry begins, so the dictionary run stays whole');
console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
