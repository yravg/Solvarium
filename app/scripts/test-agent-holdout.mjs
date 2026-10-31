// Holdout of the agent eval sets and the gate of train-apply (roadmap learning-models, step 1).
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EVAL_CASES } from '../src/agent/evalset.js';
import { BROAD_CASES } from '../src/agent/evalset.broad.js';
import { split, isHoldout, gate, checkGate, readBaseline } from './lib-holdout.mjs';

let bad = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) bad++; };
const all = [...EVAL_CASES, ...BROAD_CASES], s = split(all), share = s.holdout.length / all.length;
ok(s.train.length + s.holdout.length === all.length && !s.train.some(c => isHoldout(c.q)), 'train and holdout are disjoint and complete');
ok(share > 0.15 && share < 0.35, 'holdout is about a quarter (' + s.holdout.length + ' of ' + all.length + ')');
ok(split(all).holdout.map(c => c.q).join() === s.holdout.map(c => c.q).join(), 'the split is frozen');
ok(split([{ q: 'a new case' }, ...all]).holdout.filter(c => c.q !== 'a new case').length === s.holdout.length, 'adding a case moves no old case');

const rows = [{ q: 'a', pass: true }, { q: 'b', pass: false }, { q: 'c', pass: false, pending: true }];
ok(gate(['a'], rows).ok, 'keeps what passed: accepted');
const g = gate(['a', 'b'], rows);
ok(!g.ok && g.lost.join() === 'b', 'a lost holdout case is refused and named');
ok(gate(['a'], rows).total === 2, 'a pending case does not count');

const r = await checkGate();
ok(r.ok, 'the current rule path holds the stored baseline (' + r.pass + ' of ' + r.total + ') ' + r.lost.slice(0, 3).join(' | '));
ok(readBaseline().length > 0, 'the baseline is not empty');
ok(!(await checkGate('no-such-file.json')).ok, 'no baseline file refuses');

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'train-apply.mjs');
const run = spawnSync(process.execPath, [script, 'gate'], { encoding: 'utf8' });
ok(run.status === 0 && /"ok": true/.test(run.stdout), 'train-apply gate reports it');
console.log(bad ? bad + ' FAILED' : 'all passed');
process.exit(bad ? 1 : 0);
