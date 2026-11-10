// test:autoresearch — the autoresearch loop (app/autoresearch/): prepare.evaluate's shape, a no-op baseline train.mjs, the keep / revert
// decision, the results.tsv row format, the broad eval set's ids against the demo, and every negative case asking instead of editing.
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { EVAL_CASES } from '../src/agent/evalset.js';
import { BROAD_CASES, FAMILIES, runBroad, broadRulesAnswer, scoreBroad, isGenerative } from '../src/agent/evalset.broad.js';
import { CLARIFY_KIND, GENERATIVE_KINDS, GENERATIVE_FIELDS, EDIT_KINDS } from '../src/agent/intents.js';
import * as T from '../autoresearch/train.mjs';
import { evaluate } from '../autoresearch/prepare.mjs';
import { split } from './lib-holdout.mjs';
import { better, logRow, HEADER, step, FILES, readBest, experimentName } from '../autoresearch/loop.mjs';

let pass = 0, fail = 0;
const ok = (c, m, d = '') => { if (c) pass++; else fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m + (c || !d ? '' : '  — ' + d)); };
const p = E.buildConstruction();
const ids = new Set(p.activities.map(a => a.id)), res = new Set(p.resources.map(r => r.id));

// ---- broad set contract
ok(BROAD_CASES.length >= 60, `broad set has ${BROAD_CASES.length} cases (>= 60)`);
const byFam = Object.fromEntries(FAMILIES.map(f => [f, BROAD_CASES.filter(c => c.family === f).length]));
console.log('      families: ' + Object.entries(byFam).map(([f, n]) => f + ' ' + n).join(', '));
for (const f of ['offshore', 'indonesian', 'abbrev', 'relative', 'scope', 'negative', 'generative']) ok(byFam[f] > 0, `family ${f} present`);
ok(byFam.generative >= 20, `generative family has ${byFam.generative} cases (>= 20)`);
ok(BROAD_CASES.every(c => (c.ids || []).every(i => ids.has(i))), 'every broad id exists in the demo', BROAD_CASES.filter(c => (c.ids || []).some(i => !ids.has(i))).map(c => c.q).join(' | '));
ok(BROAD_CASES.every(c => c.kind === CLARIFY_KIND || isGenerative(c) || (EDIT_KINDS.includes(c.kind) && c.ids && c.ids.length)), 'every edit case has a kind the engine supports and a scope');
ok(new Set(BROAD_CASES.map(c => c.q)).size === BROAD_CASES.length, 'no duplicate questions in the broad set');
ok(!EVAL_CASES.some(c => BROAD_CASES.some(b => b.q === c.q)), 'broad set does not repeat a core case');
const gen = BROAD_CASES.filter(isGenerative);
ok(gen.every(c => GENERATIVE_KINDS.includes(c.kind) && c.intent && GENERATIVE_FIELDS[c.kind].every(f => f in c.intent)), 'generative cases carry every field of their intent shape');
ok(gen.every(c => (c.intent.ids || []).every(i => ids.has(i)) && (!c.intent.res || res.has(c.intent.res)) && (!c.intent.like || res.has(c.intent.like)) && (!c.intent.a || ids.has(c.intent.a)) && (!c.intent.b || ids.has(c.intent.b))), 'generative intents name real activities / resources');
ok(gen.every(c => c.pending === true), 'generative cases are marked pending until the agent implements them (counted, not failed)');

// ---- negatives: never an edit (with the current train.mjs)
const neg = BROAD_CASES.filter(c => c.kind === CLARIFY_KIND);
for (const c of neg) { const got = broadRulesAnswer(p, c); ok(scoreBroad(c, got).pass, `negative asks, not edits: "${c.q}"`, got ? JSON.stringify(got) : ''); }
ok(scoreBroad(neg[0], { kind: 'add_duration_days', value: 3, ids: ['A7'] }).pass === false, 'scoring: an edit on a negative case fails');
ok(scoreBroad(gen[0], null).pending === true && scoreBroad(gen[0], null).pass === false, 'scoring: an unanswered pending generative case is pending, not a plain miss');
ok(scoreBroad(gen[0], { kind: gen[0].kind, ...gen[0].intent }).pass, 'scoring: the exact generative intent passes');
ok(!scoreBroad(gen[0], { kind: gen[0].kind, ...gen[0].intent, cap: 99 }).pass, 'scoring: a generative intent with a wrong field fails');

