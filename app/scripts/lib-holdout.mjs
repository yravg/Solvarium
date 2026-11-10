// Frozen holdout of the agent eval sets (roadmap learning-models, step 1). A case's side comes from a hash of its question, so adding a case never moves an old one.
// The gate: a version that loses a holdout case passed by the baseline is refused. Baseline file: src/agent/versions/holdout-baseline.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { EVAL_CASES, runEval, rulesAnswer } from '../src/agent/evalset.js';
import { BROAD_CASES, runBroad, broadRulesAnswer } from '../src/agent/evalset.broad.js';

export const BASELINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'agent', 'versions', 'holdout-baseline.json');

function fnv1a(s) { let h = 0x811c9dc5; for (const ch of s) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return h; }
export const isHoldout = (q) => fnv1a(q) % 4 === 0;
export const split = (cases) => ({ train: cases.filter(c => !isHoldout(c.q)), holdout: cases.filter(c => isHoldout(c.q)) });

// rows: [{ q, pass, pending? }]. A pending case (generative kind not built yet) neither counts nor gates.
// Apply rule (learning-models rules): a change is applied only when it loses no holdout case that passed (lost) AND gains at least one
// holdout case the current model does not pass (gained). A change that gains nothing is refused: the gate never passes by being absent.
export function gate(baseline, rows) {
  const passed = new Set(rows.filter(r => r.pass).map(r => r.q)), scored = rows.filter(r => !r.pending), base = new Set(baseline);
  const lost = baseline.filter(q => !passed.has(q));
  const gained = scored.filter(r => r.pass && !base.has(r.q)).map(r => r.q);
  const error = lost.length ? `loses ${lost.length} holdout case(s) that passed` : gained.length ? '' : 'no gain on the holdout: the change does not beat the current model';
  return { ok: !lost.length && gained.length > 0, lost, gained, error, pass: passed.size, total: scored.length };
}

// The rule path on the holdout of both sets.
export async function runHoldout() {
  const p = E.buildConstruction();
  const core = await runEval(q => rulesAnswer(p, q), split(EVAL_CASES).holdout);
  const broad = await runBroad(c => broadRulesAnswer(p, c), split(BROAD_CASES).holdout);
  return [...core.rows, ...broad.rows];
}
export const readBaseline = (file = BASELINE) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).pass || []; } catch { return null; } };
export async function writeBaseline(file = BASELINE) {
  const rows = await runHoldout(), pass = rows.filter(r => r.pass).map(r => r.q).sort();
  fs.writeFileSync(file, JSON.stringify({ note: 'holdout cases the current rule path passes; refresh only with train-apply baseline, on purpose', pass }, null, 1) + '\n');
  return pass.length;
}
// The check before a snapshot. No baseline file refuses too: the gate must not pass by being absent.
export async function checkGate(file = BASELINE) {
  const base = readBaseline(file);
  if (!base) return { ok: false, lost: [], pass: 0, total: 0, error: 'no holdout baseline: run node scripts/train-apply.mjs baseline' };
  return gate(base, await runHoldout());
}
