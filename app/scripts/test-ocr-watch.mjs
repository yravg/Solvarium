// OCR-02: the pure parts of the OCR update job (scripts/ocr-watch.mjs). Hand-computed values. Run: node scripts/test-ocr-watch.mjs
import assert from 'node:assert/strict';
import { cer, newer, plan, judge, MARGIN } from './ocr-watch.mjs';
import { readPin, validatePin } from './ocr-assets.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

console.log('character error rate');
eq(cer('14 days', '14 days'), 0, 'the same text: 0');
eq(cer('14 days', '14 doys'), 1 / 7, 'one wrong letter in 7: 1/7');
eq(cer('14 days', '4 days'), 1 / 7, 'one missing digit in 7: 1/7');
eq(cer('ab', 'ab  \n'), 0, 'whitespace is folded before comparing');
eq([cer('abc', ''), cer('', ''), cer('', 'x')], [1, 0, 1], 'nothing read: 1; nothing to read: 0; text where none is: 1');

console.log('versions');
ok(newer('7.0.1', '7.0.0') && newer('7.10.0', '7.9.9') && newer('8.0.0', '7.99.99'), 'numeric, not text, order');
ok(!newer('7.0.0', '7.0.0') && !newer('6.9.9', '7.0.0') && !newer(undefined, '7.0.0'), 'the same, an older or a missing version is not newer');

console.log('plan: what a candidate run would move');
const pin = readPin();
const same = plan(pin, { engine: pin.engine.version, lang: { version: pin.lang.version, integrity: pin.lang.integrity }, refs: {} }, { engine: pin.engine.version, core: pin.core.version });
eq([same.moves, same.refs], [[], []], 'nothing published: nothing moves');
const up = plan(pin, { lang: { version: '1.1.0', integrity: 'sha512-abc=' }, refs: { pdfcraft: 'v0.9.0' } }, { engine: '7.1.0', core: '7.0.3' });
eq(up.moves, ['tesseract.js 7.0.0 -> 7.1.0', 'tesseract.js-core 7.0.0 -> 7.0.3', '@tesseract.js-data/eng 1.0.0 -> 1.1.0'], 'engine, core and model move to the newer versions');
eq(up.refs, ['pdfcraft: not seen before -> v0.9.0'], 'a watched reference with a release is reported once');
ok(validatePin(up.pin) && up.pin.lang.integrity === 'sha512-abc=' && up.pin.seen.pdfcraft === 'v0.9.0' && pin.engine.version === '7.0.0', 'the new pin is valid, carries the new hash and what was seen; the old pin object is untouched');
eq(plan(up.pin, { refs: { pdfcraft: 'v0.9.0' } }, {}).refs, [], 'the same release is not reported twice');
eq(plan(pin, { lang: { version: '1.1.0' } }, { engine: '6.0.0' }).moves, [], 'a model with no integrity hash or an older engine never moves the pin');

console.log('judge: adopt only a real gain');
ok(MARGIN === 0.002, 'the margin is 0.2 points of character error rate');
eq(judge({ cer: 0.05, pages: 6 }, { cer: 0.03, pages: 6 }), { adopt: true, reason: 'character error rate 5.00 % -> 3.00 % on 6 synthetic scans' }, '5 % -> 3 %: adopt');
ok(!judge({ cer: 0.05, pages: 6 }, { cer: 0.05, pages: 6 }).adopt && !judge({ cer: 0.05, pages: 6 }, { cer: 0.0495, pages: 6 }).adopt, 'a tie, or a gain under the margin, keeps the pin');
ok(!judge({ cer: 0.03, pages: 6 }, { cer: 0.05, pages: 6 }).adopt, 'worse keeps the pin');
ok(/not comparable/.test(judge({ cer: 0.05, pages: 6 }, { cer: 0.01, pages: 5 }).reason) && /missing/.test(judge({ cer: 0.05, pages: 6 }, {}).reason) && !judge(null, null).adopt, 'runs that cannot be compared never adopt');

console.log('ocr watch: ' + n + ' checks ok');
