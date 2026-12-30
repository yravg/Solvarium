// Headless checks for the scheduling-agent pipeline against the construction
// dataset: intent parsing, scoping, proposal edits, apply + replan.
import { appSource } from './appSource.mjs';
import { scheduleApi } from '../src/agent/scheduleApi.ts';
import * as E from '../src/engine/engine.js';
import * as A from '../src/agent/agent.ts';
import * as T from '../src/agent/templates.ts';
import * as S from '../src/agent/steps.ts';
const chatToMd = S.chatToMarkdown;
import * as M from '../src/agent/mentions.js';
import * as ML from '../src/agent/models.js';
import * as EV from '../src/agent/evalset.ts';
import * as MS from '../modelsetup.mjs';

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

// 9. schedule health = the active metric set (default: the strict DCMA 14 + 4 Solvarium extras, AUD2-C1/C10; was the Validation tab preset VT1-VT13)
{
  const { runHealth, dcmaSummary, dcmaHealthScore, buildHealthReportMd } = await import('../src/agent/dcma.js');
  const { presetScheme } = await import('../src/analysis/quality/metrics.ts');
  const cpmP = E.solveCPM(p);
  const f = runHealth(p, cpmP);
  const c = dcmaSummary(f);
  check('health runs the strict DCMA 14 (numbered 1..14) + 4 Solvarium extras', f.length === 18 && f.slice(0, 14).every((x, i) => x.no === i + 1 && x.group === 'dcma') && f.slice(14).every((x, i) => x.code === 'EX' + (i + 1) && x.group === 'extras'), `${f.length} checks: ${c.pass} pass ${c.warn} warn ${c.fail} fail`);
  const fv = runHealth(p, cpmP, presetScheme('VALIDATION')); // the old 13-check set stays selectable
  check('the Validation tab preset still runs its 13 checks', fv.length === 13 && fv.every((x, i) => x.code === 'VT' + (i + 1)));
  check('DCMA check ids unique', new Set(f.map(x => x.id)).size === f.length);
  const nonFs = f.find(x => x.id === 'dcma-fs-only');
  check('construction #4 FS share 39 / 41 links passes (>= 90 %)', nonFs.status === 'pass' && nonFs.text === '39 / 41 (95.1%)', nonFs.message);
  const ms = f.find(x => x.id === 'dcma-short-duration');
  check('milestones not failed', ms.status === 'pass', ms.message);
  const cpt = f.find(x => x.id === 'dcma-critical-path-test');
  check('construction passes the critical path test', cpt.status === 'pass', cpt.message);
  const dens = f.find(x => x.id === 'dcma-schedule-density');
  check('construction schedule density passes', dens.status === 'pass', dens.message);
  check('dcma chat command', A.matchQuery(p, 'Run DCMA checks')?.type === 'dcma');

  // critical path test (delay the earliest critical activity, re-solve)
  const cptOf = (proj) => runHealth(proj, E.solveCPM(proj)).find(x => x.id === 'dcma-critical-path-test');
  const fig = E.buildDragFig1();
  const figCpt = cptOf(fig);
  check('critical path test passes on fig1 (delay A → finish +10)', figCpt.status === 'pass' && figCpt.metric === 10, figCpt.message);
  // X: open-ended, FNLT day 1 gives it negative float, so it is the earliest,
  // most critical activity, but delaying it barely moves the project finish.
  const figX = E.buildDragFig1();
  figX.activities.push({ id: 'X', name: 'X', dur: 2, preds: [], req: {}, cstr: { type: 'FNLT', day: 1 } });
  const xCpt = cptOf(figX);
  check('critical path test fails when a constraint makes a non-driving activity critical', xCpt.status === 'fail' && xCpt.ids.join() === 'X', `${xCpt.status} ${xCpt.ids} · ${xCpt.message}`);
  const mk = (id, dur, preds = []) => ({ id, name: id, dur, req: {}, preds: preds.map(x => ({ id: x, type: 'FS', lag: 0 })) });

  // schedule density counts working activities only (milestones excluded)
  const chain = ['E', 'F', 'G', 'H', 'I', 'J'];
  const busy = { ...E.buildDragFig1(), activities: [mk('M0', 0), ...['A', 'B', 'C', 'D'].map(x => mk(x, 2, ['M0'])), ...chain.map((x, i) => mk(x, 2, [i ? chain[i - 1] : 'A']))], resources: [] };
  const bd = runHealth(busy, E.solveCPM(busy)).find(x => x.id === 'dcma-schedule-density');
  check('density: 4 of 10 working activities on day 0 fails (40%), milestone not counted', bd.status === 'fail' && bd.metric === 4 && bd.ids.join() === 'A,B,C,D' && bd.message.includes('4 / 10'), `${bd.status} ${bd.metric} ${bd.ids} · ${bd.message}`);
  // a band the planner changes reaches the health findings and the score: no open start allowed any more
  const edited = presetScheme('VALIDATION'); edited.metrics[0] = { ...edited.metrics[0], bands: { pass: 0, warn: 0 } };
  const fe = runHealth(p, cpmP, edited);
  check('edited band: missing predecessors now fails and the score drops', fe[0].status === 'fail' && dcmaHealthScore(fe) < dcmaHealthScore(fv), `${fe[0].status} ${dcmaHealthScore(fe)} vs ${dcmaHealthScore(fv)}`);
  check('a set saved on the version is the default for that version', runHealth({ ...p, assurance: { scheme: edited } }, cpmP)[0].status === 'fail');
  const w = presetScheme('VALIDATION'); w.metrics[3] = { ...w.metrics[3], weight: 3 };
  check('weights count in the score (Relationship lags warn at weight 3)', dcmaHealthScore(runHealth(p, cpmP, w)) === Math.round(100 * (10 + 0.5 * 3 + 0.5 + 0.5) / 15));

  // health score and report
  check('health score: pass 1, warn 0.5, fail 0', dcmaHealthScore([{ status: 'pass' }, { status: 'warn' }, { status: 'fail' }, { status: 'pass' }]) === 63);
  check('health score empty → null', dcmaHealthScore([]) === null);
  const md = buildHealthReportMd(p, cpmP, f);
  check('health report lists every check and the score', md.startsWith('# Schedule Health Report') && f.every(x => md.includes(x.title)) && md.includes(`Overall Score: ${dcmaHealthScore(f)}/100`));

  // failing items beside the result: scores and statuses unchanged on construction
  check('construction health score 90: #3 lags fail, #10 informational, #11/#13/#14 N/A (no baseline), extras unscored', dcmaHealthScore(f) === 90 && f.map(x => x.status[0]).join('') === 'ppfppppppinpnnpwpp', `${dcmaHealthScore(f)} ${f.map(x => x.status[0]).join('')}`);
  check('every check carries one item per flagged id', f.every(x => Array.isArray(x.items) && x.items.map(i => i.item).join() === x.ids.join() && x.items.every(i => i.check === x.id)));
  check('Validation preset score stays 88 with the same pass/warn/fail', dcmaHealthScore(fv) === 88 && fv.map(x => x.status[0]).join('') === 'pppwwppppwppp', `${dcmaHealthScore(fv)} ${fv.map(x => x.status[0]).join('')}`);
  const lagIt = fv.find(x => x.id === 'dcma-lag-presence').items;
  check('lag items: A6 +3 d lag against 0', lagIt.length === 3 && lagIt[0].item === 'A6' && lagIt[0].value === 3 && lagIt[0].unit === 'd lag' && lagIt[0].threshold === 0 && lagIt[0].name === 'Drainage trenching', JSON.stringify(lagIt[0]));
  const fsIt = fv.find(x => x.id === 'dcma-fs-only').items;
  check('non-FS items name the link type', fsIt.length === 2 && fsIt.every(i => i.value && i.value !== 'FS' && i.threshold === 'FS'), JSON.stringify(fsIt));
  const denIt = fv.find(x => x.id === 'dcma-critical-density').items;
  // 15, not 12: float is counted in working days of the activity's own calendar (P6 / Spider). A3, A12 and A23 sit one
  // weekend before a driving successor, so the old elapsed-day float (2 d) was a Saturday and Sunday, not float.
  check('critical density items are the 15 zero-float activities', denIt.length === 15 && denIt.every(i => i.value <= 0), denIt.map(i => i.item + ':' + i.value).join());
  check('passing checks carry no items', f.filter(x => x.status === 'pass').every(x => !x.items.length));
}

// 10. PlanLab-learned pack v1.0001
{
  const r = A.resolveEditIntent(p, 'Productivity of all #Piling is down 20%');
  const e7 = r.proposal && r.proposal.edits.find(e => e.activityId === 'A7');
  const e8 = r.proposal && r.proposal.edits.find(e => e.activityId === 'A8');
  check('productivity down 20% on piling', r.ok && r.kind === 'multiply_duration' && r.value === 1.25, r.kind + ' ' + r.value); // UX-03: duration / (1 - 0.2)
  check('productivity A7 9→11', e7 && e7.before === 9 && e7.after === 11, e7 && `${e7.before}→${e7.after}`);
  check('productivity A8 8→10', e8 && e8.before === 8 && e8.after === 10, e8 && `${e8.before}→${e8.after}`);

  const d = A.matchQuery(p, 'Why is the start of Excavation starting so late?');
  check('diagnose_late query', d && d.type === 'diagnose_late', d && d.type);

  const c = A.matchQuery(p, 'What activities do I need to accelerate to get #A16 2 weeks earlier?');
  check('compress_to query 14d', c && c.type === 'compress_to' && c.days === 14 && c.chip && c.chip.id === 'A16', c && JSON.stringify({ type: c.type, days: c.days, id: c.chip && c.chip.id }));

  const msg = "Add an activity called 'Ground cores' to each zone in Groundworks. It takes 2 days, and goes between 'Bulk excavation' and 'Piling'.";
  const s = A.parseStructural(p, msg);
  check('add_multi parses 2 zone inserts', s && s.type === 'add_multi' && !s.error && s.items && s.items.length === 2, JSON.stringify(s && { type: s.type, error: s.error, n: s.items && s.items.length, items: s.items }));
  if (s && s.type === 'add_multi' && s.items) {
    const sp = A.buildStructuralProposal(p, s);
    const proj = A.applyStructural(p, sp.structural);
    check('add_multi grows activity count by 2', proj.activities.length === p.activities.length + 2, `${p.activities.length}→${proj.activities.length}`);
    const cores = proj.activities.filter(a => a.name === 'Ground cores');
    check('add_multi created Ground cores x2', cores.length === 2, cores.map(a => a.id).join(','));
    const cpm = E.solveCPM({ ...proj, calendars: p.calendars, horizon: p.horizon });
    check('add_multi replan solves', cpm.ok, cpm.ok ? String(cpm.makespan) : cpm.error);
  }

  const childMsg = "I need to add an activity called 'Inspect equipment' to each child of the WBS #Construction. It takes 2 days, and goes between 'Bulk excavation' and 'Piling'.";
  const child = A.parseStructural(p, childMsg);
  check('each-child-of-WBS add_multi', child && child.type === 'add_multi' && !child.error && child.items && child.items.length >= 1, JSON.stringify(child && { type: child.type, error: child.error, n: child.items && child.items.length, scenario: child.scenarioName }));

  const prod = A.resolveEditIntent(p, 'Add 20% to the duration of all #Piling activities');
  check('proposal has matches + scenarioName', !!(prod.proposal && prod.matches && prod.matches.length && prod.scenarioName), JSON.stringify({ matches: prod.matches, scenario: prod.scenarioName }));

  const cmp = A.matchQuery(p, 'What activities do I need to accelerate to get #A16 2 weeks earlier?');
  const cand = A.compressionCandidates(p, cmp, E.solveCPM(p));
  check('compress_to yields duration edits', cand.edits && cand.edits.length >= 1, JSON.stringify(cand.edits && cand.edits.slice(0, 3)));
}

// 11. PlanLab follow-ups: driving path, next month, schedule summary
{
  const sched = E.solveCPM(p);
  const yes = A.matchQuery(p, 'yes', { lastDiagnoseId: 'A7' });
  check('yes after diagnose → driving_path', yes && yes.type === 'driving_path' && yes.activityId === 'A7', yes && JSON.stringify(yes));

  const show = A.matchQuery(p, 'Show the driving path', { lastDiagnoseId: 'A7' });
  check('show driving path query', show && show.type === 'driving_path', show && show.type);

  const dp = A.drivingPath(p, 'A7', sched);
  check('drivingPath walks predecessors', dp.target && dp.path.length >= 1 && dp.path[0].id === 'A7', dp.path && dp.path.map(a => a.id).join('→'));

  const month = A.matchQuery(p, 'Show me #Piling activities for next month');
  check('list_month query', month && month.type === 'list_month' && month.chips && month.chips.length >= 1, month && JSON.stringify({ type: month && month.type, chips: month && month.chips }));

  const inMonth = A.activitiesInMonth(p, sched, month.chips, 1);
  check('activitiesInMonth returns window', !!(inMonth.window && inMonth.window.start === 30 && inMonth.window.end === 60), JSON.stringify(inMonth.window));

  const sum = A.matchQuery(p, 'Show schedule summary');
  check('summary query', sum && sum.type === 'summary', sum && sum.type);
}

