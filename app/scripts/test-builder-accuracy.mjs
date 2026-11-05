// SKA S5 / SKA-020: the builder accuracy benchmark. First it proves the scorer
// (src/agent/builderScore.js) discriminates: a reference vs itself is 100, and
// three targeted copies each drop exactly the one part they were built to break
// (a deleted phase → phases; an orphan start milestone → open ends; a doubled
// duration → CPM), while the unrelated parts stay full. Then it scores the
// sample-data builder (mockSpec, no model) on the three golden briefs and prints
// the table. The scores are folded into versions/ratchet.json by the ratchet's
// --update (it imports scripts/lib-builder-ratchet.mjs); a later score drop is red.
import * as E from '../src/engine/engine.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { checkSpec } from '../src/agent/scheduleBuilder.js';
import { scoreBuild } from '../src/agent/builderScore.js';
import { scoreAllBriefs } from './lib-builder-ratchet.mjs';

const TODAY = '2026-11-02';
const schedule = scheduleApi({ E });
const build = (spec) => { const r = checkSpec(schedule, spec, { detail: 'activities', lang: 'en' }, TODAY); return { spec, project: r.project, problems: r.problems }; };

let fail = 0;
const check = (name, cond, got) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`); };

// A small synthetic reference with 3 phases, clean logic, two key sequences.
const SC = {
  name: 'SC', workdays: 5, wbs: ['Substructure', 'Superstructure', 'Finish'],
  sequences: [['A', 'B'], ['B', 'C']],
  activities: [
    { id: 'S', name: 'Start', wbs: 'Substructure', dur: 0, preds: [] },
    { id: 'A', name: 'Earth', wbs: 'Substructure', dur: 5, preds: ['S'] },
    { id: 'B', name: 'Frame', wbs: 'Superstructure', dur: 4, preds: ['A'] },
    { id: 'C', name: 'Clad', wbs: 'Superstructure', dur: 3, preds: ['B'] },
    { id: 'D', name: 'Yard', wbs: 'Finish', dur: 2, preds: ['A'] },
    { id: 'F', name: 'Handover', wbs: 'Finish', dur: 0, preds: ['C', 'D'] },
  ],
};
const clone = () => JSON.parse(JSON.stringify(SC));

const ref = build(SC);
check('reference scores 100 against itself', scoreBuild(ref, ref).score === 100, scoreBuild(ref, ref).score);
check('every part is full for the reference', Object.values(scoreBuild(ref, ref).parts).every(v => v === 1), JSON.stringify(scoreBuild(ref, ref).parts));

// 1. deleted phase (relabel, keep logic / durations / count)
{
  const g = clone();
  g.wbs = ['Substructure', 'Finish'];
  for (const a of g.activities) if (a.wbs === 'Superstructure') a.wbs = 'Substructure';
  const s = scoreBuild(ref, build(g));
  check('deleted phase drops the phases part', s.parts.phases < 1, `phases ${s.parts.phases}`);
  check('deleted phase leaves openEnds, cpm and count full', s.parts.openEnds === 1 && s.parts.cpm === 1 && s.parts.count === 1, JSON.stringify(s.parts));
  check('deleted phase lowers the total', s.score < 100, s.score);
}
// 2. broken link (an orphan start milestone wired only into the finish)
{
  const g = clone();
  g.activities.push({ id: 'X', name: 'Survey', wbs: 'Finish', dur: 0, preds: [] });
  g.activities.find(a => a.id === 'F').preds = ['C', 'D', 'X'];
  const s = scoreBuild(ref, build(g));
  check('broken link drops the openEnds part', s.parts.openEnds === 0, `openEnds ${s.parts.openEnds}`);
  check('broken link leaves phases, cpm and count full', s.parts.phases === 1 && s.parts.cpm === 1 && s.parts.count === 1, JSON.stringify(s.parts));
  check('broken link lowers the total', s.score < 100, s.score);
}
// 3. doubled duration
{
  const g = clone();
  g.activities.find(a => a.id === 'B').dur = 8;
  const s = scoreBuild(ref, build(g));
  check('doubled duration drops the cpm part', s.parts.cpm < 1, `cpm ${s.parts.cpm}`);
  check('doubled duration leaves phases, openEnds and count full', s.parts.phases === 1 && s.parts.openEnds === 1 && s.parts.count === 1, JSON.stringify(s.parts));
  check('doubled duration lowers the total', s.score < 100, s.score);
}

console.log('\nsample-data builder vs the golden briefs');
console.log('brief              score  phases count openEnds cpm sequences dcma');
const results = await scoreAllBriefs();
for (const r of results) {
  const p = r.parts;
  console.log(`${r.id.padEnd(16)}  ${String(r.score).padStart(3)}/100  ${[p.phases, p.count, p.openEnds, p.cpm, p.sequences, p.dcma].map(v => String(v).padStart(4)).join(' ')}`);
}
const sum = results.reduce((s, r) => s + r.score, 0);
console.log(`\nbuilder: ${sum} / ${100 * results.length} across ${results.length} briefs (sample data, no model)`);

if (fail) { console.log(`\nFAILED ${fail} check(s)`); process.exit(1); }
console.log('builder accuracy scorer checks pass.');
