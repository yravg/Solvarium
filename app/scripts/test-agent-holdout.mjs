// Holdout of the agent eval sets and the gate of train-apply (roadmap learning-models, step 1).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EVAL_CASES } from '../src/agent/evalset.js';
import { BROAD_CASES } from '../src/agent/evalset.broad.js';
import fs from 'node:fs';
import { split, isHoldout, gate, checkGate, readBaseline } from './lib-holdout.mjs';
import { getAutoApply } from '../src/agent/liveTrain.js';
import { evaluate } from '../autoresearch/prepare.mjs';

let bad = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) bad++; };
const all = [...EVAL_CASES, ...BROAD_CASES], s = split(all), share = s.holdout.length / all.length;
ok(s.train.length + s.holdout.length === all.length && !s.train.some(c => isHoldout(c.q)), 'train and holdout are disjoint and complete');
ok(share > 0.15 && share < 0.35, 'holdout is about a quarter (' + s.holdout.length + ' of ' + all.length + ')');
ok(split(all).holdout.map(c => c.q).join() === s.holdout.map(c => c.q).join(), 'the split is frozen');
ok(split([{ q: 'a new case' }, ...all]).holdout.filter(c => c.q !== 'a new case').length === s.holdout.length, 'adding a case moves no old case');

const rows = [{ q: 'a', pass: true }, { q: 'b', pass: false }, { q: 'c', pass: false, pending: true }];
ok(!gate(['a'], rows).ok && gate(['a'], rows).gained.length === 0, 'a change that gains nothing on the holdout is refused (no gain)');
const g = gate(['a', 'b'], rows);
ok(!g.ok && g.lost.join() === 'b', 'a lost holdout case is refused and named');
ok(gate(['a'], rows).total === 2, 'a pending case does not count');
const beat = gate(['a'], [{ q: 'a', pass: true }, { q: 'b', pass: true }, { q: 'c', pass: false }]);
ok(beat.ok && beat.gained.join() === 'b' && beat.lost.length === 0, 'a change that beats the current model and loses no case is accepted');

const r = await checkGate();
ok(!r.ok && r.lost.length === 0 && r.gained.length === 0, 'the current rule path holds the stored baseline and gains nothing, so it is not applied (' + r.pass + ' of ' + r.total + ') ' + r.lost.slice(0, 3).join(' | '));
ok(readBaseline().length > 0, 'the baseline is not empty');
ok(!(await checkGate('no-such-file.json')).ok, 'no baseline file refuses');

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'train-apply.mjs');
const run = spawnSync(process.execPath, [script, 'gate'], { encoding: 'utf8' });
ok(run.status === 2 && /"ok": false/.test(run.stdout) && /no gain/.test(run.stdout), 'train-apply gate reports the no-gain refusal');
const snap = spawnSync(process.execPath, [script, 'snapshot', '--summary', 'holdout test: no gain'], { encoding: 'utf8' });
ok(snap.status === 2 && /"refused": "holdout"/.test(snap.stderr), 'train-apply snapshot refuses a change that gains nothing and writes no version');
const manifest = JSON.parse(fs.readFileSync(new URL('../src/agent/versions/manifest.json', import.meta.url), 'utf8'));
ok(manifest.autoApply === false && getAutoApply() === false, 'autoApply is off by default (manifest and getAutoApply)');
const scored = await evaluate({ mode: 'rules' });
ok(scored.perCase.length > 0 && scored.perCase.every(c => isHoldout(c.q)), 'autoresearch scores on the holdout side only (' + scored.perCase.length + ' cases)');
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