// ---- prepare.evaluate shape + per-family breakdown
const r = await evaluate({ mode: 'rules' });
ok(typeof r.score === 'number' && typeof r.passed === 'number' && typeof r.total === 'number' && Array.isArray(r.perCase), 'evaluate returns { score, passed, total, perCase }');
ok(r.parts.rules && r.parts.broad && r.parts.generative && 'pending' in r.parts.generative && 'implemented' in r.parts.generative, 'evaluate has rules / broad / generative parts with pending + implemented');
ok(FAMILIES.every(f => r.families[f]), 'evaluate reports every family');
ok(r.perCase.every(c => 'set' in c && 'family' in c && 'q' in c && 'pass' in c && 'pending' in c), 'perCase rows carry set, family, q, pass, pending');
ok(r.side === 'holdout' && r.parts.rules.pass === r.parts.rules.total && r.parts.rules.total === split(EVAL_CASES).holdout.length, 'core holdout passes all under the current train.mjs (test:agent contract)', JSON.stringify(r.parts.rules));
ok(r.score === r.parts.rules.pct + r.parts.broad.pct + (r.parts.generative.implemented ? r.parts.generative.pct : 0), 'composite = rules % + broad % (+ generative % once implemented)');
ok(r.budget && r.budget.s > 0 && r.budget.timedOut === false, 'budget recorded and not exhausted');
ok(r.counts.core === split(EVAL_CASES).holdout.length && r.counts.broad === split(BROAD_CASES).holdout.length, 'counts: the holdout side of the core and broad sets');

// ---- baseline train.mjs is a no-op: empty tables leave the message and the prompt untouched
const saved = { rw: T.rulePatch.rewrites.slice(), cl: T.rulePatch.clarify.slice(), ex: T.promptPatch.examples.slice(), sx: T.promptPatch.systemExtra, sn: T.promptPatch.schemaNote };
T.rulePatch.rewrites.length = 0; T.rulePatch.clarify.length = 0; T.promptPatch.examples.length = 0; T.promptPatch.systemExtra = ''; T.promptPatch.schemaNote = '';
ok(T.normalizeMessage('Extend #A7 by 2w', p) === 'Extend #A7 by 2w', 'baseline normalizeMessage is identity');
ok(T.clarifyReason({ raw: 'Extend #A7 by 2 or 3 days' }) === '', 'baseline clarifyReason is empty');
ok(T.promptAdditions().guideExtra === '' && T.promptAdditions().systemExtra === '', 'baseline promptAdditions are empty');
const { runEval, rulesAnswer } = await import('../src/agent/evalset.js');
const core0 = await runEval(q => rulesAnswer(p, q));
ok(core0.pass === 37, 'with empty tables the core set is still 37/37 (agent.js alone)');
T.rulePatch.rewrites.push(...saved.rw); T.rulePatch.clarify.push(...saved.cl); T.promptPatch.examples.push(...saved.ex); T.promptPatch.systemExtra = saved.sx; T.promptPatch.schemaNote = saved.sn;
// mentions are never rewritten
T.rulePatch.rewrites.push({ re: /A7/g, to: 'A8' });
ok(T.normalizeMessage('Extend #A7 by A7', p) === 'Extend #A7 by A8', 'rewrites never touch a #mention');
T.rulePatch.rewrites.pop();

