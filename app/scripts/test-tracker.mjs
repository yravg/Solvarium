// Feature tracker (tools/tracker.mjs): the checks on the data, the digest, and the seed swap in the page. Commit evidence is checked by `node tools/tracker.mjs --check`, not here: CI clones are shallow.
// Run: node scripts/test-tracker.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, PAGE, validate, digest, swapSeed, readSeed } from '../../tools/tracker.mjs';

const f = (o) => ({ slug: 'a', title: 'A', stage: 'dev', next: 'x', evidence: [], ...o });
const data = (features, actions = []) => ({ seedId: '2026-11-02', features, actions });

assert.deepEqual(validate(data([f()])), [], 'a good row passes');
assert.match(validate(data([f({ stage: 'done' })]))[0], /stage/, 'unknown stage');
assert.match(validate(data([f({ focus: 'maybe' })]))[0], /focus/, 'unknown focus');
assert.deepEqual(validate(data([f({ focus: 'park' })])), [], 'a known focus passes');
assert.match(validate(data([f(), f()]))[0], /duplicate/, 'duplicate slug');
assert.match(validate(data([f({ stage: 'new' })]))[0], /commit/, 'new needs a commit');
assert.match(validate(data([f({ next: '', blocker: '' })]))[0], /next step/, 'dev needs a next step or a blocker');
assert.match(validate(data([f({ done: 3, total: 2 })]))[0], /above total/, 'done above total');
assert.match(validate(data([f({ done: 3 })]))[0], /go together/, 'done without total');
assert.match(validate(data([f({ handoff: 'x.md' })]), () => false)[0], /no file/, 'missing handoff');
assert.deepEqual(validate(data([f({ handoff: 'x.md', handoffOnBranch: true })]), () => false), [], 'a handoff on a branch is allowed');
assert.match(validate(data([f()], [{ what: 'w', unblocks: ['b'] }]))[0], /unknown feature/, 'action on an unknown feature');
assert.match(validate({ seedId: 'x', features: [] })[0], /seedId/, 'seedId must be a date');

const old = data([f({ done: 1, total: 4 }), f({ slug: 'b', title: 'B' }), f({ slug: 'c', title: 'C' })]);
const now = data([f({ done: 2, total: 4 }), f({ slug: 'b', title: 'B', stage: 'new' }), f({ slug: 'd', title: 'D', stage: 'soon' })]);
assert.deepEqual(digest(old, now), ['steps: A, 1 to 2 of 4', 'moved: B, dev to new', 'added: D (soon)', 'removed: C'], 'digest');

const page = '<script>\n/*SEED_BEGIN*/\nvar SEED_DATA={};\n/*SEED_END*/\n</script>';
const out = swapSeed(page, data([f({ note: '</script>' })]));
assert.ok(!out.includes('note":"</script>'), 'a closing tag in the data cannot end the script');
assert.equal(readSeed(out).features[0].note, '</script>', 'the seed reads back');
assert.equal(readSeed(swapSeed(page.replace(/\n/g, '\r\n'), data([f()]))).features[0].slug, 'a', 'a CRLF checkout works');
assert.throws(() => swapSeed('<p>', {}), /SEED/, 'a page with no block throws');

const real = JSON.parse(readFileSync(DATA, 'utf8'));
assert.deepEqual(validate(real, (p) => existsSync(join('..', p))), [], 'the committed data passes');
assert.deepEqual(readSeed(readFileSync(PAGE, 'utf8')), real, 'the page carries the committed data: run node tools/tracker.mjs');
console.log('test-tracker: all passed');
