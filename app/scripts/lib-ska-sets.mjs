// SKA shared scorer: the per-set { pass, total, pending } that the ratchet guards
// and the weekly report prints. One source so the two never disagree.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as E from '../src/engine/engine.js';
import { EVAL_CASES, runEval, rulesAnswer, DASH_CASES, scoreDashCase, dashAnswer, dashCaseBoard } from '../src/agent/evalset.js';
import { BROAD_CASES, runBroad, broadRulesAnswer } from '../src/agent/evalset.broad.js';
import { REALWORLD_CASES, caseQuestion, scoreCase } from '../src/agent/evalset.realworld.js';

export const RATCHET_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'agent', 'versions', 'ratchet.json');

export async function computeSets() {
  const p = E.buildConstruction();
  const core = await runEval(q => rulesAnswer(p, q), EVAL_CASES);
  const broad = await runBroad(c => broadRulesAnswer(p, c), BROAD_CASES);
  const cpm = E.solveCPM(p);
  let dashPass = 0;
  for (const c of DASH_CASES) if (scoreDashCase(c, dashAnswer(p, cpm, dashCaseBoard(c), c.q)).pass) dashPass++;
  let rwPass = 0, rwPending = 0;
  for (const c of REALWORLD_CASES) {
    const got = rulesAnswer(p, caseQuestion(c));
    if (c.pending) {
      const promoted = !!(got && got.ids && got.ids.length && scoreCase(c, got).pass);
      if (promoted) rwPass++; else rwPending++;
    } else if (scoreCase(c, got).pass) rwPass++;
  }
  const sets = {
    EVAL_CASES: { pass: core.pass, total: EVAL_CASES.length, pending: 0 },
    BROAD_CASES: { pass: broad.pass, total: BROAD_CASES.length, pending: broad.pendingCount },
    DASH_CASES: { pass: dashPass, total: DASH_CASES.length, pending: 0 },
    REALWORLD_CASES: { pass: rwPass, total: REALWORLD_CASES.length, pending: rwPending },
  };
  if (fs.existsSync(RATCHET_FILE)) {
    try {
      const builder = await import('./lib-builder-ratchet.mjs');
      const b = await builder.computeBuilderSet(p);
      if (b) sets.BUILDER = b;
    } catch { /* builder not scored yet */ }
  }
  return sets;
}