// ---- keep / revert decision
const b = { score: 190, fp: 1, bytes: 100, passing: ['core:a', 'broad:b'] };
ok(better({ score: 195, fp: 1, bytes: 120, passing: ['core:a', 'broad:b', 'broad:c'] }, b).keep, 'higher score keeps');
ok(!better({ score: 185, fp: 0, bytes: 90, passing: ['core:a', 'broad:b'] }, b).keep, 'lower score discards');
ok(!better({ score: 199, fp: 0, bytes: 90, passing: ['broad:b', 'broad:c', 'broad:d'] }, b).keep, 'a higher score that loses a passing case discards (never drop an existing pass)');
ok(better({ score: 190, fp: 0, bytes: 120, passing: ['core:a', 'broad:b'] }, b).keep, 'equal score with fewer false positives keeps');
ok(better({ score: 190, fp: 1, bytes: 80, passing: ['core:a', 'broad:b'] }, b).keep, 'equal score and fp with a shorter file keeps (simplicity)');
ok(!better({ score: 190, fp: 1, bytes: 100, passing: ['core:a', 'broad:b'] }, b).keep, 'equal everything discards');

// ---- results.tsv row format
const dir = mkdtempSync(join(tmpdir(), 'ar-test-'));
try {
  const tsv = join(dir, 'results.tsv');
  const row = logRow({ results: tsv, trainSha: 'abc1234/def5678', mode: 'rules', r, status: 'keep', description: 'unit\ttest\nrow' });
  const lines = readFileSync(tsv, 'utf8').trim().split('\n');
  ok(lines[0] === HEADER && lines.length === 2, 'results.tsv gets the header once, then one row');
  ok(row.split('\t').length === HEADER.split('\t').length, 'row has one cell per header column');
  ok(!/unit\tte/.test(row) && /unit test row/.test(row), 'tabs and newlines in the description are flattened');
  const cells = row.split('\t');
  ok(/^\d{4}-\d{2}-\d{2}T/.test(cells[0]) && cells[1] === 'abc1234/def5678' && cells[9] === 'keep' && cells[4] === `${r.parts.rules.pass}/${r.parts.rules.total}`, 'timestamp, sha, status, rules cells');

  // ---- loop step keeps a better file and reverts a worse one (bookkeeping in the temp dir; train.mjs itself is restored at the end)
  const real = readFileSync(FILES.train, 'utf8');
  const files = { ...FILES, results: tsv, best: join(dir, 'best.json'), snapshot: join(dir, 'best.snapshot.mjs') };
  try {
    const s0 = step({ mode: 'rules', description: 'baseline', files });
    ok(s0.status === 'keep' && existsSync(files.best) && existsSync(files.snapshot), 'first step records the baseline (keep + snapshot)');
    const best0 = readBest(files.best);
    // a worse file: a rewrite that breaks the core set
    writeFileSync(FILES.train, real.replace('rewrites: [', "rewrites: [\n    { re: /\\bweek\\b/gi, to: 'fortnight' },"));
    const s1 = step({ mode: 'rules', description: 'break weeks', files });
    ok(s1.status === 'discard' && /regression|≤/.test(s1.why), 'a worse file is discarded', s1.why);
    ok(readFileSync(FILES.train, 'utf8') === real, 'and train.mjs is reverted to the kept snapshot');
    ok(readBest(files.best).score === best0.score, 'best.json unchanged after a discard');
    // a crash: syntax error
    writeFileSync(FILES.train, real + '\nthis is not javascript');
    const s2 = step({ mode: 'rules', description: 'syntax error', files });
    ok(s2.status === 'crash' && readFileSync(FILES.train, 'utf8') === real, 'a crashing file is logged as crash and reverted');
    const rows = readFileSync(tsv, 'utf8').trim().split('\n');
    ok(rows.length === 5 && rows[3].split('\t')[9] === 'discard' && rows[4].split('\t')[9] === 'crash', 'results.tsv has baseline, discard and crash rows');
  } finally { writeFileSync(FILES.train, real); }
} finally { rmSync(dir, { recursive: true, force: true }); }

// ---- the committed best.json agrees with the committed train.mjs
const best = readBest();
ok(best && best.score === r.score && best.fp === r.fp, `committed best.json (${best && best.score}) matches the current train.mjs score (${r.score})`);
ok(typeof experimentName() === 'string' && experimentName().length > 0, 'train.mjs names its experiment');
ok(readFileSync(FILES.results, 'utf8').startsWith(HEADER), 'committed results.tsv starts with the header');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
