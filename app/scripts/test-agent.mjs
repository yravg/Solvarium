// Headless checks for the scheduling-agent pipeline against the construction
// dataset: intent parsing, scoping, proposal edits, apply + replan.
import * as E from '../src/engine/engine.js';
import * as A from '../src/agent/agent.js';

let fail = 0;
const check = (name, cond, got) => {
  if (!cond) fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${got !== undefined ? '  → ' + got : ''}`);
};

const p = E.buildConstruction();

// 1. duration % over a name scope ("all #Piling activities" → A7, A8)
{
  const r = A.resolveEditIntent(p, 'Add 50% to the duration of all #Piling activities');
  const ids = r.proposal ? r.proposal.edits.map(e => e.activityId).sort() : [];
  check('add 50% to all piling', r.ok && ids.join(',') === 'A7,A8', JSON.stringify(ids));
  const e7 = r.proposal.edits.find(e => e.activityId === 'A7');
  check('A7 9d → 14d (rounded ×1.5)', e7.before === 9 && e7.after === 14, `${e7.before}→${e7.after}`);
}

// 2. lag after every piling activity → one edit per outgoing edge
{
  const r = A.resolveEditIntent(p, 'Add 3 days lag after every #Piling activity');
  const ok = r.ok && r.proposal.edits.every(e => e.field === 'lag_after' && e.after - e.before === 3);
  check('lag after every piling', ok, r.proposal ? r.proposal.edits.map(e => e.activityId + '>' + e.relatedId).join(' ') : 'none');
}

// 3. delay WBS phase → lag on incoming links of that phase's activities
{
  const r = A.resolveEditIntent(p, 'Delay #Superstructure by 10 days');
  const ids = new Set(r.proposal.edits.map(e => e.activityId));
  const phase = new Set(p.activities.filter(a => a.wbs === 'Superstructure').map(a => a.id));
  check('delay superstructure scoped to phase', r.ok && [...ids].every(i => phase.has(i)), [...ids].join(','));
}

// 4. weather downtime default 5 days
{
  const r = A.resolveEditIntent(p, "what if there's weather downtime during piling");
  check('weather downtime → delay 5d', r.kind === 'delay_start' && r.value === 5, r.kind + ' ' + r.value);
}

// 5. apply + replan grows the CPM makespan
{
  const r = A.resolveEditIntent(p, 'Add 50% to the duration of all #Piling activities');
  const before = E.solveCPM(p);
  const edited = A.applyEdits(p, r.proposal.edits);
  const proj = { ...edited, calendars: p.calendars, horizon: p.horizon };
  const after = E.solveCPM(proj);
  check('replan after accept increases duration', after.ok && after.makespan > before.makespan, `${before.makespan} → ${after.makespan}`);
  check('original project untouched', p.activities.find(a => a.id === 'A7').dur === 9);
}

// 6. queries
{
  check('level command', A.matchQuery(p, 'Level resources')?.type === 'level');
  check('critical path query', A.matchQuery(p, 'Show critical path')?.type === 'critical');
  const w = A.matchQuery(p, 'When does #A16 start?');
  check('when-does query resolves A16', w?.type === 'when' && w.chip.id === 'A16', w && w.chip.id);
}

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll agent checks passed');
process.exit(fail ? 1 : 0);
