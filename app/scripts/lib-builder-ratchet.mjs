// SKA S5 helper shared by scripts/test-builder-accuracy.mjs and the ratchet
// (scripts/test-agent-ratchet.mjs imports it as ./lib-builder-ratchet.mjs).
// Runs the SAMPLE-DATA builder (mockSpec, no model) on every golden brief and
// scores the result with src/agent/builderScore.js. Returns the per-brief
// scores and the aggregate the ratchet guards.
// Re-baselined 2026-11-08 by the owner (217 -> 49 of 300): with B4 the sample builder returns the detected industry pack's full reference
// schedule (30-40 activities), which this 12-activity toy-brief score rates low; the industry-aware planner checks
// (scripts/test-skedy-b4.mjs, every pack 89-100) are the builder's main gate now. Floors rise again from 49.
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { generate } from '../src/agent/scheduleBuilder.js';
import { BUILDER_BRIEFS, referenceBuilt } from '../src/agent/samples/builderBriefs.js';
import { scoreBuild } from '../src/agent/builderScore.js';

const TODAY = '2026-11-02';
const schedule = scheduleApi({ E });

/** score every brief's reference against the sample builder's output. */
export async function scoreAllBriefs() {
  const out = [];
  for (const brief of BUILDER_BRIEFS) {
    const reference = referenceBuilt(brief, schedule);
    const got = await generate({ schedule, answers: { ...brief.answers, detail: 'activities' }, lang: 'en', today: TODAY });
    if (!got.project || (got.problems || []).length) { out.push({ id: brief.id, score: 0, problems: got.problems, parts: {} }); continue; }
    const s = scoreBuild(reference, { spec: got.spec, project: got.project });
    out.push({ id: brief.id, score: s.score, parts: s.parts, ref: s.ref, got: s.got });
  }
  return out;
}

/** the ratchet BUILDER set: pass = summed score, total = 100 per brief. */
export async function computeBuilderSet() {
  const results = await scoreAllBriefs();
  return { pass: results.reduce((s, r) => s + r.score, 0), total: 100 * results.length, pending: 0 };
}
