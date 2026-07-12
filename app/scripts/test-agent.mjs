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

// 7. structural: insert between two anchors
{
  const s = A.parseStructural(p, 'Add a new activity "Curing" of 5 days between #A12 and #A14');
  check('parse add-between', s && s.type === 'add' && s.mode === 'between' && s.dur === 5 && s.aId === 'A12' && s.bId === 'A14', JSON.stringify(s));
  const sp = A.buildStructuralProposal(p, s);
  const proj = A.applyStructural(p, sp.structural);
  const neu = proj.activities.find(a => a.name === 'Curing');
  const b = proj.activities.find(a => a.id === 'A14');
  check('new activity follows A12', neu && neu.preds.length === 1 && neu.preds[0].id === 'A12', neu && neu.preds.map(x => x.id).join(','));
  check('A14 re-pointed to new activity', b.preds.some(q => q.id === neu.id) && !b.preds.some(q => q.id === 'A12'), b.preds.map(x => x.id).join(','));
  const cpm = E.solveCPM({ ...proj, calendars: p.calendars, horizon: p.horizon });
  check('replan after insert grows makespan', cpm.ok && cpm.makespan > E.solveCPM(p).makespan, String(cpm.makespan));
}

// 8. structural: remove with bridged links
{
  const s = A.parseStructural(p, 'Remove activity #A24');
  const sp = A.buildStructuralProposal(p, s);
  const proj = A.applyStructural(p, sp.structural);
  check('A24 removed', !proj.activities.some(a => a.id === 'A24'));
  const a26 = proj.activities.find(a => a.id === 'A26'); // A26 depended on A24
  const a24preds = p.activities.find(a => a.id === 'A24').preds.map(q => q.id);
  check('A26 bridged to A24 preds', !a26.preds.some(q => q.id === 'A24') && a24preds.every(id => a26.preds.some(q => q.id === id)), a26.preds.map(x => x.id).join(','));
  check('replan after remove solves', E.solveCPM({ ...proj, calendars: p.calendars, horizon: p.horizon }).ok);
}

// 9. DCMA suite
{
  const { runDcma, dcmaSummary } = await import('../src/agent/dcma.js');
  const f = runDcma(p, E.solveCPM(p));
  const c = dcmaSummary(f);
  check('DCMA runs 11 checks', f.length === 11, `${f.length} checks: ${c.pass} pass ${c.warn} warn ${c.fail} fail`);
  const nonFs = f.find(x => x.id === 'dcma-fs-only');
  check('construction has non-FS links flagged', nonFs.status === 'warn', nonFs.message);
  const ms = f.find(x => x.id === 'dcma-short-duration');
  check('milestones not failed', ms.status === 'pass', ms.message);
  check('dcma chat command', A.matchQuery(p, 'Run DCMA checks')?.type === 'dcma');
}

console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll agent checks passed');
process.exit(fail ? 1 : 0);