// 12. PlanLab gaps pack: building scope, codes[], scenarioName, housekeeping, impact
{
  const { scenarioNameFrom } = await import('../src/agent/wording.ts');
  const scen = scenarioNameFrom("I need a new scenario: Add an activity called 'Ground cores' to each zone in Groundworks. It takes 2 days, and goes between 'Bulk excavation' and 'Piling'.");
  check('scenarioNameFrom strips body to short title', /ground cores/i.test(scen) && scen.length < 40, scen);

  const loc = A.parseLocationConstraint('Why is the start of Excavation in Building 2 starting so late?');
  check('Building 2 → zone b', loc && loc.token === 'zone b', loc && JSON.stringify(loc));

  const compound = A.resolveCompoundName(p, 'Excavation in Building 2');
  check('compound name Building 2 → zone B excavation', compound.length === 1 && compound[0].id === 'A5', compound.map(a => a.id).join(','));

  // P6 WBS short codes are often bare numbers ("1", "8 / 1"): a digit of an activity ID or of the value is not a WBS scope
  const num = { ...p, activities: p.activities.map((a, i) => ({ ...a, id: 'TNI-' + (110 + i * 10), wbs: String(1 + ((i + 1) % 3)), preds: [] })) };
  const byId = A.resolveEditIntent(num, 'Extend #TNI-110 by 5 days');
  check('numeric WBS code does not narrow an explicit #activity', byId.ok && byId.proposal.edits.length === 1 && byId.proposal.edits[0].activityId === 'TNI-110' && !/within #/.test(byId.summary), byId.summary);
  const byWbs = A.resolveEditIntent(num, 'Extend #2 by 5 days');
  check('numeric WBS code still works as a #mention', byWbs.ok && byWbs.proposal.edits.length === num.activities.filter(a => a.wbs === '2').length, byWbs.summary);

  // P6 import: a.wbs is the short-code path, the WBS names ride on project.wbsNames; a #name is the node and everything below it
  {
    const { xerToProject } = await import('../src/io/xer.js');
    const task = (id, wbs, code) => `%R\t${id}\t1\t${wbs}\t1\t${code}\tTask ${code}\tTT_Task\tTK_NotStart\t80\t80`;
    const xp = xerToProject([
      'ERMHDR\t19.12\t2024-01-01\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
      '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt', '%R\t1\tY\tC8\tCA_Base\t8',
      '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', '%R\t1\tMINI\t1\t2024-01-01 00:00\t2024-01-01 00:00\tY',
      '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id',
      '%R\t10\t1\tY\tMINI\tMini\t', '%R\t11\t1\tN\t1\tOffshore Installation\t10', '%R\t12\t1\tN\t1\tJacket\t11', '%R\t13\t1\tN\t2\tTopside\t11', '%R\t14\t1\tN\t2\tEngineering\t10',
      '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt',
      task(100, 11, 'X-10'), task(101, 12, 'X-20'), task(102, 13, 'X-30'), task(103, 14, 'X-40'), task(104, 11, 'X-50').replace('Task X-50', 'Engineering'), '%E'].join('\r\n')).project;
    const ids = q => { const r = A.resolveEditIntent(xp, q); return (r.proposal ? r.proposal.edits : []).map(e => e.activityId).sort().join() + ' | ' + r.summary; };
    check('P6 WBS paths stay short codes, names kept', xp.activities.map(a => a.wbs).join() === '1,1 / 1,1 / 2,2,1' && xp.wbsNames['1 / 2'] === 'Topside', JSON.stringify(xp.wbsNames));
    check('#"WBS name" = the node and everything below it', ids('Extend #"Offshore Installation" by 5 days').startsWith('X-10,X-20,X-30,X-50 | ') && /Offshore Installation/.test(ids('Extend #"Offshore Installation" by 5 days')), ids('Extend #"Offshore Installation" by 5 days'));
    check('#name of a leaf WBS', ids('Extend #Topside by 5 days').startsWith('X-30 | '), ids('Extend #Topside by 5 days'));
    check('a unique part of a WBS name', ids('Extend #Offshore by 5 days').startsWith('X-10,X-20,X-30,X-50 | '), ids('Extend #Offshore by 5 days'));
    check('a WBS name that is also an activity name stays the WBS scope', ids('Extend #Engineering by 5 days').startsWith('X-40 | '), ids('Extend #Engineering by 5 days'));
    const ents = A.wbsEntities(xp), ent = n => ents.find(e => e.title === n) || {};
    check('# picker lists every named WBS node, parents too, with name, path and count', ents.map(e => e.title).join() === 'Offshore Installation,Jacket,Topside,Engineering' && ent('Offshore Installation').detail === '1 · 4 activities' && ent('Topside').insert === '#Topside' && ent('Offshore Installation').insert === '#"Offshore Installation"' && ents.every(e => e.kind === 'wbs' && e.label.includes(e.title)), JSON.stringify(ents.map(e => [e.title, e.insert, e.detail])));
    check('a picked parent path = the node and everything below it', ids('Extend #1 by 5 days').startsWith('X-10,X-20,X-30,X-50 | '), ids('Extend #1 by 5 days'));
    const dup = { ...xp, wbsNames: { ...xp.wbsNames, '1 / 2': 'Jacket' } };
    check('a repeated WBS name is picked by its path', A.wbsEntities(dup).filter(e => e.title === 'Jacket').map(e => e.insert).join() === '#"1 / 1",#"1 / 2"', JSON.stringify(A.wbsEntities(dup).map(e => e.insert)));
    const labels = M.pillLabels(A.wbsEntities(dup));
    check('composer pill of a WBS picked by its path shows the name, the value keeps the path', M.pillLabel('1 / 2', labels) === 'Jacket · 1 / 2' && M.pillLabel('1 / 1', labels) === 'Jacket · 1 / 1' && M.pillLabel('Engineering', labels) === 'Engineering' && M.pillLabel('X-10', labels) === 'X-10' && M.pillLabel('1 / 2', M.pillLabels(A.wbsEntities(p))) === '1 / 2' && M.pillLabel('x', M.pillLabels(undefined)) === 'x', JSON.stringify([...labels]));
    check('without WBS names the picker lists the WBS as before', JSON.stringify(A.wbsEntities(p)[0]) === JSON.stringify({ key: 'w' + p.activities.find(a => a.wbs).wbs, kind: 'wbs', label: p.activities.find(a => a.wbs).wbs, insert: (w => (w.includes(' ') ? '#"' + w + '"' : '#' + w))(p.activities.find(a => a.wbs).wbs), detail: 'WBS phase' }), JSON.stringify(A.wbsEntities(p)[0]));
    check('the code path still works', ids('Extend #"1 / 1" by 5 days').startsWith('X-20 | '), ids('Extend #"1 / 1" by 5 days'));
  }

  const chips = A.collectChips(p, 'Add 50% to duration of all #excavation in #\"Groundworks & foundations\"');
  // softer: codes filter
  const byCode = A.filterActivities(p, { wbsIds: [], activityIds: [], resourceIds: [], nameContains: null, nameContainsAll: [], codeContains: ['excavation'] });
  check('activity.codes[] filter excavation', byCode.map(a => a.id).sort().join(',') === 'A4,A5', byCode.map(a => a.id).join(','));

  const andOr = A.filterActivities(p, {
    wbsIds: ['Groundworks & foundations', 'Superstructure'],
    activityIds: [], resourceIds: [], nameContains: 'piling', nameContainsAll: [], codeContains: [],
  });
  check('name AND (WBS OR WBS)', andOr.every(a => /piling/i.test(a.name)) && andOr.length >= 1, andOr.map(a => a.id).join(','));

  const aq = A.matchQuery(p, 'Show schedule assurance');
  check('assurance query', aq && aq.type === 'assurance', aq && aq.type);
  const fq = A.matchQuery(p, 'Fix open ends');
  check('fix_housekeeping query', fq && fq.type === 'fix_housekeeping', fq && fq.type);

  // Force an open end by cloning and dropping a successor link
  const broken = {
    ...p,
    activities: p.activities.map(a => ({
      ...a,
      preds: a.id === 'A30' ? a.preds.filter(x => x.id !== 'A28') : a.preds.map(x => ({ ...x })),
      req: { ...a.req },
    })),
  };
  // Make A28 have no successors: remove A28 from A30 preds already; also ensure nothing else points to A28
  const cpmB = E.solveCPM(broken);
  const hk = A.buildHousekeepingProposal(broken, cpmB);
  check('housekeeping proposes edits when open ends exist', hk.ok && hk.proposal && hk.proposal.edits.length >= 1, hk.ok ? hk.proposal.edits.length : hk.summary);

  const r = A.resolveEditIntent(p, 'Add 20% to the duration of all #Piling activities');
  const impact = A.estimateProposalImpact(p, r.proposal, (proj) => E.solveCPM(proj), (res) => res.makespanWd ?? res.makespan);
  check('estimateProposalImpact dry-run', impact && impact.after >= impact.before && typeof impact.delta === 'number', impact && JSON.stringify(impact));
}

// 13. Behavior matrix — #drainage / soft codes / samples / pills / UI wiring
{
  const { inferSoftCodes } = await import('../src/agent/projectSummary.ts');
  const { MODES_SAMPLE } = await import('../src/agent/samples/modesSample.ts');
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

  // 1. #drainage add-after
  const drainChip = A.resolveMention(p, 'drainage');
  check('#drainage resolves as code', drainChip && drainChip.kind === 'code', drainChip && JSON.stringify(drainChip));
  const drain1 = A.parseStructural(p, 'add inspection activity 5 days after #drainage activities');
  check('#drainage add-after parses (no No activity matches)', !!(drain1 && !drain1.error && (drain1.type === 'add_multi' || drain1.type === 'add')), JSON.stringify(drain1 && { type: drain1.type, error: drain1.error, mode: drain1.mode, n: drain1.items?.length }));
  check('#drainage add-after targets A6+A11', drain1 && drain1.type === 'add_multi' && drain1.items.map(i => i.aId).sort().join(',') === 'A11,A6', drain1 && drain1.items?.map(i => i.aId).join(','));
  if (drain1 && !drain1.error) {
    const sp = A.buildStructuralProposal(p, drain1);
    const proj = A.applyStructural(p, sp.structural);
    check('#drainage apply grows by match count', proj.activities.length === p.activities.length + drain1.items.length, `${p.activities.length}→${proj.activities.length}`);
    const cpm = E.solveCPM({ ...proj, calendars: p.calendars, horizon: p.horizon });
    check('#drainage replan ok', cpm.ok, cpm.ok ? String(cpm.makespan) : cpm.error);
  }
  const drain2 = A.parseStructural(p, 'add new activity "Inspection" of 5 days after #drainage activity code');
  check('#drainage quoted Inspection form', !!(drain2 && !drain2.error && drain2.name === 'Inspection' && drain2.dur === 5), JSON.stringify(drain2 && { error: drain2.error, name: drain2.name, dur: drain2.dur }));

  // 2. soft+seeded codes include drainage + CNC shorts
  const soft = inferSoftCodes(p);
  check('soft codes include drainage', soft.some(c => c.id === 'drainage'), soft.map(c => c.id).slice(0, 12).join(','));
  check('seeded CNC shorts CON/DRN/EXC/PIL', soft.some(c => c.short === 'CON' || c.id === 'con') && soft.some(c => /drn|drainage/i.test(c.id)), soft.filter(c => c.short).map(c => c.short).join(','));
  check('A6/A11 have codes[]', (p.activities.find(a => a.id === 'A6')?.codes || []).includes('drainage') && (p.activities.find(a => a.id === 'A11')?.codes || []).includes('DRN'));

  // 3. # pills
  const pills = A.splitHashPills('Delay #drainage by 2 weeks and touch #"Groundworks & foundations"');
  check('splitHashPills yields pill for #drainage', pills.some(x => x.type === 'pill' && x.value === '#drainage'), JSON.stringify(pills));
  check('splitHashPills yields quoted multi-word pill', pills.some(x => x.type === 'pill' && /Groundworks/.test(x.value)), JSON.stringify(pills));
  check('a full stop after a #mention is not part of the pill, a dot inside it is', JSON.stringify([A.splitHashPills('Crash #Jacket. Then #A1.2.').filter(x => x.type === 'pill').map(x => x.value), M.parseSegments('Crash #Jacket. Then #A1.2. ').filter(x => x.type === 'mention').map(x => x.value)]) === '[["#Jacket","#A1.2"],["Jacket","A1.2"]]');

  // 6–8. sample intents
  check('matchQuery modes sample', A.matchQuery(p, 'apply modes sample')?.type === 'modes_sample');
  check('matchQuery optimise with modes', A.matchQuery(p, 'optimise with modes')?.type === 'modes_sample');
  const modes = A.buildModesSampleProposal(p, MODES_SAMPLE);
  check('modes sample proposes duration edits', modes.ok && modes.proposal && modes.proposal.edits.length >= 1, modes.ok ? modes.proposal.edits.length : modes.summary);
  check('matchQuery compare critical path', A.matchQuery(p, 'compare critical path')?.type === 'compare_critical');
  const cmp = A.compareCriticalPath(['A1', 'A2'], ['A2', 'A3']);
  check('compareCriticalPath gained/lost', cmp.gained.join(',') === 'A3' && cmp.lost.join(',') === 'A1', JSON.stringify(cmp));
  check('matchQuery export schedule summary PDF', A.matchQuery(p, 'export schedule summary PDF')?.type === 'pdf_sample', A.matchQuery(p, 'export schedule summary PDF')?.type);
  const html = A.buildScheduleSummaryPdfHtml(p, E.solveCPM(p), { unit: 'd' });
  check('pdf sample html labeled SAMPLE', /SAMPLE/i.test(html) && /<table/i.test(html), html.slice(0, 120));

  // 4–5 / UI wiring (static source checks)
  const appSrc = appSource();
  const agentTabSrc = fs.readFileSync(path.join(root, 'src/views/AgentTab.tsx'), 'utf8');
  const ganttSrc = fs.readFileSync(path.join(root, 'src/views/GanttTab.jsx'), 'utf8');
  check('Gantt embeds AgentTab sidebar', /ganttVisible[\s\S]*AgentTab[\s\S]*compact/s.test(appSrc) || /AgentTab v=\{v\} compact/.test(appSrc), 'App.jsx split wiring');
  check('AgentTab examples use InlineHashes', /InlineHashes text=\{ex\}/.test(agentTabSrc));
  check('AgentTab uses the shared InlineHashes parser', /InlineHashes as RawInlineHashes.*from '\.\/AgentBits\.(?:jsx|tsx)'/.test(agentTabSrc) && /const parts = splitHashPills\(text\)/.test(fs.readFileSync(path.join(root, 'src/views/AgentBits.tsx'), 'utf8')));
  {
    // 'down' / 'productivity' are the wording of the request, never a name filter (schedules with 'Shutdown ...' activities)
    const pd = { ...p, activities: p.activities.map((x, i) => (i < 2 ? { ...x, name: 'Shutdown ' + x.name } : x)) }, w0 = pd.activities[5].wbs;
    const rd = A.resolveEditIntent(pd, 'Productivity of all #"' + w0 + '" is down 20%');
    check('productivity down: the word down is not a name filter', !!rd.proposal && rd.proposal.edits.length === pd.activities.filter(x => x.wbs === w0 && x.dur > 0).length, rd.summary);
  }
  check('chat messages (sent bubble, reply, steps, proposal) show a P6 WBS by its name', agentTabSrc.includes('<PillLabels.Provider value={labelsOf}>') && fs.readFileSync(path.join(root, 'src/views/AgentBits.tsx'), 'utf8').includes('pillLabel(p.value.slice(1), labels)'));
  check('Gantt shows CODE column', /gtCodeW|CODE/.test(ganttSrc) && /r\.code/.test(ganttSrc));
  check('App handles modes_sample query', /modes_sample/.test(appSrc) && /buildModesSampleProposal/.test(appSrc));
  check('App handles compare_critical query', /compare_critical/.test(appSrc));
  check('App handles pdf_sample query', /pdf_sample/.test(appSrc));

  // PlanLab-style chat: templates, processing steps, match groups, mention composer
  const ids = T.allTemplateIds();
  const PACK = (await import('../src/agent/templatePack.ts')).PACK_TEMPLATES.length; // the planner-job pack extends the 73 (test:agent-templates)
  check('templates: 73 + ' + PACK + ' pack unique ids', ids.length === 73 + PACK && new Set(ids).size === ids.length, ids.length);
  const cls = (m, ctx) => T.classifyQuery(m, ctx).templateId;
  const expect = [
    ['Add 50% to the duration of all #Piling activities', 'duration-percent-increase'],
    ['Add 3 days lag after every #Piling activity', 'lag-after-every'],
    ['Delay #Superstructure by 10 days', 'delay-activity'],
    ["what if there's weather downtime during piling", 'weather-downtime'],
    ['When is #Superstructure planned to start?', 'query-start-date'],
    ['Show critical path', 'show-critical-path'],
    ['Run DCMA checks', 'dcma-health'],
    ['Level resources', 'level-resources'],
    ['Fix open ends', 'fix-open-ends'],
    ['Productivity of all #Piling is down 20%', 'duration-percent-increase'],
    ['Why is the start of Excavation starting so late?', 'diagnose-late-start'],
    ['Add inspection activity 5 days after #drainage activities', 'add-activity-under-wbs'],
    ['hello there', 'understanding-request'],
    ['Double the duration of #J5', 'double-duration'],
    ['Which activity is causing the most delay?', 'query-drag'],
    ['Optimize for 1000 iterations', 'optimize-order'],
    ['When does #J14 finish?', 'query-finish-date'],
  ];
  for (const [m, id] of expect) check(`classify "${m}" → ${id}`, cls(m) === id, cls(m));
  check('classify pins to queryType from agent', cls('anything at all', { queryType: 'dcma' }) === 'dcma-health', cls('anything at all', { queryType: 'dcma' }));
  check('classify structural remove', cls('remove #J5', { structural: 'remove' }) === 'remove-activity', cls('remove #J5', { structural: 'remove' }));
  check('classify isEdit for duration edit', T.classifyQuery('Add 50% to the duration of all #Piling activities').isEdit === true);

  const stepsEdit = S.buildProcessingSteps('Add 3 days lag after every #Piling activity', { hasProposal: true, elapsedMs: 1200 });
  check('steps: interpreted-as step present', stepsEdit.some(s => /Interpreted query as "lag-after-every"/.test(s.label)), stepsEdit.map(s => s.label).join('|'));
  check('steps: a multi-word mention stays one pill in the filter detail', S.buildProcessingSteps('Extend #"1 / 1" by 5 days', { hasProposal: true, elapsedMs: 900 }).some(s => s.id === 'filter' && s.detail === '#"1 / 1"'));
  check('steps: filter detail lists chips', stepsEdit.some(s => s.id === 'filter' && s.detail === '#Piling'), JSON.stringify(stepsEdit.find(s => s.id === 'filter')));
  check('steps: edit turn ends with Generating edits', stepsEdit[stepsEdit.length - 1].label === 'Generating edits');
  check('steps: elapsed monotone, last = elapsedMs', stepsEdit.every((s, i) => i === 0 || s.elapsedMs >= stepsEdit[i - 1].elapsedMs) && stepsEdit[stepsEdit.length - 1].elapsedMs === 1200);
  const stepsQuery = S.buildProcessingSteps('Show critical path', {});
  check('steps: query turn has no Generating edits', !stepsQuery.some(s => s.id === 'gen'));
  check('steps: whole schedule when no chips', stepsQuery.find(s => s.id === 'filter').detail === 'whole schedule');
  const grp = S.buildMatchGroups([{ label: 'Piling', count: 2, ids: [p.activities[0].id, p.activities[1].id] }], p);
  check('matchGroups: items resolved from ids', grp.length === 1 && grp[0].count === 2 && grp[0].items.length === 2 && grp[0].items[0].id === p.activities[0].id, JSON.stringify(grp));
  check('formatAgentTime shows seconds', /\(2s\)$/.test(S.formatAgentTime(Date.now(), 1600)), S.formatAgentTime(Date.now(), 1600));
  const md = S.chatToMarkdown([{ role: 'user', text: 'Delay #J5 by 2 days', t: 1 }, { role: 'agent', text: 'ok', t: 2, template: 'delay-activity', proposal: { status: 'pending', summary: 'x', edits: [{ activityId: 'J5', field: 'duration', before: 3, after: 5 }] } }]);
  check('chatToMarkdown has roles, template and edits', /## You/.test(md) && /## Agent/.test(md) && /delay-activity/.test(md) && /`J5` \(duration\): 3 → 5/.test(md), md.slice(0, 200));

  const segs = M.parseSegments('Delay #Superstructure by 10 days and #"Bulk excavation" then #Pil');
  check('mentions: single token pill', segs.some(s => s.type === 'mention' && s.value === 'Superstructure'), JSON.stringify(segs));
  check('mentions: quoted multi-word pill', segs.some(s => s.type === 'mention' && s.value === 'Bulk excavation'), JSON.stringify(segs));
  check('mentions: trailing #frag stays text', segs[segs.length - 1].type === 'text' && /#Pil$/.test(segs[segs.length - 1].value), JSON.stringify(segs[segs.length - 1]));
  check('mentions: "by 10 days" not swallowed into pill', segs.some(s => s.type === 'text' && / by 10 days and /.test(s.value)), JSON.stringify(segs));
  check('mentions: trailingQuery open on "#Pil"', M.trailingQuery('Delay #Pil') === 'Pil');
  check('mentions: trailingQuery closed after space', M.trailingQuery('Delay #Piling ') === null);
  check('mentions: trailingQuery "" right after #', M.trailingQuery('Delay #') === '');
  check('mentions: applyPick replaces frag', M.applyPick('Delay #Pil', '#"Piling works"') === 'Delay #"Piling works" ');
  check('mentions: pillText quotes spaces', M.pillText('Bulk excavation') === '#"Bulk excavation"' && M.pillText('J5') === '#J5');
  const parsed = M.parseSegments('Delay #"Bulk excavation" by 2 days').map(s => s.type === 'mention' ? M.pillText(s.value) : s.value).join('');
  check('mentions: round-trip keeps agent token format', parsed === 'Delay #"Bulk excavation" by 2 days', parsed);
  // Pluggable model layer (models.js): presets, config, grounding, response parsing
  check('models: presets cover ollama + openai-compatible', ML.PROVIDER_PRESETS.some(x => x.kind === 'ollama') && ML.PROVIDER_PRESETS.filter(x => x.kind === 'openai').length >= 4, ML.PROVIDER_PRESETS.map(x => x.id).join(','));
  check('models: 9router and andalai presets exist', !!ML.presetById('9router') && ML.presetById('9router').id === '9router' && ML.presetById('andalai').id === 'andalai');
  const mem = (() => { const o = {}; return { getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); } }; })();
  const cfg0 = ML.readModelConfig(mem);
  check('models: default config off/ollama', cfg0.on === false && cfg0.providerId === 'ollama');
  ML.writeModelConfig(mem, { on: true, providerId: 'andalai', providers: { andalai: { apiKey: 'k1', model: 'gpt-x' } } });
  const cfg1 = ML.readModelConfig(mem);
  const prov1 = ML.activeProvider(cfg1);
  check('models: config round-trips through storage', cfg1.on === true && prov1.id === 'andalai' && prov1.apiKey === 'k1' && prov1.model === 'gpt-x' && prov1.kind === 'openai' && /andalai/.test(prov1.baseUrl), JSON.stringify(prov1));
  check('models: unknown provider id falls back to ollama', ML.readModelConfig({ getItem: () => JSON.stringify({ providerId: 'nope' }) }).providerId === 'ollama');
  const g = ML.buildGrounding({ project: p, message: 'Add 50% to the duration of all #Piling activities', projectCode: 'X', trainVersion: 'v1.0009', lessons: [{ when: 0, project: 'X', request: 'delay piling', impact: '+2d' }] });
  check('models: grounding has project + lessons + template + pack', /--- PROJECT ---/.test(g.system) && /EARLIER ON THIS SCOPE/.test(g.system) && /delay piling/.test(g.system) && /TEMPLATE HINT[\s\S]*duration-percent-increase/.test(g.system) && /v1\.0009/.test(g.system), g.system.slice(0, 200));
  check('models: grounding chips resolved', g.chips.length >= 1 && g.template === 'duration-percent-increase', JSON.stringify(g.chips));
  const oa = ML.parseChatResponse('openai', { choices: [{ message: { content: null, tool_calls: [{ function: { name: 'propose_edits', arguments: '{"op":"multiply_duration","value":1.5,"wbs_ids":["Piling"]}' } }] } }] });
  check('models: parse openai tool call', oa.toolArgs && oa.toolArgs.op === 'multiply_duration' && oa.toolArgs.value === 1.5, JSON.stringify(oa));
  const ol = ML.parseChatResponse('ollama', { message: { content: 'Sure', tool_calls: [{ function: { name: 'propose_edits', arguments: { op: 'delay_start', value: 3 } } }] } });
  check('models: parse ollama tool call', ol.toolArgs && ol.toolArgs.op === 'delay_start');
  const txt = ML.parseChatResponse('openai', { choices: [{ message: { content: 'Piling starts on day 12.' } }] });
  check('models: plain text answer passes through', txt.toolArgs === null && /day 12/.test(txt.text));
  const blob = ML.parseChatResponse('openai', { choices: [{ message: { content: 'Here: {"op":"add_lag_after","value":2}' } }] });
  check('models: JSON blob in content becomes tool args', blob.toolArgs && blob.toolArgs.op === 'add_lag_after');
  const norm = ML.normalizeArgs(p, oa.toolArgs, 'Add 50% to the duration of all #Piling activities');
  check('models: normalizeArgs coerces through agent.js', norm.kind === 'multiply_duration' && Math.abs(norm.value - 1.5) < 1e-9, JSON.stringify(norm));
  let captured = null;
  const fakeFetch = async (url, init) => { captured = { url, init }; return { ok: true, json: async () => ({ choices: [{ message: { content: 'ok' } }] }) }; };
  await ML.modelChat({ ...ML.presetById('9router'), apiKey: 'sk', model: 'm1' }, g, 'hi', fakeFetch);
  const sent = JSON.parse(captured.init.body);
  check('models: openai wire = /chat/completions + bearer + tool', /\/chat\/completions$/.test(captured.url) && captured.init.headers.Authorization === 'Bearer sk' && sent.model === 'm1' && sent.tools[0].function.name === 'propose_edits' && sent.messages[0].role === 'system', captured.url);
  const fakeOl = async (url) => { captured = { url }; return { ok: true, json: async () => ({ models: [{ name: 'scheduling-agent-3b:latest' }] }) }; };
  const h = await ML.providerHealth(ML.presetById('ollama'), fakeOl);
  check('models: ollama health via /api/tags', /\/api\/tags$/.test(captured.url) && h.ok && ML.pickModel('scheduling-agent-3b', h.models) === 'scheduling-agent-3b:latest');
  check('models: pickModel openai falls to first listed', ML.pickModel('', ['a', 'b'], '') === 'a' && ML.pickModel('', [], '') === '');
  check('App routes chat through models.js', /this\.modelStore\.chat\(/.test(appSrc) && /buildGrounding\(/.test(appSrc) && /resolveEditIntent\(p, msg, norm\.filter, norm[,)]/.test(appSrc) && !/ollamaChat\(/.test(appSrc));
  check('AgentTab has provider select', /agent-model-provider/.test(agentTabSrc));

  check('AgentTab uses MentionInput', /MentionInput/.test(agentTabSrc));
  check('AgentTab renders ProcessingSteps and MatchRows', /ProcessingSteps/.test(agentTabSrc) && /MatchRows/.test(agentTabSrc));
  check('App builds busy steps and per-message steps', /busySteps/.test(appSrc) && /buildProcessingSteps/.test(appSrc) && /agentReply\(/.test(appSrc));
}

// crews from chat: set / assign / release demand, capacity guard, structural add with crew
{
  const msg = 'Ground slab A needs 3 laborers';
  check('crew: not intercepted as a query', !A.matchQuery(p, msg) || A.matchQuery(p, msg).type === 'count', JSON.stringify(A.matchQuery(p, msg)));
  const r = A.resolveEditIntent(p, msg);
  const e = r.proposal && r.proposal.edits;
  check('crew: "needs 3 laborers" → A12 LAB=3 only', r.kind === 'set_resource' && e.length === 1 && e[0].activityId === 'A12' && e[0].relatedId === 'LAB' && e[0].after === 3, JSON.stringify(e));
  const applied = A.applyEdits(p, e);
  check('crew: applyEdits sets req, original untouched', applied.activities.find(a => a.id === 'A12').req.LAB === 3 && p.activities.find(a => a.id === 'A12').req.LAB === e[0].before);

  const as = A.resolveEditIntent(p, 'Assign 2 #CRP to #A14');
  check('crew: assign 2 #CRP to #A14', as.ok && as.proposal.edits.length === 1 && as.proposal.edits[0].activityId === 'A14' && as.proposal.edits[0].after === 2, JSON.stringify(as.proposal && as.proposal.edits));
  const withCrp = A.applyEdits(p, as.proposal.edits);
  const rel = A.resolveEditIntent(withCrp, 'Release carpenters from #A14');
  const cleared = rel.ok && A.applyEdits(withCrp, rel.proposal.edits).activities.find(a => a.id === 'A14');
  check('crew: release removes the key', cleared && !('CRP' in cleared.req), JSON.stringify(cleared && cleared.req));

  const over = A.resolveEditIntent(p, '#A7 needs 2 piling rigs');
  check('crew: over capacity is refused', !over.ok && over.warnings.some(w => /capacity is 1/.test(w)), over.warnings.join(' | '));
  check('crew: "add 5 days to the duration" stays a duration edit', A.resolveEditIntent(p, 'Add 5 days to the duration of #A12').kind === 'add_duration_days');

  const st = A.parseStructural(p, 'Add activity "Curing" of 5 days after #A12 with 2 laborers');
  const sp = A.buildStructuralProposal(p, st);
  const added = A.applyStructural(p, sp.structural);
  const neu = added.activities.find(a => a.id === sp.structural.newId);
  check('crew: structural add carries demand', neu && neu.name === 'Curing' && neu.dur === 5 && neu.req.LAB === 2 && /2 Laborers/.test(sp.rows[0].after), JSON.stringify(neu));
  const { runHealth } = await import('../src/agent/dcma.js');
  const un = runHealth(added, E.solveCPM(added)).find(c => c.id === 'dcma-unassigned-work');
  check('crew: health does not flag the crewed add', un && !(un.ids || []).includes(neu.id), JSON.stringify(un && un.ids));
  const bad = A.parseStructural(p, 'Add activity "Curing" of 5 days after #A12 with 3 piling rigs');
  check('crew: structural add over capacity errors', bad && /capacity is 1/.test(bad.error || ''), JSON.stringify(bad));
}

// crash advice with money + reload persistence wiring
{
  check('crash: "What should I crash?" is a crash_advice query', (A.matchQuery(p, 'What should I crash?') || {}).type === 'crash_advice');
  check('crash: "Crash #A7 by 20%" stays an edit', !A.matchQuery(p, 'Crash #A7 by 20%') && A.resolveEditIntent(p, 'Crash #A7 by 20%').kind === 'multiply_duration');
  const order = E.makeOrder(p, 'LST');
  const ranked = A.crashAdvice(p, (id, cut) => E.crashWhatIf(p, id, cut, { mode: 'airl', order }));
  const crashable = p.activities.filter(a => a.crash && a.dur > 0).length;
  const sorted = ranked.every((r, i) => i === 0 || ranked[i - 1].net >= r.net);
  const direct = E.crashWhatIf(p, ranked[0].actId, ranked[0].cut, { mode: 'airl', order });
  check('crash: one best option per crashable activity, sorted by net', ranked.length === crashable && sorted && direct.net === ranked[0].net, ranked.slice(0, 3).map(r => `${r.actId}-${r.cut}d:${r.net}`).join(' '));
  const fs = await import('node:fs');
  const appSrc = appSource();
  check('App answers crash_advice with a duration proposal', /q\.type === 'crash_advice'/.test(appSrc) && /Agent\.crashAdvice\(/.test(appSrc));
  check('App blocks chat switching while a reply is pending', /agentSessionNew(?: = \(\) => |\((?:this:\s*any)?\)(?::\s*\w+)?\s*\{\s*return\s*\()!this\.state\.agent\.busy/.test(appSrc) && /agentSessionOpen(?: = \(id\) =>|\((?:this:\s*any,\s*)?id(?::\s*\w+)?\)(?::\s*\w+)?)\s*\{\s*if \(this\.state\.agent\.busy\) return;/.test(appSrc));
  check('App persists updates feed and scenarios', /lsWrite\(UPDATES_KEY/.test(appSrc) && /this\.saveScenarios\(\)/.test(appSrc) && /this\.scenarios = this\.loadScenarios\(\)/.test(appSrc));
}

// Accuracy benchmark (evalset.js): the rule parser must answer every case.
{
  const r = await EV.runEval(q => EV.rulesAnswer(p, q));
  check(`eval: rule parser ${r.pass}/${r.total}`, r.pass === r.total, r.rows.filter(x => !x.pass).map(x => x.q + ' — ' + x.why).join(' | '));
  // model op is used only when the wording names none; the wording wins otherwise
  const byModel = A.resolveEditIntent(p, 'Deal with #A7 like we discussed', null, { kind: 'add_duration_days', value: 4 });
  check('eval: model op fills in when the rules find none', byModel.ok && byModel.kind === 'add_duration_days' && byModel.value === 4 && byModel.proposal.edits[0].activityId === 'A7', byModel.kind);
  const wording = A.resolveEditIntent(p, 'Extend #A7 by 3 days', null, { kind: 'delay_start', value: 9 });
  check('eval: wording beats the model op', wording.kind === 'add_duration_days' && wording.value === 3, wording.kind);
  const crewOp = ML.editFromModel(p, 'Put the steel crew on it for #A14', { op: 'set_resource', value: 2, crew_resource_id: 'STL' });
  check('eval: model set_resource needs a real crew id', crewOp && crewOp.kind === 'set_resource' && crewOp.value === 2, crewOp && crewOp.kind);
  check('eval: model set_resource with an unknown crew is refused', ML.editFromModel(p, 'Put someone on #A14', { op: 'set_resource', value: 2, crew_resource_id: 'NOPE' }) === null);
  // a perfect model answer scores 100 %
  const perfect = await EV.runEval(q => EV.EVAL_CASES.find(c => c.q === q));
  check('eval: scoring accepts exact answers', perfect.pass === perfect.total);
  check('eval: scoring rejects a wrong scope', !EV.scoreCase(EV.EVAL_CASES[0], { ...EV.EVAL_CASES[0], ids: ['A7'] }).pass);
  // DSH-030..032: the dashboard cases (PRD 7.5) on the Executive summary board
  const board = EV.dashEvalBoard(), cpm = E.solveCPM(p), bad = EV.DASH_CASES.map(c => [c, EV.scoreDashCase(c, EV.dashAnswer(p, cpm, EV.dashCaseBoard(c), c.q))]).filter(([, s]) => !s.pass);
  check(`eval: dashboard cases ${EV.DASH_CASES.length - bad.length}/${EV.DASH_CASES.length}`, !bad.length, bad.map(([c, s]) => c.q + ' — ' + s.why).join(' | '));
  check('eval: no edit case reads as a dashboard request', EV.EVAL_CASES.every(c => !EV.dashAnswer(p, cpm, board, c.q)));
}

// normalizeArgs: percent coercion, whole days, #mentions win, bogus ids dropped
{
  const n1 = ML.normalizeArgs(p, { op: 'multiply_duration', value: 20, activity_ids: ['A7'] }, 'do the thing to #A7');
  check('normalize: percent 20 becomes factor 1.2', Math.abs(n1.value - 1.2) < 1e-9, n1.value);
  const n2 = ML.normalizeArgs(p, { op: 'add_duration_days', value: 2.6, activity_ids: ['A7'] }, 'something about #A7');
  check('normalize: day values round to whole days', n2.value === 3, n2.value);
  const n3 = ML.normalizeArgs(p, { op: 'delay_start', value: 2, activity_ids: ['A9'] }, 'hold #A12 a little');
  check('normalize: explicit #mention beats the model scope', n3.filter.activityIds.join() === 'A12', JSON.stringify(n3.filter));
  const n4 = ML.normalizeArgs(p, { op: 'rm_rf', value: 1, activity_ids: ['ZZ9'], wbs_ids: ['Nope'], name_contains: 'qqqq' }, 'hmm');
  check('normalize: unknown op / ids / names are dropped', n4.kind === 'unknown' && !n4.filter.activityIds.length && !n4.filter.wbsIds.length && !n4.filter.nameContains, JSON.stringify(n4));
  const g2 = ML.buildGrounding({ project: p, message: 'When does #A7 finish?', cpm: E.solveCPM(p) });
  check('grounding: activity catalog with CPM facts', /--- ACTIVITIES ---/.test(g2.system) && /A7 [^\n]*TF 0 critical/.test(g2.system) && /CPM finish day 129/.test(g2.system), (g2.system.match(/A7 [^\n]*/) || [''])[0]);
  const hist = ML.chatHistory([{ role: 'user', text: 'a' }, { role: 'agent', text: 'b' }, { role: 'system', text: 'x' }]);
  check('history: user/agent turns map to user/assistant', hist.length === 2 && hist[1].role === 'assistant');
}

// Anthropic wire + parse
{
  let cap = null;
  const fake = async (url, init) => { cap = { url, init }; return { ok: true, json: async () => ({ stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: '…' }, { type: 'text', text: 'Proposing.' }, { type: 'tool_use', name: 'propose_edits', input: { op: 'delay_start', value: 5, activity_ids: ['A18'] } }] }) }; };
  const claude = { ...ML.presetById('claude'), apiKey: 'sk-ant-xyz', model: 'claude-opus-5-5' };
  const out = await ML.modelChat(claude, { system: 'SYS' }, 'Push #A18 back 5 days', fake, [{ role: 'assistant', content: 'hello' }, { role: 'user', content: 'earlier' }]);
  const body = JSON.parse(cap.init.body);
  check('anthropic: /messages with x-api-key + version', /\/v1\/messages$/.test(cap.url) && cap.init.headers['x-api-key'] === 'sk-ant-xyz' && cap.init.headers['anthropic-version'] === '2023-06-01', cap.url);
  check('anthropic: system top-level, tools input_schema, no temperature', body.system === 'SYS' && body.tools[0].name === 'propose_edits' && body.tools[0].input_schema && !('temperature' in body) && body.max_tokens > 0);
  check('anthropic: history starts with user and alternates', body.messages[0].role === 'user' && body.messages.every((m, i) => i === 0 || m.role !== body.messages[i - 1].role), JSON.stringify(body.messages.map(m => m.role)));
  check('anthropic: tool_use parsed, thinking ignored', out.toolArgs && out.toolArgs.op === 'delay_start' && out.text === 'Proposing.', JSON.stringify(out));
  let threw = '';
  try { ML.parseChatResponse('anthropic', { stop_reason: 'refusal', content: [] }); } catch (e) { threw = e.message; }
  check('anthropic: refusal surfaces as an error', /declined/.test(threw));
  check('claude preset needs a key and lists current models', claude.needsKey && ML.CLAUDE_MODELS.includes('claude-opus-5-5'));
  check('claude preset defaults to claude-sonnet-5-5', ML.presetById('claude').model === 'claude-sonnet-5-5');
}

// Model setup server: keys never leave, blank keeps, disconnect clears, unknown provider rejected
{
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'airl-ms-')), 'model-setup.local.json');
  const upstream = [];
  const fakeFetch = async (url, init) => { upstream.push({ url, init }); if (init && init.headers && init.headers['x-api-key'] === 'sk-ant-REFUSED-0000') return { ok: false, status: 401, json: async () => ({ error: { message: 'invalid x-api-key' } }), text: async () => 'invalid x-api-key' }; return { ok: true, status: 200, json: async () => (/models$/.test(url) ? { data: [{ id: 'claude-opus-5-5' }, { id: 'claude-haiku-4-5' }] } : { content: [{ type: 'text', text: 'hi' }] }) }; };
  const cliCalls = [], cliState = { in: false };
  const fakeCli = {
    status: async () => { cliCalls.push('status'); return cliState.in ? { ok: true, account: 'max' } : { ok: false, detail: 'Not signed in.' }; },
    login: async () => { cliCalls.push('login'); cliState.in = true; return { ok: true, account: 'max' }; },
    chat: async (model, system, messages) => { cliCalls.push(['chat', model, system, messages.length]); return { toolArgs: null, text: 'from the login' }; },
  };
  const fakeLookup = async () => [{ address: '203.0.113.10', family: 4 }]; // a public answer: no real DNS in the test
  const mw = MS.modelSetupMiddleware(file, fakeFetch, fakeCli, { lookup: fakeLookup });
  const LOCAL = { remoteAddress: '127.0.0.1' };
  const call = (method, url, body, headers = {}, socket = {}) => new Promise((resolve) => {
    const chunks = body ? [Buffer.from(JSON.stringify(body))] : [];
    const req = { method, url, headers: { host: '127.0.0.1:33033', ...headers }, socket, on(ev, fn) { if (ev === 'data') chunks.forEach(fn); if (ev === 'end') setTimeout(fn, 0); return req; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, end(t) { resolve({ status: res.statusCode, json: JSON.parse(t || '{}'), raw: t || '' }); } };
    mw(req, res, () => resolve({ status: 'next' }));
  });
  const secret = ['sk', 'ant', 'api03', 'SECRETSECRET', '9999'].join('-'); // built at run time: a literal looks like a live key to secret scanners (QA-23)
  let r = await call('PUT', '/api/model-setup', { provider: { id: 'claude', apiKey: secret } });
  check('setup: save hides the key', r.status === 200 && !r.raw.includes(secret) && r.json.providers.claude.keySet && r.json.providers.claude.keyHint === 'sk-a…9999', r.raw);
  r = await call('PUT', '/api/model-setup', { provider: { id: 'claude', apiKey: '', model: 'claude-haiku-4-5' } });
  check('setup: blank key keeps the stored key', JSON.parse(fs.readFileSync(file, 'utf8')).providers.claude.apiKey === secret && r.json.providers.claude.model === 'claude-haiku-4-5');
  r = await call('POST', '/api/model-setup/test', { id: 'claude' });
  check('setup: test connects and lists models', r.json.ok && r.json.cfg.providers.claude.connected && r.json.models.length === 2 && upstream[0].init.headers['x-api-key'] === secret && !r.raw.includes(secret));
  r = await call('POST', '/api/model-setup/test', { id: 'claude', apiKey: 'sk-ant-REFUSED-0000', keepOld: true });
  { const disk = JSON.parse(fs.readFileSync(file, 'utf8')).providers.claude;
    check('setup: keepOld keeps the old key when a replacement key fails its test', !r.json.ok && disk.apiKey === secret && disk.connected === true && r.json.cfg.providers.claude.connected && !('keepOld' in disk), JSON.stringify({ ok: r.json.ok, connected: disk.connected })); }
  r = await call('POST', '/api/llm/chat', { id: 'claude', system: 's', messages: [{ role: 'user', content: 'hi' }] });
  check('setup: chat goes through the server', r.status === 200 && r.json.text === 'hi' && /\/messages$/.test(upstream[upstream.length - 1].url));
  r = await call('PUT', '/api/model-setup', { provider: { id: 'evil', apiKey: 'x' } });
  check('setup: unknown provider rejected', r.status === 400);
  r = await call('GET', '/api/model-setup', null, { 'sec-fetch-site': 'cross-site' });
  check('setup: cross-site blocked', r.status === 403);
  // Claude (login): the Claude Code CLI of this computer, no key; only for requests from this computer
  const LG = ML.presetById('claude-login');
  check('login: model ids read as names in the pickers (Claude ids and CLI aliases only)', ML.modelLabel('claude-sonnet-5-5') === 'Claude Sonnet 5.5' && ML.modelLabel('claude-haiku-4-5-20251001') === 'Claude Haiku 4.5' && ML.modelLabel('claude-opus-5') === 'Claude Opus 5'
    && ML.modelLabel('opus') === 'Claude Opus (latest)' && ML.modelLabel('deepseek-chat') === 'deepseek-chat' && ML.modelLabel('') === '');
  check('login: preset has no key and no base URL', LG.id === 'claude-login' && LG.kind === 'claude-cli' && !LG.needsKey && ML.providerFor({ providers: {} }, 'claude-login').models.includes('sonnet'));
  const hb = await ML.providerHealth(LG, fakeFetch), nUp = upstream.length;
  let cmErr = ''; try { await ML.callModel(LG, 's', [{ role: 'user', content: 'q' }], fakeFetch); } catch (e) { cmErr = e.message; }
  check('login: outside the local server it says where it works, and calls nothing', !hb.ok && /this computer/.test(hb.detail) && /this computer/.test(cmErr) && upstream.length === nUp);
  r = await call('POST', '/api/model-setup/test', { id: 'claude-login' });
  check('login: a request from another computer is refused', !r.json.ok && /this computer/.test(r.json.detail) && !cliCalls.length && !r.json.cfg.providers['claude-login'].connected);
  r = await call('POST', '/api/model-setup/test', { id: 'claude-login' }, {}, LOCAL);
  check('login: not signed in is reported, no login started by a status check', !r.json.ok && /Not signed in/.test(r.json.detail) && cliCalls.join() === 'status');
  r = await call('POST', '/api/model-setup/test', { id: 'claude-login', login: true }, {}, LOCAL);
  check('login: Connect starts the CLI login and connects', r.json.ok && cliCalls.join() === 'status,status,login' && r.json.cfg.providers['claude-login'].connected && r.json.cfg.providers['claude-login'].models.includes('opus') && !r.json.cfg.providers['claude-login'].keySet);
  check('login: connected with no key is ready', ML.providerReady(ML.providerFor(r.json.cfg, 'claude-login')));
  r = await call('POST', '/api/llm/chat', { id: 'claude-login', model: 'haiku', system: 'S', messages: [{ role: 'user', content: 'hi' }] }, {}, LOCAL);
  check('login: chat goes through the CLI, not through fetch', r.status === 200 && r.json.text === 'from the login' && JSON.stringify(cliCalls[cliCalls.length - 1]) === '["chat","haiku","S",1]' && upstream.length === nUp);
  r = await call('POST', '/api/llm/chat', { id: 'claude-login', system: 'S', messages: [] });
  check('login: chat from another computer is refused', r.status === 403 && /this computer/.test(r.json.error));
  const CC = await import('../claudeCli.mjs'), spawned = [];
  const fakeSpawn = (cmd, args, o) => { const sf = /system-prompt-file "?([^"]+system\.txt)/.exec([cmd, ...(args || [])].join(' ')); spawned.push({ cmd, args, o, sys: sf ? fs.readFileSync(sf[1], 'utf8') : '' }); const h = {}; const ch = { stdout: { on() {} }, stderr: { on() {} }, stdin: { on() {}, end(t) { ch.input = t; setTimeout(() => h.close(0), 0); } }, on(ev, fn) { h[ev] = fn; }, kill() {} }; return ch; };
  let badModel = ''; try { await CC.claudeChat('sonnet & calc', 's', [{ role: 'user', content: 'q' }], { spawnImpl: fakeSpawn }); } catch (e) { badModel = e.message; }
  check('login: a model id that is not a plain id never reaches the command line', /choose a model/.test(badModel) && !spawned.length);
  process.env.ANTHROPIC_API_KEY = 'sk-env-key';
  await CC.runClaude(['auth', 'status'], '', { spawnImpl: fakeSpawn });
  delete process.env.ANTHROPIC_API_KEY;
  check('login: the CLI runs without an API key from the environment', spawned.length === 1 && !('ANTHROPIC_API_KEY' in spawned[0].o.env));
  let chatErr = ''; try { await CC.claudeChat('haiku', 'SYS', [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }, { role: 'user', content: 'c' }], { spawnImpl: fakeSpawn }); } catch (e) { chatErr = e.message; }
  const line = [spawned[1].cmd, ...(spawned[1].args || [])].join(' ');
  check('login: with no tool calling, the brief carries the propose_edits schema (every operation and field)', /^SYS/.test(spawned[1].sys) && A.EDIT_OPS.every(op => spawned[1].sys.includes(op)) && /name_contains/.test(spawned[1].sys));
  check('login: the chat call has no tools, no MCP servers, no user settings, and reports an empty answer', /--restricted/.test(line) && /--strict-mcp-config/.test(line) && /--tools/.test(line) && /--model haiku/.test(line) && !/SYS/.test(line) && /Claude \(login\)/.test(chatErr));
  check('login: local addresses only', CC.isLoopback({ socket: LOCAL, headers: { host: '127.0.0.1:33033' } }) && CC.isLoopback({ socket: { remoteAddress: '::1' }, headers: { host: '[::1]:33033' } }) && CC.isLoopback({ socket: { remoteAddress: '::ffff:127.0.0.1' }, headers: { host: 'localhost:33033' } }) && !CC.isLoopback({ socket: { remoteAddress: '172.18.0.3' } }) && !CC.isLoopback({}));
  r = await call('PUT', '/api/model-setup', { provider: { id: 'claude', disconnect: true } });
  const saved = JSON.parse(fs.readFileSync(file, 'utf8')).providers.claude;
  check('setup: disconnect clears key and connection', saved.apiKey === '' && saved.connected === false && !r.json.providers.claude.keySet);
  check('setup: other paths fall through', (await call('GET', '/api/library')).status === 'next');
  check('setup: local file is gitignored', /model-setup\.local\.json/.test(fs.readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8')));
}

// AI Capabilities: online and local hosts, base URLs checked at the server, detected agents, orchestration fallback
{
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'airl-aicap-')), 'model-setup.local.json');
  const upstream = [], dns = { 'llm.example.com': '203.0.113.20', 'rebind.example.com': '10.0.0.9', 'api.openai.com': '203.0.113.30', 'api.anthropic.com': '203.0.113.40' };
  const lookup = async (h) => { if (!dns[h]) throw new Error('ENOTFOUND'); return [{ address: dns[h], family: 4 }]; };
  const down = new Set(), bad = new Set();
  let clock = Date.parse('2026-11-03T12:00:00Z');
  const fakeFetch = async (url, init) => {
    upstream.push({ url, init });
    if ([...down].some(h => url.includes(h))) throw new Error('connect ECONNREFUSED');
    if ([...bad].some(h => url.includes(h))) return { ok: false, status: 400, json: async () => ({ error: { message: 'bad request' } }) };
    return { ok: true, status: 200, json: async () => (/models$/.test(url) ? { data: [{ id: 'gpt-x' }, { id: 'gpt-y' }] } : /\/messages$/.test(url) ? { content: [{ type: 'text', text: 'from claude' }] } : { choices: [{ message: { content: 'from ' + new URL(url).hostname } }] }) };
  };
  const detect = () => [{ id: 'claude-code', found: true }, { id: 'codex', found: false }];
  const mw = MS.modelSetupMiddleware(file, fakeFetch, undefined, { lookup, detect, now: () => clock });
  const call = (method, url, body, socket = { remoteAddress: '127.0.0.1' }) => new Promise((resolve) => {
    const chunks = body ? [Buffer.from(JSON.stringify(body))] : [];
    const req = { method, url, headers: { host: '127.0.0.1:33033' }, socket, on(ev, fn) { if (ev === 'data') chunks.forEach(fn); if (ev === 'end') setTimeout(fn, 0); return req; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, end(t) { resolve({ status: res.statusCode, json: JSON.parse(t || '{}'), raw: t || '' }); } };
    mw(req, res, () => resolve({ status: 'next' }));
  });
  const key = ['sk', 'proj', 'TESTKEY', '0000', '7777'].join('-'); // built at run time (QA-23)
  const hi = (id) => call('POST', '/api/llm/chat', { id, system: 's', messages: [{ role: 'user', content: 'hi' }] });
  const pausedOf = async (id) => ((await call('GET', '/api/model-setup')).json.paused || []).find(x => x.id === id);
  for (const id of ['openai', 'gemini']) { const p = ML.presetById(id); check('aicap: ' + id + ' preset is an online host that needs a key', p.id === id && p.needsKey && /^https:\/\//.test(p.baseUrl) && !p.local); }

  let r = await call('PUT', '/api/model-setup', { provider: { id: 'custom', baseUrl: 'https://llm.example.com/v1', apiKey: key } });
  check('aicap: an online custom host is accepted and the key is hidden', r.status === 200 && r.json.providers.custom.baseUrl === 'https://llm.example.com/v1' && r.json.providers.custom.keySet && !r.raw.includes(key), r.raw);
  for (const [bad, why] of [['http://169.254.169.254/latest', 'cloud metadata'], ['ftp://llm.example.com/v1', 'not http'], ['https://u:p@llm.example.com/v1', 'credentials in the URL'], ['http://10.0.0.5:8000/v1', 'private host not added'], ['http://llm.example.com/v1', 'plain http to an online host'], ['not a url', 'unreadable'], ['https://metadata.google.internal/v1', 'internal name']]) {
    r = await call('PUT', '/api/model-setup', { provider: { id: 'custom', baseUrl: bad } });
    check('aicap: bad base URL refused with 400 (' + why + ')', r.status === 400 && r.json.error, r.raw);
  }
  check('aicap: a refused URL is not stored', JSON.parse(fs.readFileSync(file, 'utf8')).providers.custom.baseUrl === 'https://llm.example.com/v1');
  r = await call('PUT', '/api/model-setup', { provider: { id: 'lmstudio', baseUrl: 'http://localhost:1234/v1' } });
  check('aicap: a host on this computer is always allowed over http', r.status === 200);
  r = await call('PUT', '/api/model-setup', { localHosts: ['10.0.0.5'] }, { remoteAddress: '172.18.0.3' });
  check('aicap: Local hosts can be changed only from this computer (a remote caller cannot open the private network)', r.status === 403 && !(JSON.parse(fs.readFileSync(file, 'utf8')).localHosts || []).length, r.raw);
  r = await call('PUT', '/api/model-setup', { localHosts: ['10.0.0.5', '169.254.169.254'] });
  check('aicap: a link-local (metadata) host can never be added', r.status === 400);
  r = await call('PUT', '/api/model-setup', { localHosts: ['10.0.0.5', 'gpu-box.lan', '10.0.0.5', 'http://x/'] });
  check('aicap: bad local host entries are refused', r.status === 400);
  r = await call('PUT', '/api/model-setup', { localHosts: ['10.0.0.5', 'GPU-Box.lan', '10.0.0.5'] });
  check('aicap: local hosts the user adds are kept (lower case, no duplicates)', r.status === 200 && JSON.stringify(r.json.localHosts) === '["10.0.0.5","gpu-box.lan"]', r.raw);
  r = await call('PUT', '/api/model-setup', { provider: { id: 'ollama', baseUrl: 'http://10.0.0.5:11434' } });
  check('aicap: an added network host is allowed over http', r.status === 200);

  const n0 = upstream.length;
  r = await call('POST', '/api/model-setup/test', { id: 'custom' });
  check('aicap: Test connection on the online host lists its models (mocked), key sent upstream, never back', r.json.ok && r.json.models.join() === 'gpt-x,gpt-y' && upstream[n0].init.headers.Authorization === 'Bearer ' + key && upstream[n0].init.redirect === 'manual' && !r.raw.includes(key), r.raw);
  await call('PUT', '/api/model-setup', { provider: { id: 'custom', baseUrl: 'https://rebind.example.com/v1' } });
  const n1 = upstream.length;
  r = await call('POST', '/api/model-setup/test', { id: 'custom' });
  check('aicap: a name that resolves to a private address is refused at call time, nothing is sent', !r.json.ok && /private/i.test(r.json.detail) && upstream.length === n1 && !r.json.cfg.providers.custom.connected, r.raw);

  // Agents: Skedy built in, plus the coding agents found on this computer; only from this computer
  r = await call('GET', '/api/model-setup/agents');
  check('aicap: agents list has Skedy (built in) and the detected CLIs', r.status === 200 && r.json.agents[0].id === 'skedy' && r.json.agents[0].builtIn && r.json.agents.some(a => a.id === 'claude-code' && a.found) && r.json.agents.some(a => a.id === 'codex' && !a.found) && !/[A-Z]:\\|\/usr\//.test(r.raw), r.raw);
  r = await call('GET', '/api/model-setup/agents', null, { remoteAddress: '172.18.0.3' });
  check('aicap: agent detection answers only this computer', r.status === 403);
  r = await call('PUT', '/api/model-setup', { agents: { skedy: { providerId: 'custom', model: ' gpt-y ' }, 'claude-code': { on: false } } });
  check('aicap: per-agent on/off and default model are saved', r.status === 200 && r.json.agents.skedy.model === 'gpt-y' && r.json.agents.skedy.providerId === 'custom' && r.json.agents['claude-code'].on === false, r.raw);
  r = await call('PUT', '/api/model-setup', { agents: { evil: { on: true } } });
  check('aicap: an unknown agent is refused', r.status === 400);
  r = await call('PUT', '/api/model-setup', { agents: { skedy: { on: false } } });
  check('aicap: the built-in agent cannot be switched off', r.status === 400);

  // Orchestration: chat default first, then the fallback order, then the rules
  r = await call('PUT', '/api/model-setup', { orchestration: { fallback: ['openai', 'evil'] } });
  check('aicap: unknown provider in the fallback order refused', r.status === 400);
  r = await call('PUT', '/api/model-setup', { orchestration: { fallback: ['typesafe'] } });
  check('aicap: a decision model cannot be a chat fallback', r.status === 400);
  await call('PUT', '/api/model-setup', { provider: { id: 'openai', apiKey: key } });
  await call('POST', '/api/model-setup/test', { id: 'openai' });
  await call('PUT', '/api/model-setup', { provider: { id: 'claude', apiKey: key } });
  await call('POST', '/api/model-setup/test', { id: 'claude' });
  r = await call('PUT', '/api/model-setup', { on: true, providerId: 'claude', orchestration: { fallback: ['lmstudio', 'openai', 'openai'] } });
  check('aicap: fallback order saved without duplicates', r.status === 200 && r.json.orchestration.fallback.join() === 'lmstudio,openai', r.raw);
  down.add('api.anthropic.com');
  r = await call('POST', '/api/llm/chat', { id: 'claude', system: 's', messages: [{ role: 'user', content: 'hi' }] });
  check('aicap: when the chat default fails, the next ready provider answers (lmstudio is not connected, skipped) and the reply says which', r.status === 200 && r.json.text === 'from api.openai.com' && r.json.via === 'openai', r.raw);
  down.add('api.openai.com');
  r = await call('POST', '/api/llm/chat', { id: 'claude', system: 's', messages: [{ role: 'user', content: 'hi' }] });
  check('aicap: when every provider fails the error comes back (the page falls back to the rules)', r.status === 502 && /ECONNREFUSED/.test(r.json.error), r.raw);

  // Model health (after pandacode's model_health): a provider that fails is paused, so the next turn does not wait on it
  const n2 = upstream.length;
  r = await hi('claude');
  check('health: every provider paused -> 502 at once, nothing sent upstream, the error says paused', r.status === 502 && upstream.length === n2 && /paused/i.test(r.json.error), r.raw);
  r = await call('GET', '/api/model-setup');
  const pc = (r.json.paused || []).find(x => x.id === 'claude');
  check('health: setup lists paused providers with until (10 min) and the reason, never the key', pc && pc.until - clock === 10 * 60e3 && /ECONNREFUSED/.test(pc.reason) && r.json.paused.some(x => x.id === 'openai') && !r.raw.includes(key), r.raw);
  r = await call('PUT', '/api/model-setup', { on: true });
  check('health: a save keeps the paused list in its answer', r.status === 200 && r.json.paused.length === 2, r.raw);
  down.clear();
  r = await call('POST', '/api/model-setup/allow', { id: 'claude' });
  check('health: Allow now lifts the pause', r.status === 200 && !r.json.paused.some(x => x.id === 'claude') && r.json.paused.some(x => x.id === 'openai'), r.raw);
  r = await call('POST', '/api/model-setup/allow', { id: 'evil' });
  check('health: Allow now refuses an unknown provider', r.status === 400);
  r = await hi('claude');
  check('health: an allowed provider answers itself again (no via)', r.status === 200 && r.json.text === 'from claude' && !r.json.via, r.raw);
  clock += 11 * 60e3; // openai's first pause is over
  down.add('api.openai.com');
  await hi('openai');
  check('health: a further failure doubles the pause (20 min)', ((await pausedOf('openai')) || {}).until - clock === 20 * 60e3);
  for (let i = 0; i < 5; i++) { clock += 3 * 3600e3; await hi('openai'); }
  check('health: the pause stops growing at 2 h', ((await pausedOf('openai')) || {}).until - clock === 2 * 3600e3);
  down.clear(); clock += 3 * 3600e3;
  r = await hi('openai');
  check('health: a success clears the pause and its count', r.status === 200 && !(await pausedOf('openai')), r.raw);
  bad.add('api.anthropic.com');
  r = await hi('claude');
  check('health: our own request error (HTTP 400) falls through but pauses nothing', r.status === 200 && r.json.via === 'openai' && !(await pausedOf('claude')), r.raw);
  bad.clear(); down.add('api.anthropic.com');
  r = await hi('claude');
  check('health: a paused chat default is skipped for the fallback', r.status === 200 && r.json.via === 'openai' && (await pausedOf('claude')), r.raw);
  const n3 = upstream.length; down.clear();
  r = await hi('claude');
  check('health: while paused the default is not even tried', r.json.via === 'openai' && upstream.length === n3 + 1 && upstream[n3].url.includes('openai'), r.raw);
  r = await call('POST', '/api/model-setup/test', { id: 'claude' });
  check('health: a passing Test connection lifts the pause', r.json.ok && !(r.json.cfg.paused || []).some(x => x.id === 'claude'), r.raw);
  // Streaming (review D-b): a fallback may answer only while the page has seen no text; after part of a reply the error goes to the page
  const streamCall = (body, m = mw) => new Promise((resolve) => {
    let raw = '';
    const req = { method: 'POST', url: '/api/llm/chat', headers: { host: '127.0.0.1:33033' }, socket: { remoteAddress: '127.0.0.1' }, on(ev, fn) { if (ev === 'data') fn(Buffer.from(JSON.stringify(body))); if (ev === 'end') setTimeout(fn, 0); return req; }, destroy() {} };
    const res = { statusCode: 200, setHeader() {}, writeHead(s) { res.statusCode = s; }, write(t) { raw += t; }, end(t) { resolve({ status: res.statusCode, raw: raw + (t || '') }); } };
    m(req, res, () => resolve({ status: 'next' }));
  });
  const ask = { id: 'claude', system: 's', messages: [{ role: 'user', content: 'hi' }], stream: true };
  down.add('api.anthropic.com');
  r = await streamCall(ask);
  check('stream: a provider that fails before any text still falls back', r.status === 200 && /from api\.openai\.com/.test(r.raw) && /"via":"openai"/.test(r.raw), r.raw);
  down.clear(); await call('POST', '/api/model-setup/allow', { id: 'claude' });
  const enc = new TextEncoder(), lines = ['{"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}', '{"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Half"}}'];
  const half = async (url, init) => {
    if (!url.includes('anthropic')) return fakeFetch(url, init);
    upstream.push({ url, init });
    let i = 0;
    return { ok: true, status: 200, headers: { get: () => 'text/event-stream' }, body: { getReader: () => ({ read: async () => { if (i < lines.length) return { done: false, value: enc.encode('data: ' + lines[i++] + '\n') }; throw new Error('connection reset'); } }) } };
  };
  const mwHalf = MS.modelSetupMiddleware(file, half, undefined, { lookup, detect, now: () => clock });
  const n4 = upstream.length;
  r = await streamCall(ask, mwHalf);
  check('stream: after part of a reply a failure is sent as an error, no fallback text is added after it', /"delta":"Half"/.test(r.raw) && /connection reset/.test(r.raw) && !/from api\.openai\.com/.test(r.raw) && !upstream.slice(n4).some(u => u.url.includes('openai')), r.raw);
  check('health: providerFault reads network, timeout, 401/403/429/5xx as provider faults, not 400/404 or a Stop',
    [new Error('x'), Object.assign(new Error('t'), { name: 'TimeoutError' }), ...[401, 403, 408, 429, 500, 503].map(status => Object.assign(new Error('h'), { status }))].every(MS.providerFault)
    && ![Object.assign(new Error('a'), { name: 'AbortError' }), ...[400, 404, 422].map(status => Object.assign(new Error('h'), { status }))].some(MS.providerFault));
  const NG = await import('../netguard.mjs'), SG = await import('../../server/guard.mjs');
  const addrs = ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.32.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '8.8.8.8', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:a00:1', '::7f00:1', '::a00:1', '0:0:0:0:0:ffff:a00:1', '::808:808', '2606:4700::1111', 'nonsense'];
  check('aicap: netguard and server/guard.mjs classify private addresses the same', addrs.every(a => NG.isPrivateAddress(a) === SG.isPrivateAddress(a)), addrs.filter(a => NG.isPrivateAddress(a) !== SG.isPrivateAddress(a)).join());
  const sep = path.delimiter, bins = new Set([path.join('/bin1', 'claude'), path.join('/bin2', 'codex.cmd')]);
  const det = MS.detectAgents({ PATH: ['/bin1', '/bin2'].join(sep), PATHEXT: '.EXE;.CMD' }, (f) => bins.has(f.toLowerCase()) || bins.has(f));
  check('aicap: detectAgents finds CLIs on PATH (with Windows extensions) and reports found only', det.find(a => a.id === 'claude-code').found && det.find(a => a.id === 'codex').found === (process.platform === 'win32') && !det.find(a => a.id === 'aider').found && det.every(a => Object.keys(a).join() === 'id,found'));
}

// F39 analysis tools: intents, cited answers, proposals never applied
{
  const AT = await import('../src/agent/analysisTools.ts');
  const { RIVERSIDE } = await import('../src/analysis/demo/riverside.ts');
  const PK = await import('../src/analysis/reports/pack.ts');
  check('analysis: eval intents', AT.ANALYSIS_EVAL.every(c => AT.detectAnalysisIntent(c.q) === c.key));
  const demo = AT.answerAnalysis('What is the P80 finish?', { isDemo: true, demo: RIVERSIDE });
  check('analysis: demo P80 answer cites run and links Risk', demo.text[1].b === RIVERSIDE.risk.p80 && /seed 42/.test(demo.meta) && demo.ref.to.join('/') === 'risk/results');
  const meta = { name: 'P', rev: 'rev 01', dataDate: '01/07/2024', startDate: '2024-07-01' };
  const env = { schedule: scheduleApi({ E, project: p }), project: p, meta, parity: { state: 'passed' }, F: PK.facts(E, p, '2024-07-01', null), sim: null, isDemo: false };
  check('analysis: no simulation → no P-date quoted', /No simulation/.test(AT.answerAnalysis('P80?', env).text[0]));
  check('analysis: no crash slopes → says where to set them', /not set/.test(AT.answerAnalysis('crash to least cost', env).text[0]));
  const crash = p.activities.filter(a => a.dur > 2).map(a => ({ id: a.id, maxCutWd: 1, slope: 2 }));
  const before = E.solveCPM(p).makespan;
  const r = AT.answerAnalysis('Crash to least cost', { ...env, crash });
  check('analysis: crash returns a proposal, project unchanged', r.proposal && r.proposal.cuts.length > 0 && E.solveCPM(p).makespan === before && E.solveCPM(r.proposal.project).makespan < before);
  {
    const TM = await import('../src/analysis/timecost/model.ts'), TC = await import('../src/analysis/timecost/costs.js');
    const inp = TC.emptyInputs(); for (const a of p.activities.filter(a => a.dur >= 5)) inp.activities[a.id] = { slope: 3 };
    TC.saveInputs('P', 'rev 01', inp);
    const slopes = TM.crashSlopes({ isDemo: false, project: p, meta, startDate: '2024-07-01' });
    const rs = AT.answerAnalysis('Crash to least cost', { ...env, crash: slopes });
    check('analysis: crash slopes come from Project setup (slope 3, cap 20% of remaining)', slopes.length > 0 && slopes.every(c => c.slope === 3 && c.maxCutWd === Math.floor(p.activities.find(a => a.id === c.id).dur * 0.2 + 1e-9)) && rs.proposal && rs.proposal.cuts.length > 0);
    const fs = await import('fs');
    check('analysis: App and Reports agents read crash slopes from setup', /crash: ctx\.isDemo \? \[\] : crashSlopes\(ctx\)/.test(appSource()) && /crash: R\.real \? crashSlopes\(ctx\)/.test(fs.readFileSync(new URL('../src/views/analysis/reports/Reports.tsx', import.meta.url), 'utf8')));
  }
  {
    // F39 gap: risk drivers, delay analysis, report pack and cost curve answer from the analysis modules and link their screen
    const id0 = p.activities.find(x => x.dur > 0).id, has = (x, to) => x.ref && x.ref.to.join('/') === to && x.record && x.record.module;
    const rd = AT.answerAnalysis('What are the top risk drivers?', { ...env, sim: { crit: [[id0, 0.82]], iterations: 1000, seed: 7, stamp: {} } });
    check('analysis: risk drivers rank criticality from the run and open Risk · Exposure', has(rd, 'risk/exposure') && rd.record.ids[0] === id0 && /82%/.test(rd.text[1].b) && /seed 7/.test(rd.meta));
    check('analysis: risk drivers without a simulation say to run one', AT.answerAnalysis('top risk drivers', env).state === 'unavailable');
    const fnd = { found: [{ module: 'Half-step', lines: [{ text: 'Half-step rev 01 → rev 02: the finish moved +3 wd.', cite: 'Half-step · rev 01' }] }], missing: ['Monte Carlo', 'TIA', 'Trend'] };
    const fo = AT.answerAnalysis('Summarise the TIA and half-step results', { ...env, findings: fnd, eot: { milestones: [{ id: 'M1', name: 'X', contract: '2024-10-01', claims: [{ ev: 'E1', claimed: 3, awarded: 2 }] }] } });
    check('analysis: forensic answer quotes the saved finding and the EoT totals, opens Forensics', has(fo, 'forensics/halfstep') && /moved \+3 wd/.test(fo.text[1]) && /1 claims, 3 wd claimed/.test(fo.text[1]));
    check('analysis: forensic with nothing saved is unavailable and links Forensics', ['forensic findings', 'delay analysis'].every(q => { const x = AT.answerAnalysis(q, { ...env, findings: { found: [], missing: [] } }); return x.state === 'unavailable' && x.ref.to[0] === 'forensics'; }));
    const rp = AT.answerAnalysis('Which reports are ready for the pack?', { ...env, findings: fnd });
    check('analysis: report pack lists what is saved and what was not run', has(rp, 'reports/reports') && /Half-step/.test(rp.text[1].b) && /not run: Monte Carlo, TIA, Trend/.test(rp.text[2]));
    const cc = AT.answerAnalysis('What does the time-cost curve say?', { ...env, crash });
    check('analysis: cost curve reads the full crash without proposing an edit', has(cc, 'timecost/crash') && !cc.proposal && /steps/.test(cc.text[2]) && AT.detectAnalysisIntent('Crash to least cost') === 'crash');
    check('analysis: every new answer is unavailable, not invented, without its data', ['top risk drivers', 'delay analysis', 'report pack', 'time-cost curve'].every(q => AT.answerAnalysis(q, env).state === 'unavailable'));
    check('analysis: new intents answer on the demo project with a record', ['top risk drivers', 'delay analysis', 'report pack', 'time-cost curve'].every(q => { const x = AT.answerAnalysis(q, { isDemo: true, demo: RIVERSIDE }); return x && x.ref && x.record.demo; }));
    check('wiring: schedule-agent answers (health, crash advice, driving path) carry a screen chip', /const SCREEN_OF = \{/.test(appSource()) && /crash_advice: \{ label: 'Time–Cost · Crash'/.test(appSource()) && /refs: \[\{ kind: 'screen', label: to\.label/.test(appSource()));
  }
  check('analysis: quality answer cites DCMA', /DCMA · rev 01/.test(AT.answerAnalysis('quality score', env).meta));
  // T-28-11: 'health score' answers from the scorecard composite, cited with version and data date; the Markdown report carries both
  {
    const SC = await import('../src/analysis/quality/scorecard.ts');
    const { scheduleOf } = await import('../src/analysis/quality/schedule.ts');
    const sc = SC.buildScorecard(scheduleOf(p, E.solveCPM(p)), { meta, startDate: meta.startDate });
    const h = AT.answerAnalysis('What is the health score?', { ...env, sc });
    check('analysis: health score answers the scorecard composite with version and data date', h.key === 'health' && h.text[1].b.startsWith(sc.score.toFixed(1) + ' · ' + sc.maturity.code) && h.meta.startsWith('Scorecard · rev 01 · DD 01/07/2024') && h.ref.to.join('/') === 'assurance/scorecard', h.meta);
    check('analysis: "quality score" still reads DCMA, "health score" the scorecard', AT.detectAnalysisIntent('What is the schedule quality score?') === 'quality' && AT.detectAnalysisIntent('show the scorecard') === 'health');
    const r = AT.withRecord('What is the health score?', h, env);
    check('analysis: health answer record carries rev and data date', r.record.rev === 'rev 01' && r.record.dataDate === '01/07/2024' && r.record.module === 'Assurance · Scorecard');
    const md = SC.scorecardMarkdown(sc, meta);
    check('scorecard Markdown report: version, data date, composite and every headline check', md.startsWith('# Health scorecard · P') && md.includes('Version: rev 01 · Data date: 01/07/2024') && md.includes('Score ' + sc.score.toFixed(1)) && sc.cards.every(k => md.includes('| ' + k.lbl + ' |')) && md.includes('## WBS level 1'));
    check('wiring: the agent health answer reads the Scorecard screen model', /env\.sc = scorecardModel\(ctx\)/.test(appSource()));
  }
  const mo = AT.answerAnalysis('Show the monthly metrics', { isDemo: true, demo: RIVERSIDE });
  check('analysis: demo monthly cites the period and links Reports · Monthly', /Oct 2024/.test(mo.text[0]) && /SPI\(t\) 0\.89/.test(mo.text[1].b) && mo.ref.to.join('/') === 'reports/monthly');
  check('analysis: monthly with one version asks for two', /two versions/.test(AT.answerAnalysis('monthly metrics', env).text[0]));
  // T-61-03 answer states, on fixtures: unavailable, parity fail, expired proposal.
  check('states: unavailable answers carry state and a link', ['P80?', 'crash to least cost', 'monthly metrics'].every(x => { const a = AT.answerAnalysis(x, env); return a.state === 'unavailable' && a.ref; }));
  const pf = { ...env, parity: { state: 'failed', mismatches: 3 } };
  const qa = AT.answerAnalysis('quality score', pf);
  check('states: parity fail keeps the answer and warns', qa.state === 'parity-fail' && /Parity failed on rev 01 \(3 mismatches\)/.test(qa.warn) && /DCMA/.test(qa.meta));
  check('states: parity fail does not mask unavailable', AT.answerAnalysis('P80?', pf).state === 'unavailable');
  check('states: parity passed adds no warning', !AT.answerAnalysis('quality score', env).warn);
  check('states: fresh proposal is not expired', r.proposal.basis.rev === 'rev 01' && AT.proposalExpired(r.proposal, { ...env, crash }) === null);
  check('states: proposal expires on another revision', /Made on rev 01; rev 02 is open/.test(AT.proposalExpired(r.proposal, { ...env, meta: { ...meta, rev: 'rev 02' } })));
  const moved = { ...p, activities: p.activities.map((a, k) => (k === p.activities.length - 1 ? { ...a, dur: a.dur + 5 } : a)) };
  check('states: proposal expires when the finish moved', /schedule changed/.test(AT.proposalExpired(r.proposal, { ...env, project: moved }) || ''));
  const rj = (await import('fs')).readFileSync(new URL('../src/views/analysis/reports/Reports.tsx', import.meta.url), 'utf8');
  check('states: Reports agent refuses an expired proposal and shows the warning', /const gone = proposalExpired\(p, env\)/.test(rj) && /c\.a\.warn \?/.test(rj));
  const app = appSource();
  check('analysis: main Agent tab routes analysis questions to answerAnalysis', /await this\.agentAnalysis\(msg, q\)/.test(app) && /answerAnalysis\(msg, env\)/.test(app));

  const fs0 = await import('fs');
  // T-61-11: every analysis preset on the construction dataset — intent, cited record, proposals never applied.
  const envC = { ...env, F: PK.facts(E, p, '2024-07-01', null), parity: null };
  const mk0 = E.solveCPM(p).makespan, snap = JSON.stringify(p.activities);
  const runs = AT.ANALYSIS_PRESETS.map(pr => { const q = AT.presetQuestion(pr, p); return { pr, q, a: AT.answerAnalysis(q, envC) }; });
  check('presets: one per module, each routes to its own intent', runs.length === AT.ANALYSIS_INTENTS.length && runs.every(r => AT.detectAnalysisIntent(r.q) === r.pr.key), runs.filter(r => AT.detectAnalysisIntent(r.q) !== r.pr.key).map(r => r.pr.key).join(','));
  check('presets: every answer carries a record naming module, version, data date and parity', runs.every(r => r.a && r.a.record && r.a.record.module && r.a.record.rev === 'rev 01' && r.a.record.dataDate === '01/07/2024' && r.a.record.parity === 'not checked'));
  check('presets: every unavailable answer names what is missing and links the step that fixes it', runs.filter(r => r.a.state === 'unavailable').every(r => r.a.ref && r.a.ref.to && r.a.text.length) && ['pdate', 'diff', 'fragnet', 'progress'].every(k => runs.find(r => r.pr.key === k).a.state === 'unavailable'), runs.filter(r => r.a.state === 'unavailable').map(r => r.pr.key).join(','));
  check('presets: the schedule is unchanged after every preset', E.solveCPM(p).makespan === mk0 && JSON.stringify(p.activities) === snap);
  const cl = runs.find(r => r.pr.key === 'cleanse').a;
  check('presets: cleanse returns a guarded proposal with rows, before/after finish and the fixes to re-apply', cl.proposal && cl.proposal.rows.length > 0 && cl.proposal.props.length === cl.proposal.rows.length && cl.proposal.guard && cl.proposal.guard.loops === 0 && /Finish .* → /.test(cl.proposal.summary[0]) && cl.record.ids.length > 0);
  const oe = runs.find(r => r.pr.key === 'openends').a;
  check('presets: Fix open ends is a cleanse proposal limited to the open-end and lead rules (T-39-10)', !!oe && (oe.proposal ? oe.proposal.title === 'Fix open ends' && oe.proposal.props.length > 0 && oe.proposal.props.every(x => x.rule === 'open' || x.rule === 'leads') && oe.proposal.props.length <= cl.proposal.props.length : /No open ends/.test(oe.text.join(''))), oe && (oe.proposal ? oe.proposal.props.length + ' fixes' : oe.text.join('')));
  check('wiring: a housekeeping request skips the old proposal and reaches the cleanse pipeline', /q\.type !== 'fix_housekeeping'/.test(app) && /key === 'openends' && q\.type === 'fix_housekeeping'/.test(app));
  const un = runs.find(r => r.pr.key === 'uncertainty').a;
  check('presets: uncertainty template is review-only with O/ML/P ranges', un.proposal && un.proposal.review && un.proposal.rows.every(x => /O [\d.]+ · ML [\d.]+ · P [\d.]+/.test(x.after)));
  const qu = runs.find(r => r.pr.key === 'quality').a, gu = runs.find(r => r.pr.key === 'guards').a;
  check('presets: quality and guards cite their module with a headline', qu.record.module === 'Assurance · DCMA' && qu.record.headline === String(envC.F.score) && gu.record.module === 'Assurance · Logic guards' && /loop/.test(gu.record.headline));
  check('record: parity pass / fail / not checked', AT.parityOf({ parity: { state: 'passed' } }) === 'pass' && AT.parityOf({ parity: { state: 'failed' } }) === 'fail' && AT.parityOf({ parity: { state: 'unknown' } }) === 'not checked' && AT.parityOf({ isDemo: true }) === 'pass');
  // forensic diff: named revisions, one revision, unknown name
  const upd = { ...p, activities: p.activities.map((a, k) => (k === 3 ? { ...a, dur: a.dur + 5 } : a)) };
  const revs = [{ label: 'Update 3', project: p, startDate: '2024-07-01' }, { label: 'Update 4', project: upd, startDate: '2024-07-01' }];
  const df = AT.answerAnalysis('Run a forensic diff of Update 3 against Update 4', { ...envC, revs });
  check('diff: "Update 3 against Update 4" compares those revisions and cites MIP 3.3', df.key === 'diff' && /^Update 3 → Update 4/.test(df.text[0]) && /changes/.test(df.record.headline) && /MIP 3\.3/.test(df.meta) && df.record.ids.includes(p.activities[3].id));
  check('diff: one revision → unavailable, says so plainly and offers "save version"', (t => /Only one version/.test(t) && /save version/.test(t))(AT.answerAnalysis('forensic diff', { ...envC, revs: revs.slice(0, 1) }).text.map(x => x.b || x).join('')));
  check('diff: an unknown revision name is not guessed', /No saved revision is called/.test(AT.answerAnalysis('diff Update 3 against Update 9', { ...envC, revs }).text[0]));
  // T-61-08 logic guard: a proposal whose schedule has a loop is not offered
  const loopP = { ...p, activities: p.activities.map(a => (a.id === p.activities[1].id ? { ...a, preds: [...(a.preds || []), { id: p.activities[5].id, type: 'FS', lag: 0 }] } : a)) };
  const bl = AT.guardProposal({ key: 'cleanse', record: { state: 'ok' }, proposal: { project: loopP }, ref: null });
  check('guard: a proposal that creates a loop is blocked with the loop named', bl.state === 'blocked' && !bl.proposal && /→/.test(bl.text[1].b));
  // demo: every preset answers, the schedule-changing ones as mock proposal cards
  const dm = AT.ANALYSIS_PRESETS.map(pr => AT.answerAnalysis(pr.q, { isDemo: true, demo: RIVERSIDE }));
  check('demo: every preset answers; cleanse, fragnet, uncertainty and progress show mock proposals', dm.every(a => a && a.record.parity === 'pass') && ['cleanse', 'fragnet', 'uncertainty', 'progress', 'crash'].every(k => dm.find(a => a.key === k).proposal.demo));
  check('demo tags (T-22-11): demo answers are marked demo, real ones are not; Save .md lists the reference chips', dm.every(a => a.record.demo === true) && runs.every(r => r.a.record.demo === false)
    && chatToMd([{ role: 'agent', text: 'P80', refs: [{ label: 'Risk · Simulation results · rev 07' }, { label: 'demo value' }] }]).includes('**References:** Risk · Simulation results · rev 07 · demo value'));
  // T-61-05 / T-61-10: answers saved as lessons and in sessions; the next run compares with the earlier one
  const mem = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };
  const { createLessons, buildBrain } = await import('../src/agent/brain.ts');
  let t = 1_790_000_000_000; const L = createLessons(mem(), () => t);
  const tag = { project: 'construction', version: 'rev 01' };
  L.add(AT.analysisLesson(tag, qu.record, 's1'));
  t += 86400000;
  const again = { ...qu.record, rev: 'rev 02', headline: '81' };
  const cmp = AT.compareEarlier(again, AT.earlierRuns(L.list(), 'construction', 'quality'));
  check('earlier run: compared through the saved lesson', cmp && cmp.text === `Earlier run on ${new Date(1_790_000_000_000).toISOString().slice(0, 10)} (rev 01): ${qu.record.headline} → now 81 (rev 02).` && cmp.lesson.session === 's1');
  check('earlier run: none for another project or module', !AT.compareEarlier(again, AT.earlierRuns(L.list(), 'other', 'quality')) && !AT.compareEarlier(again, AT.earlierRuns(L.list(), 'construction', 'pdate')));
  const brain = buildBrain([], L.list());
  check('knowledge network: the analysis lesson links its module node', brain.edges.some(e => e.t === 'n:assurance · dcma'));
  const SS = await import('../src/agent/sessions.ts');
  const S = SS.createSessions(mem()); const s1 = S.create({ project: 'construction' });
  S.save(s1.id, [{ role: 'user', text: 'quality score' }, { role: 'agent', text: 'x', record: qu.record, refs: [{ kind: 'parity', label: 'P6 parity: not checked' }] }]);
  const saved = SS.analysisAnswers(S.get(s1.id));
  check('sessions: analysis answers are saved with their record and sources', saved.length === 1 && saved[0].module === 'Assurance · DCMA' && saved[0].refs[0].label === 'P6 parity: not checked');
  // App and Agent tab wiring (static): chips from the record, Rerun, the Analysis preset group, cleanse accept + loop guard
  check('wiring: chips name module/version/data date, parity and activity IDs', /kind: 'source', label: `\$\{R\.module\} · \$\{R\.rev\} · DD \$\{R\.dataDate\}`/.test(app) && /'P6 parity: ' \+ R\.parity/.test(app) && /R\.ids\.map\(id => \(\{ kind: 'activity', id/.test(app));
  const tabSrc = fs0.readFileSync(new URL('../src/views/AgentTab.tsx', import.meta.url), 'utf8');
  check('wiring: Identify risks feeds lessons and earlier register decisions and uses the model only through answerRisksWithModel', /key === 'risks' && !ctx\.isDemo && p/.test(app) && /env\.lessons = this\.lessons/.test(app) && /riskHistoryFrom\(ctx\.store\.api/.test(app) && /await answerRisksWithModel\(msg, env/.test(app) && /providerReady\(prov\)/.test(app));
  check('wiring: Rerun re-asks the question; the Agent tab lists the Analysis presets', /onRerun: m\.role === 'agent' && m\.analysis && m\.q \? \(\) => this\.agentSend\(m\.q\)/.test(app) && /agAnalysisPresets = ANALYSIS_PRESETS/.test(app) && /data-testid="agent-rerun"/.test(tabSrc) && /agent-analysis-presets/.test(tabSrc));
  check('wiring: cleanse Accept re-applies the fixes and refuses a loop', /prop\.fix \? cleanseApply\(this\.project, prop\.fix\.props\)\.project/.test(app) && /loopBlock\(edited\)/.test(app));
  // US-RR01 'Identify risks': rules first, history second, a model only suggests; nothing is written without Accept
  {
    const REG = await import('../src/analysis/risk/register.ts');
    const rk = runs.find(r => r.pr.key === 'risks').a;
    check('risks: intent and preset route to Risk · Register; "risk drivers" stays the Exposure read-out', AT.detectAnalysisIntent('Identify risks') === 'risks' && AT.detectAnalysisIntent('What could go wrong with this schedule?') === 'risks' && AT.detectAnalysisIntent('Identify the risk drivers') === 'riskdrivers' && AT.detectAnalysisIntent('What are the top risk drivers?') === 'riskdrivers');
    check('risks: the rule parser leaves it alone (no query, no edit)', !A.matchQuery(p, 'Identify risks', {}) && A.resolveEditIntent(p, 'Identify risks').kind === 'unknown');
    const base = REG.proposeRisks(p, E.solveCPM(p), null);
    check('risks: the rows are the register generators\' proposals, as proposals (not applied)', rk.risks.ok && rk.risks.rows.length === base.length && base.length > 0 && rk.risks.rows.every(r => r.status === 'proposed' && r.origin === 'rule' && base.some(b => b.id === r.id && b.title === r.title)) && !rk.proposal);
    check('risks: cited like the other analysis presets (module · rev · status, record, parity) with Open in Register and a headline', rk.record.module === 'Risk · Register' && rk.record.rev === 'rev 01' && rk.record.dataDate === '01/07/2024' && rk.record.parity === 'not checked' && /^\d+ risk proposals?$/.test(rk.record.headline) && rk.ref.label === 'Open in Register' && rk.ref.to.join('/') === 'risk/register' && /Risk · Register · rev 01 · DD 01\/07\/2024/.test(rk.meta) && rk.record.ids.length > 0 && /\*\*P-\d\d\*\*.*· proposed ·/.test(rk.text.filter(x => typeof x === 'string').join('')));
    check('risks: no model → says it is deterministic (rules + lessons only)', /no model is connected/.test(rk.text.join('')) && /deterministic/.test(rk.meta) && rk.risks.deterministic === true);
    const again = AT.answerAnalysis('Identify risks', envC);
    check('risks: deterministic — the same schedule gives identical rows, text and record', JSON.stringify([rk.risks.rows, rk.text, rk.meta, rk.record]) === JSON.stringify([again.risks.rows, again.text, again.meta, again.record]));
    check('risks: the answer does not touch the schedule', E.solveCPM(p).makespan === mk0 && JSON.stringify(p.activities) === snap);
    // history: lessons on the scope, earlier register decisions, DCMA / drag cross-findings
    const { createLessons, scopeLessons } = await import('../src/agent/brain.ts');
    const first = rk.risks.rows[0], act0 = p.activities.find(x => x.id === first.acts[0]);
    const store = (() => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; })();
    const LS = createLessons(store, () => 1_790_000_000_000);
    LS.add({ project: 'construction', version: 'Update 1', request: 'Add 20% to ' + act0.name, summary: 's', impact: '48wd → 50wd (+2wd)', nodes: ['a:construction/' + act0.id], session: 's9' });
    LS.add({ project: 'construction', version: 'Update 1', request: 'unrelated scope', summary: 's', impact: '+9wd', nodes: ['a:construction/NOPE', 'n:nothing'] });
    LS.add(AT.analysisLesson({ project: 'construction', version: 'rev 01' }, rk.record, 's1')); // an earlier 'Identify risks' run is compared, not cited as a lesson
    const ls = AT.answerAnalysis('Identify risks', { ...envC, projectCode: 'construction', lessons: LS.list() });
    const fr = ls.risks.rows.find(r => r.id === first.id);
    check('risks: an accepted lesson on the scope is surfaced as a reference ("Earlier on this scope"), others are not', fr.evidence.some(e => e.kind === 'lesson' && /Add 20%/.test(e.label)) && /Earlier on this scope:\n- .*Add 20% to/.test(ls.text.join('')) && !/unrelated scope/.test(ls.text.join('')) && ls.risks.lessons.length === 1 && scopeLessons(LS.list(), { code: 'construction', activities: [act0] }).length === 1);
    check('risks: a lesson ranks its row ahead of rows without history', ls.risks.rows[0].id === fr.id && ls.risks.rows.length === rk.risks.rows.length);
    const kindRow = rk.risks.rows.find(r => r.kind === 'resource conflict') || rk.risks.rows[1];
    const hist = [{ version: 'Update 2', rows: [{ id: 'R-04', source: kindRow.kind, acts: [kindRow.acts[0]], status: 'accepted', prob: 55, o: 2, ml: 4, p: 9 }, { id: 'R-05', source: 'zzz', acts: ['A1'], status: 'closed', prob: 10, o: 1, ml: 2, p: 3 }] }];
    const rejected = rk.risks.rows[rk.risks.rows.length - 1];
    const hs = AT.answerAnalysis('Identify risks', { ...envC, riskHistory: hist, decided: { [rejected.text]: 'rejected' }, register: [{ id: 'R-09', source: base.find(b => b.id !== kindRow.id && b.id !== rejected.id).kind, acts: base.find(b => b.id !== kindRow.id && b.id !== rejected.id).acts, status: 'accepted' }] });
    const hk = hs.risks.rows.find(r => r.id === kindRow.id), hr = hs.risks.rows.find(r => r.id === rejected.id);
    check('risks: an earlier accepted decision on the same finding is cited and its settled figures are only a suggestion', hk.evidence.some(e => e.kind === 'decision' && /Accepted before as R-04 in Update 2/.test(e.label)) && hk.suggest && hk.suggest.source === 'history' && hk.suggest.prob === 55 && hk.prob === kindRow.prob && /accepted before as r-04/.test(hs.text.join('')));
    check('risks: a finding rejected earlier is flagged and ranked after the new ones; one already in the register is marked, not repeated as new', hr.state === 'rejected-before' && hs.risks.rows[hs.risks.rows.length - 1].id === rejected.id && hs.risks.rows.some(r => r.state === 'in-register' && r.inRegister === 'R-09') && /rejected before/.test(hs.text.join('')) && /already in the register/.test(hs.text.join('')));
    check('risks: DCMA / drag findings the agent grounds on are cross-cited', rk.risks.rows.some(r => r.evidence.some(e => e.kind === 'drag' || e.kind === 'dcma')) || !base.some(b => b.kind === 'drag' || b.kind === 'DCMA'));
    check('risks: riskHistoryFrom reads the other versions\' register rows and skips the open one', (() => { const api = { loadRecords: (cid, k) => (k === 'risk' ? [{ id: 'R-0' + cid, source: 'drag', acts: ['A1'], status: 'accepted' }] : []) }; const h = AT.riskHistoryFrom(api, [{ id: 1, label: 'Update 1' }, { id: 2, label: 'Update 2' }], { skip: 2 }); return h.length === 1 && h[0].version === 'Update 1' && h[0].rows[0].id === 'R-01' && AT.riskHistoryFrom({ loadRecords() { throw new Error('x'); } }, [{ id: 1 }]).length === 1; })());
    // the model: extra rows and rewordings are checked by rules; figures are suggestions; nothing is written
    const ids = p.activities.filter(x => x.dur > 0 && !base.some(b => b.acts.includes(x.id))).map(x => x.id), [a1, a2, a3, a4] = ids;
    const reply = { risks: [
      { title: 'Late steel delivery', text: 'Steel for ' + a1 + ' could arrive late', activity_ids: [a1], category: 'resource', probability: 0.4, optimistic: 2, most_likely: 5, pessimistic: 12 },
      { title: 'Percent as number', text: 'x', activity_ids: [a2], probability: 40, optimistic: 1, most_likely: 2, pessimistic: 3 },
      { title: 'Backwards range', text: 'x', activity_ids: [a3], probability: 0.2, optimistic: 9, most_likely: 4, pessimistic: 6 },
      { title: 'Ghost activity', text: 'x', activity_ids: ['ZZ99'], probability: 0.2, optimistic: 1, most_likely: 2, pessimistic: 3 },
      { title: 'Repeats a rule row', text: 'x', activity_ids: base[0].acts, probability: 0.2, optimistic: 1, most_likely: 2, pessimistic: 3 },
      { title: 'No figures at all', text: 'Access to ' + a4 + ' is tight', activity_ids: [a4] },
    ], rewrites: [{ id: base[0].id, title: 'Rephrased ' + base[0].acts.join(' + '), text: base[0].text + ' (rephrased)' }, { id: base[1].id, title: 'Drops the activity', text: 'nothing' }] };
    let sawSystem = '', calls = 0;
    const ask = async (system, messages) => { calls++; sawSystem = system; return { toolArgs: { op: 'multiply_duration', value: 2, activity_ids: [a1] }, text: '```json\n' + JSON.stringify(reply) + '\n```' }; };
    const regBefore = [{ id: 'R-01', title: 'Existing', acts: [a1], prob: 20, postProb: 20, o: 1, ml: 2, p: 3, status: 'accepted', source: 'drag' }], regSnap = JSON.stringify(regBefore);
    const spy = { saves: 0, saveRecord() { this.saves++; }, deleteRecord() { this.saves++; } };
    const ma = await AT.answerRisksWithModel('Identify risks', { ...envC, register: regBefore }, ask, 'claude/test');
    const mm = ma.risks.rows.filter(r => r.origin === 'model');
    check('risks: model call is grounded (activities, rule rows to avoid, JSON contract) and made once', calls === 1 && /--- ACTIVITIES ---/.test(sawSystem) && /--- RULE-BASED PROPOSALS ---/.test(sawSystem) && /probability is a fraction from 0 to 1/.test(sawSystem) && /cannot edit the register or the schedule/.test(sawSystem) && sawSystem.includes(base[0].id));
    check('risks: valid model rows are added as proposals tagged "model suggestion"; the rule rows stay', mm.length === 4 && mm[0].title === 'Late steel delivery' && mm[0].kind === 'model suggestion' && mm[0].status === 'proposed' && mm[0].id === 'M-01' && mm[1].id === 'M-02' && ma.risks.rows.filter(r => r.origin === 'rule').length === base.length && ma.risks.deterministic === false && /rules \+ lessons \+ model/.test(ma.meta) && !/no model is connected/.test(ma.text.join('')));
    check('risks: a valid model figure set is shown as a suggestion; the row keeps the register placeholders; category matched to the register list', mm[0].suggest && mm[0].suggest.source === 'model' && mm[0].suggest.prob === 40 && mm[0].suggest.o === 2 && mm[0].suggest.ml === 5 && mm[0].suggest.p === 12 && mm[0].prob === 25 && mm[0].ml === 3 && mm[0].category === 'Resource' && /suggested 40% · 2\/5\/12 wd \(model, not applied\)/.test(ma.text.join('')));
    const why = ma.risks.model.refused.map(x => x.what + ':' + x.why).join('|');
    check('risks: bad numbers are refused — probability 40 (not a fraction), O > ML — and shown with no suggestion', /Percent as number:probability must be a fraction/.test(why) && /Backwards range:impact needs O ≤ ML ≤ P/.test(why) && !ma.risks.rows.some(r => r.title === 'Percent as number' && r.suggest) && !ma.risks.rows.some(r => r.title === 'Backwards range' && r.suggest) && /Refused by the rules \(/.test(ma.text.join('')));
    check('risks: unknown activities and repeats of a rule row are dropped; a row with no figures (or only refused ones) keeps the placeholders and no suggestion', /Ghost activity:names no activity/.test(why) && /Repeats a rule row:repeats /.test(why) && !ma.risks.rows.some(r => r.title === 'Ghost activity' || r.title === 'Repeats a rule row') && ma.risks.rows.some(r => r.title === 'No figures at all' && !r.suggest && r.prob === 25));
    check('risks: a rewording is a suggestion beside the original and is refused when it drops an activity id', (() => { const w = ma.risks.rows.find(r => r.id === base[0].id), d = ma.risks.rows.find(r => r.id === base[1].id); return w.wording && w.title === base[0].title && w.text === base[0].text && /rephrased/.test(w.wording.text) && !d.wording && /dropped/.test(why); })());
    check('risks: the model\'s propose_edits call never reaches the register or the schedule', ma.risks.model.ignoredToolCall === true && JSON.stringify(regBefore) === regSnap && E.solveCPM(p).makespan === mk0 && JSON.stringify(p.activities) === snap && !ma.proposal);
    check('risks: nothing is written without Accept (register and store untouched)', spy.saves === 0 && JSON.stringify(regBefore) === regSnap);
    // Accept: the only write path
    const actIds = new Set(p.activities.map(x => x.id));
    const acc = AT.acceptRiskRows(regBefore, [mm[0], ma.risks.rows.find(r => r.id === base[0].id)], { actIds });
    check('risks: Accept appends rows with the register\'s own rules; model rows are sourced "model suggestion", figures stay placeholders, wording stays the original', acc.accepted.length === 2 && acc.register.length === 3 && acc.register[1].source === 'model suggestion' && acc.register[1].prob === 25 && acc.register[1].status === 'accepted' && acc.register[2].title === base[0].title && JSON.stringify(regBefore) === regSnap && acc.register.slice(1).every(r => REG.validateRisk(r, actIds) === ''));
    const acc2 = AT.acceptRiskRows(regBefore, [mm[0], ma.risks.rows.find(r => r.id === base[0].id)], { actIds, useSuggested: [mm[0].id], useWording: [base[0].id] });
    check('risks: suggested figures and wording apply only when the planner takes them', acc2.register[1].prob === 40 && acc2.register[1].o === 2 && acc2.register[1].ml === 5 && acc2.register[1].p === 12 && /rephrased/.test(acc2.register[2].description));
    const bad = AT.acceptRiskRows([], [{ id: 'M-09', kind: 'model suggestion', title: 'x', text: 'x', acts: ['ZZ99'], prob: 20, o: 1, ml: 2, p: 3 }, { id: 'M-10', kind: 'model suggestion', title: 'y', text: 'y', acts: [a1], prob: 20, o: 5, ml: 2, p: 3 }], { actIds });
    check('risks: Accept re-validates — unknown activity and O > ML are refused, register unchanged', bad.accepted.length === 0 && bad.refused.length === 2 && bad.register.length === 0);
    // failing / unreadable / absent model: the deterministic rows stand
    const down = await AT.answerRisksWithModel('Identify risks', envC, async () => { throw new Error('HTTP 500'); }, 'claude/test');
    check('risks: a failing model leaves the deterministic result and says so', down.risks.rows.length === base.length && down.risks.rows.every(r => r.origin === 'rule') && /Model unavailable \(HTTP 500\)/.test(down.text.join('')) && /deterministic/.test(down.meta));
    const junk = await AT.answerRisksWithModel('Identify risks', envC, async () => ({ text: 'sure, here are some thoughts' }), 'x');
    check('risks: an unreadable model reply adds nothing', junk.risks.rows.length === base.length && junk.risks.model.unreadable && /could not be read/.test(junk.text.join('')));
    check('risks: no ask function → same as the sync answer', JSON.stringify((await AT.answerRisksWithModel('Identify risks', envC, null)).risks.rows) === JSON.stringify(rk.risks.rows) && (await AT.answerRisksWithModel('P80?', envC, ask)).key === 'pdate');
    const dr = dm.find(a => a.key === 'risks');
    check('risks: the demo answers from the demo proposals, marked demo, linking the Register', dr && dr.record.demo && /3 risk proposals/.test(dr.record.headline) && dr.ref.to.join('/') === 'risk/register' && /no model is connected/.test(dr.text.join('')));
    check('risks: the preset label is in the English and Indonesian tables (locale parity)', ['en', 'id'].every(l => /"agent\.preset_risks": "/.test(fs0.readFileSync(new URL('../src/i18n/' + l + '.json', import.meta.url), 'utf8'))));
    check('risks: a project that does not solve says so instead of listing rows', (() => { const x = AT.answerAnalysis('Identify risks', { ...envC, cpm: { ok: false, error: 'loop' } }); return /does not solve: loop/.test(x.text[0]); })());
  }
}
// 9b. DCMA 14-point to specification (Assurance > Quality): the construction dataset as the fixture
{
  const { scheduleOf } = await import('../src/analysis/quality/schedule.ts');
  const { runDcma14, dcmaMarkdown, DEFAULT_THRESHOLDS } = await import('../src/analysis/quality/dcma14.ts');
  const s = scheduleOf(p, E.solveCPM(p));
  const res = runDcma14(s);
  const names = ['Logic', 'Leads', 'Lags', 'Relationship types', 'Hard constraints', 'High float', 'Negative float', 'High duration', 'Invalid dates', 'Resources', 'Missed tasks', 'Critical path test', 'CPLI', 'BEI'];
  check('DCMA 14-point: 14 checks in specification order', res.rows.length === 14 && res.rows.every((r, i) => r.no === i + 1 && r.name.startsWith(names[i])), res.rows.map(r => r.name.split(' ·')[0]).join(', '));
  check('DCMA 14-point: every check has numerator, denominator, value, threshold and a result', res.rows.every(r => 'num' in r && 'den' in r && r.fmt != null && r.thr && ['pass', 'warn', 'fail', 'n/c', 'info'].includes(r.result)));
  const hf = res.rows[5], strict = runDcma14(s, { floatWd: 0 }).rows[5];
  check('DCMA 14-point: a stricter High float limit flags more activities', DEFAULT_THRESHOLDS.floatWd === 44 && strict.num > hf.num && strict.ids.length === strict.num, `${hf.num} → ${strict.num}`);
  const md = dcmaMarkdown({ name: 'Construction', rev: 'Update 1', dataDate: '2024-07-15' }, res);
  check('DCMA 14-point: issue report holds project, version, data date, scheme and 14 table rows', /- Project: Construction/.test(md) && /- Version: Update 1/.test(md) && /- Data date: 2024-07-15/.test(md) && /- Scheme: DCMA 14-point/.test(md) && md.split('\n').filter(l => /^\| \d+ \|/.test(l)).length === 14);
}
// T-07-05: with no /api (static build) keys fall back to this browser's localStorage and survive a reload
{
  const { openModelStore, browserStore } = await import('../src/agent/models.js');
  const mem = {}; const storage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
  const ms = await openModelStore(storage);
  check('static build: model store falls back to browser mode when /api/model-setup is missing', ms.mode === 'browser');
  await ms.save({ provider: { id: 'openrouter', apiKey: 'sk-or-test-1234abcd' } });
  const reloaded = browserStore(storage);
  const p = reloaded.initial.providers.openrouter || {};
  check('static build: a saved key is still there after a reload (new store on the same localStorage)', p.apiKey === 'sk-or-test-1234abcd');
  // T-12-01/02: hosted and signed in, the store talks only to /api/ai/* and reads usage against the limit
  const realFetch = globalThis.fetch, seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push(String(url));
    if (url === '/api/ai/setup') return new Response(JSON.stringify({ on: true, providerId: 'openrouter', providers: { openrouter: { keySet: true, keyHint: '…abcd' } } }), { status: 200 });
    if (url === '/api/ai/usage') return new Response(JSON.stringify({ used: 60, limit: 60, windowMin: 60, resetsAt: '2026-09-30T10:00:00.000Z' }), { status: 200 });
    return new Response(JSON.stringify({ error: 'AI limit reached, resets at 10:00 UTC.', resetsAt: '2026-09-30T10:00:00.000Z' }), { status: 429 });
  };
  try {
    const hs = await openModelStore(storage);
    check('hosted: signed in, the model store uses the SchedMate server (/api/ai)', hs.mode === 'hosted' && !JSON.stringify(hs.initial).includes('sk-'));
    const u = await hs.usage();
    check('hosted: usage reads used, limit and reset time', u.used === 60 && u.limit === 60 && !!u.resetsAt);
    let err = null; try { await hs.chat('openrouter', 'm', 's', []); } catch (e) { err = e; }
    check('hosted: over the limit the chat error carries the reset time', err && err.status === 429 && err.resetsAt === '2026-09-30T10:00:00.000Z');
    check('hosted: no request goes to a provider domain', seen.every(x => x.startsWith('/api/ai/')));
  } finally { globalThis.fetch = realFetch; }
}
// ---- AGT-003: chat modes Ask / Plan / Agent
{
  const { modeReply, CHAT_MODES } = await import('../src/agent/steps.ts');
  const fs = await import('node:fs');
  const msg = { role: 'agent', text: 'Stretch 3 activities by 20%.', mode: 'rules', proposal: { id: 'p1', status: 'pending', summary: 's', edits: [{ activityId: 'A' }], matches: ['A'] } };
  check('modes: the three modes are ask, plan, agent', CHAT_MODES.join() === 'ask,plan,agent');
  check('modes: no mode set leaves the reply untouched (same object)', modeReply(msg) === msg && modeReply(msg, 'agent') === msg);
  const ask = modeReply(msg, 'ask');
  check('modes: Ask never produces a proposal, keeps the matches and says why', !('proposal' in ask) && ask.matches.join() === 'A' && ask.text.startsWith(msg.text) && ask.text.includes('Ask mode'));
  check('modes: Ask leaves a plain answer untouched', (() => { const q = { text: 'x' }; return modeReply(q, 'ask') === q && modeReply(q, 'plan') === q; })());
  const plan = modeReply(msg, 'plan');
  check('modes: Plan only proposes (pending, review only)', plan.proposal.status === 'pending' && plan.proposal.planOnly === true && plan.text === msg.text && !msg.proposal.planOnly);
  const chatSrc = (fs.readFileSync(new URL('../src/state/agentChat.ts', import.meta.url), 'utf8') + fs.readFileSync(new URL('../src/state/agentChatTurns.ts', import.meta.url), 'utf8')), agentSrc = fs.readFileSync(new URL('../src/state/agent.ts', import.meta.url), 'utf8');
  check('modes: every reply passes through the mode; Accept refuses a Plan proposal', agentSrc.includes('msg = modeReply(msg, this.state.agent.chatMode);') && chatSrc.includes('if (accept && prop.planOnly) return;'));
}
// ---- GEN-001: a CSV activity table attached in the chat is read by the Excel readers (no reader of its own)
{
  const { readSchedule } = await import('../src/io/readSchedule.js');
  const fs = await import('node:fs');
  const bytes = (s) => new TextEncoder().encode(s).buffer;
  const csv = '﻿Activity ID,Activity Name,Original Duration,Start,Finish\r\nA10,"Excavate, north pit",5,01-Jul-25,05-Jul-25\r\nA20,Pour base,3,06-Jul-25,08-Jul-25\r\n\r\nA30,Cure,2,09-Jul-25,10-Jul-25\r\n';
  const r = readSchedule(bytes(csv), 'plan.csv');
  const acts = r.project.activities.filter(a => /^A\d0$/.test(a.id));
  check('csv: comma file gives the three activities, the quoted comma stays in the name', r.kind === 'XLSX' && acts.length === 3 && acts[0].name === 'Excavate, north pit');
  const semi = readSchedule(bytes(csv.replace(/"Excavate, north pit"/, 'Excavate').replace(/,/g, ';')), 'plan.CSV');
  check('csv: semicolon file reads the same', semi.project.activities.filter(a => /^A\d0$/.test(a.id)).length === 3);
  let err = null; try { readSchedule(bytes('a,b\n1,2\n'), 'notes.csv'); } catch (e) { err = e; }
  check('csv: a table that is no schedule fails with a message', !!err && err.message.length > 10);
  const ioSrc = fs.readFileSync(new URL('../src/state/io.js', import.meta.url), 'utf8'), tabSrc = fs.readFileSync(new URL('../src/views/AgentTab.tsx', import.meta.url), 'utf8');
  check('csv: the chat import and the paperclip take .csv', ioSrc.includes('read = readSchedule(buf, name,') && fs.readFileSync(new URL('../src/io/readSchedule.js', import.meta.url), 'utf8').includes('return READERS.XLSX(bytes, csvToWorkbook(buf), opts)') && tabSrc.includes('.xlsm,.csv,'));
}
// 12. reply speed: slow (default) asks the model first, fast answers from the rules when they find an intent and asks the model only when they find nothing
{
  const RS = await import('../src/agent/replySpeed.ts');
  const { loadKit } = await import('./agent-harness.mjs');
  const kit = await loadKit();
  const mem = new Map(), st = { getItem: k => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)) };
  check('speed: default is slow (nothing stored)', RS.readReplySpeed(st) === 'slow' && RS.SPEEDS.join() === 'slow,fast');
  RS.writeReplySpeed('fast', st);
  check('speed: fast is kept under airl.agent.speed.v1, junk reads as slow', RS.readReplySpeed(st) === 'fast' && mem.get('airl.agent.speed.v1') === 'fast' && (mem.set('airl.agent.speed.v1', 'x'), RS.readReplySpeed(st)) === 'slow');
  check('speed: no storage reads as slow', RS.readReplySpeed({ getItem() { throw new Error('blocked'); } }) === 'slow');
  const mk = (speed, reply) => {
    const a = kit.makeApp(kit.E.datasets.construction(), { startDate: '2024-07-01' });
    a.agentAnalysis = async () => null; a.refreshAiUsage = () => {};
    a.state.agent.model = { on: true, providerId: 'ollama', providers: { ollama: { connected: true, model: 'test' } } };
    if (speed) a.state.agent.speed = speed;
    a.calls = 0; a.modelStore = { chat: async () => { a.calls++; if (reply === 'throw') throw new Error('model must not be called'); return reply; } };
    return a;
  };
  const ask = async (a, q) => { const n = a.state.agent.msgs.length; await a.agentSend(q); return a.state.agent.msgs.slice(n).filter(m => m.role === 'agent'); };
  const EDIT = 'Add 50% to the duration of all #Piling activities', OTHER = 'Tell me about the roof sequence';
  const slow = mk(null, { text: 'MODEL SAID' }); const [s] = await ask(slow, EDIT);
  check('speed slow (default): the model is asked first, even for a rule-parsable edit', slow.calls === 1 && /^llm:/.test(s.mode) && !s.proposal, slow.calls + ' ' + s.mode);
  const fast = mk('fast', 'throw'); const [f] = await ask(fast, EDIT);
  check('speed fast: a rule-parsable edit becomes the proposal without calling the model', fast.calls === 0 && f.mode === 'rules' && f.proposal && f.proposal.status === 'pending' && f.proposal.edits.length > 0, fast.calls + ' ' + f.mode);
  const fq = mk('fast', 'throw'); const [fa] = await ask(fq, 'When does #A16 finish?');
  check('speed fast: a query the rules answer does not call the model', fq.calls === 0 && fa.mode === 'rules' && !!fa.text, fq.calls + ' ' + fa.mode);
  const fo = mk('fast', { text: 'MODEL SAID' }); const [o] = await ask(fo, OTHER);
  check('speed fast: a message the rules cannot parse still calls the model', fo.calls === 1 && /^llm:/.test(o.mode) && o.text === 'MODEL SAID', fo.calls + ' ' + o.mode);
  const fm = mk('fast', { text: '' }); const [m2] = await ask(fm, OTHER);
  check('speed fast: the model is the only fallback, rules help text when it says nothing', fm.calls === 1 && m2.mode === 'rules', m2.mode);
}
// 13. Stop (HOM-014): a turn is a token; Stop ends it at once, aborts the model call, and whatever the stopped turn produces later is dropped
{
  const T = await import('../src/agent/turn.ts');
  const t = T.openTurn();
  check('turn: a new turn is live and its signal is not aborted', !t.stopped && !!t.signal && !t.signal.aborted);
  check('turn: stop() ends it once and aborts its signal', t.stop() === true && t.stopped && t.signal.aborted && t.stop() === false);
  const ML = await import('../src/agent/models.js');
  let seen = null; const ac = new AbortController(); ac.abort();
  const sigFetch = async (url, init) => { seen = init.signal; if (init.signal.aborted) throw new DOMException('aborted', 'AbortError'); return { ok: true, json: async () => ({ message: { content: 'x' } }) }; };
  let abErr = ''; try { await ML.callModel({ id: 'ollama', kind: 'ollama', name: 'Ollama', baseUrl: 'http://x', model: 'm' }, 's', [{ role: 'user', content: 'q' }], sigFetch, null, ac.signal); } catch (e) { abErr = e.name; }
  check('callModel: a caller signal reaches fetch (an aborted one stops the call)', !!seen && seen.aborted && abErr === 'AbortError', abErr);
  const { loadKit } = await import('./agent-harness.mjs');
  const kit = await loadKit();
  const mk = () => {
    const a = kit.makeApp(kit.E.datasets.construction(), { startDate: '2024-07-01' });
    a.agentAnalysis = async () => null; a.refreshAiUsage = () => {};
    a.state.agent.model = { on: true, providerId: 'ollama', providers: { ollama: { connected: true, model: 'test' } } };
    a.pending = []; a.modelStore = { chat: (id, model, sys, msgs, onDelta, signal) => new Promise((res, rej) => a.pending.push({ res, rej, signal })) };
    return a;
  };
  const tick = () => new Promise(r => setTimeout(r, 10));
  const EDIT = 'Add 50% to the duration of all #Piling activities';
  const a = mk(), n0 = a.state.agent.msgs.length;
  const run = a.agentSend(EDIT); await tick();
  check('stop: the turn waits on the model and Skedy is busy', a.pending.length === 1 && a.state.agent.busy === true);
  a.agentStop();
  check('stop: Skedy is idle at once and the model call is aborted', a.state.agent.busy === false && a.pending[0].signal && a.pending[0].signal.aborted);
  a.pending[0].res({ toolArgs: { operation: 'multiply_duration', value: 1.5, filter: { wbs: 'Piling' } }, text: '' }); await run; // the model answers late
  const after = a.state.agent.msgs.slice(n0);
  check('stop: the late reply and its proposal never reach the thread', after.filter(m => m.role === 'agent' && !m.stopped).length === 0 && !after.some(m => m.proposal), JSON.stringify(after.map(m => [m.role, m.stopped || false])));
  check('stop: the thread says the turn was stopped (one note, marked stopped)', after.filter(m => m.stopped).length === 1 && after[0].role === 'user');
  const b = mk();
  const one = b.agentSend(EDIT); await tick(); b.agentStop();
  const two = b.agentSend('Tell me about the roof sequence'); await tick();
  check('stop: a new turn can start right after Stop', b.state.agent.busy === true && b.pending.length === 2);
  b.pending[0].rej(new DOMException('aborted', 'AbortError')); await one;
  check('stop: the stopped turn ending late does not end the new turn', b.state.agent.busy === true);
  b.pending[1].res({ text: 'NEW TURN ANSWER' }); await two;
  const last = b.state.agent.msgs.filter(m => m.role === 'agent' && !m.stopped);
  check('stop: only the new turn answers; the stopped one wrote no warning', last.length === 1 && last[0].text === 'NEW TURN ANSWER' && b.state.agent.busy === false, JSON.stringify(last.map(m => m.text.slice(0, 40))));
  const c = mk(); c.modelStore = { chat: async () => { throw new Error('down'); } };
  const nc = c.state.agent.msgs.length; await c.agentSend('Tell me about the roof sequence');
  const cm = c.state.agent.msgs.slice(nc).filter(m => m.role === 'agent');
  check('provider error: the warning is marked providerError and the rules still answer after it', cm.length === 2 && cm[0].providerError === true && !cm[1].providerError, JSON.stringify(cm.map(m => m.providerError || false)));
  c.agentStop();
  check('stop with no turn running does nothing', c.state.agent.busy === false && c.state.agent.msgs.length === nc + 3);
}
// 14. HUB-021: every catalogue case of evalset.js is answered by the rule path (no model) from the feature catalogue, with its Open chip, no edit
{
  const { loadKit } = await import('./agent-harness.mjs');
  const { loadFeatures } = await import('./lib-workspace.mjs');
  const kit = await loadKit(), features = (await loadFeatures()).map(x => x.d), bad = [];
  for (const c of EV.CATALOGUE_CASES) {
    const a = kit.makeApp(kit.E.datasets.construction(), { startDate: '2024-07-01' });
    a.wsFeatures = () => features; a.agentAnalysis = async () => null;
    await a.agentSend(c.q);
    const r = a.state.agent.msgs.filter(m => m.role === 'agent').pop();
    if (!r || r.mode !== 'rules' || r.proposal || !(r.opens || []).length || r.opens[0].feature !== c.feature) bad.push(c.q + ' -> ' + JSON.stringify(r && r.opens));
    if (A.resolveEditIntent(p, c.q).kind !== 'unknown') bad.push(c.q + ' parses as an edit');
  }
  check(`eval: catalogue cases ${EV.CATALOGUE_CASES.length - bad.length}/${EV.CATALOGUE_CASES.length} answered offline with their Open chip`, !bad.length, bad.join(' | '));
}
// 15. WF-T03: every plain question of ANSWER_CASES routes to its answer (agent/answers.js); no edit case, catalogue case, analysis preset or broad case is taken
{
  const AN = await import('../src/agent/answers.ts');
  const { ANALYSIS_PRESETS, detectAnalysisIntent } = await import('../src/agent/analysisTools.ts');
  const { BROAD_CASES } = await import('../src/agent/evalset.broad.ts');
  const { TOOL_TIER } = await import('../src/agent/tiers.ts');
  const miss = EV.ANSWER_CASES.filter(c => AN.routeAnswer(c.q) !== c.route).map(c => c.q + ' -> ' + AN.routeAnswer(c.q));
  check(`eval: answer cases ${EV.ANSWER_CASES.length - miss.length}/${EV.ANSWER_CASES.length} route to their answer`, !miss.length, miss.join(' | '));
  check('eval: every answer route is covered by a case and names a tier tool', AN.ANSWER_ROUTES.every(r => EV.ANSWER_CASES.some(c => c.route === r.key) && TOOL_TIER[r.tool]));
  const taken = [...EV.EVAL_CASES, ...EV.CATALOGUE_CASES, ...(BROAD_CASES || []), ...ANALYSIS_PRESETS].filter(c => AN.routeAnswer(c.q)).map(c => c.q);
  check('eval: no edit, catalogue, broad case or analysis preset is taken by an answer route', !taken.length, taken.join(' | '));
  check('eval: EoT / TIA questions reach the fragnet engine; summaries keep the delay-analysis read-out', EV.ANSWER_CASES.filter(c => c.route === 'tia').every(c => detectAnalysisIntent(c.q) === 'fragnet') && detectAnalysisIntent('Summarise the delay analysis') === 'forensic');
  const ex = AN.examplesFor(p, E.solveCPM(p)).join(' ');
  check('help examples use ids of the open project, never #J5 / #J14', !/#J\d/.test(ex) && (ex.match(/#(\w+)/g) || []).every(t => p.activities.some(a => a.id === t.slice(1))), ex);
}
// 16. WF-T03: the plain answers themselves (hand-computed network, every route through the App mixins): scripts/test-answers.mjs throws on the first wrong answer
try { await import('./test-answers.mjs'); check('answers: every plain-question answer is right (test-answers.mjs)', true); } catch (e) { check('answers: every plain-question answer is right (test-answers.mjs)', false, e.message.slice(0, 400)); }
// 17. WF-T18: files in and out (round trip back to P6, print, Excel look-ahead, .mpp, subcontractor merge): scripts/test-files-chat.mjs throws on the first wrong answer
try { await import('./test-files-chat.mjs'); check('files: back to P6, print, Excel look-ahead, .mpp and merge answer right (test-files-chat.mjs)', true); } catch (e) { check('files: back to P6, print, Excel look-ahead, .mpp and merge answer right (test-files-chat.mjs)', false, e.message.slice(0, 400)); }
console.log(fail ? `\n${fail} check(s) FAILED` : '\nAll agent checks passed');
process.exit(fail ? 1 : 0);
