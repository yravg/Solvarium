// keyActivate (util/keyActivate.js): Enter / Space on the element runs the click handler once; a key from a child (an input in a
// row) keeps its own meaning; other keys do nothing.
import assert from 'node:assert/strict';
import { keyActivate } from '../src/util/keyActivate.js';

let n = 0, ran = 0, prevented = 0;
const row = {}, input = {};
const ev = (key, target, current = row) => ({ key, target, currentTarget: current, preventDefault() { prevented++; } });
const h = keyActivate(() => ran++);
h(ev('Enter', row)); assert.equal(ran, 1); n++;
h(ev(' ', row)); assert.equal(ran, 2); n++;
assert.equal(prevented, 2, 'Space must not scroll the page'); n++;
h(ev(' ', input)); h(ev('Enter', input)); assert.equal(ran, 2, 'a key typed in a child is left alone'); assert.equal(prevented, 2); n += 2;
h(ev('a', row)); h(ev('Tab', row)); assert.equal(ran, 2, 'other keys do nothing'); n++;
keyActivate(null)(ev('Enter', row)); n++;
console.log(`key-activate: ${n} checks passed`);
