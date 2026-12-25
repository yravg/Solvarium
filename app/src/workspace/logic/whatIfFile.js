import { engineApi } from '../../engine/engineApi.js';
import { auditSchedule, solveCPM } from '../../engine/engine.js';
import { validateProject, issueText } from '../../engine/validate.js';
import { addDays, daysBetween } from '../../io/xlsxGantt.js';
import { decodeSlvDocument, encodeSlvDocument } from '../../io/slvFormat.js';
import { writeXlsx } from '../../analysis/quality/xlsx.js';

const need = (ok, message) => { if (!ok) throw new Error(message); };
const whole = (n, min, max) => {
  need(Number.isSafeInteger(n) && n >= min && n <= max, `Enter a whole number from ${min} to ${max}.`);
  return n;
};
const iso = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && addDays(d, 0) === d;
const endIndex = (res, id) => Math.max(res.S[id], res.F[id] - 1);
const refuse = new Set(['link-unknown','link-dup','calendar-short','demand-unknown','horizon']);
const sameDates = (p, a, b) => a.ok && b.ok && a.makespan === b.makespan && p.activities.every(t => a.S[t.id] === b.S[t.id] && a.F[t.id] === b.F[t.id]);
const editable = a => a && a.kind !== 'LOE' && (!a.status || a.status === 'NotStart') && a.actStart == null && a.actFinish == null;

function calculate(project, day0, previous) {
  const checks = validateProject(project);
  need(checks.ok, issueText(checks.errors));
  const unsafe = checks.warnings.filter(w => refuse.has(w.code));
  need(!unsafe.length, issueText(unsafe));
  const res = engineApi.cpm(project), engine = engineApi.lastEngine;
  need(res.ok, res.error || 'The schedule could not be calculated.');
  need(res.makespan < project.horizon, 'Dates reach the end of the calendar. Extend the project horizon first.');
  const reference = engine === 'wasm' ? solveCPM(project) : res;
  if (reference !== res) need(sameDates(project, res, reference), 'The two scheduling engines disagree. Export is blocked.');
  const audit = auditSchedule(project, res);
  const conflicts = res.overloads.map(o => `${o.res} · ${addDays(day0, o.from)} to ${addDays(day0, o.to - 1)} · peak ${o.peak}`);
  const blockers = [...conflicts, ...audit.problems.filter(x => !res.overloads.some(o => x.startsWith(o.res + ': ') && /: [\d.e+-]+\/[\d.e+-]+ at day \d+$/.test(x))), ...(reference.violations || []).map(x => x.msg || x.kind || 'Constraint violation')];
  const rows = project.activities.map(a => {
    const id = a.id, start = addDays(day0, res.S[id]), end = addDays(day0, endIndex(res, id));
    need(Number.isInteger(res.S[id]) && Number.isInteger(res.F[id]) && res.S[id] >= 0 && res.S[id] <= res.F[id], `Check the dates of ${id}.`);
    const base = previous?.index.get(id);
    const delta = base ? daysBetween(base.end, end) : 0;
    const moved = !!base && (base.start !== start || !!delta);
    return { id, a, start, end, delta, moved, locked: !editable(a), critical: res.critical.has(id) };
  });
  const finish = rows.reduce((max, r) => r.end > max ? r.end : max, day0);
  return { project, res, engine, audit, blockers, warnings: checks.warnings.map(w => w.message), rows, index: new Map(rows.map(r => [r.id,r])), finish,
    delta: previous ? daysBetween(previous.finish, finish) : 0, changed: rows.filter(r => r.moved).length };
}

export function studySource({ project, meta = {}, layout, kind }) {
  const day0 = meta.day0 || project?.startDate;
  need(iso(day0), 'Missing or invalid start date. Set the project start in Solvarium and reopen a dated copy.');
  need(project?.activities?.length && Array.isArray(project.resources), 'No schedulable activities found.');
  need(!project.spiderSource, 'Use the native Spider calculation profile for this file.');
  need(project.activities.length <= 12000 && project.horizon <= 50000 && project.resources.length * project.horizon <= 12000000, 'Use the main project importer for a schedule this large.');
  need([...project.activities,...project.resources].every(r => typeof r?.id === 'string' && !(r.id in Object.prototype)), 'Invalid activity or resource ID. Check the source file.');
  need(!meta.otherSubjects?.length, 'Choose a single project in the main importer before comparing scenarios.');
  const copy = structuredClone(project);
  copy.startDate = day0;
  const base = calculate(copy, day0);
  const notes = [...(meta.warnings || [])];
  if (layout === 'gantt') notes.unshift('Excel bars are linked in row order. Check dependencies between rows, transfer slots and release dates before relying on a gain.');
  if (layout === 'list') notes.unshift('Check the project start: undated lists can default to today.');
  if (meta.subDay?.durations || meta.subDay?.lags) notes.unshift('The source has sub-day durations or lags. This is a whole-day study, not a minute-level forecast.');
  if (base.rows.some(r => r.locked)) notes.push('Actuals, active work and level-of-effort activities are protected. Their links are not fully audited.');
  const mismatches = [], unchecked = [];
  let matched = 0;
  for (const r of base.rows) {
    const a = meta.asPlanned?.[r.id], x = meta.p6Dates?.[r.id];
    if (a && !a.row && !r.a.dur && r.id === 'START') continue;
    const s = a?.start || x?.ES?.slice(0,10);
    let f = a?.end || x?.EF?.slice(0,10);
    if (!a && r.a.dur && iso(f) && /T00:00(:00)?$/.test(x?.EF)) f = addDays(f,-1);
    if (!iso(s) || !iso(f)) { if (meta.asPlanned || meta.p6Dates) unchecked.push(r.id); continue; }
    if (s === r.start && f === r.end) matched++;
    else mismatches.push(`${r.id}: source ${s} to ${f}, CPM ${r.start} to ${r.end}`);
  }
  if (unchecked.length) notes.push(`${unchecked.length} activities have no comparable dates: ${unchecked.slice(0,12).join(', ')}.`);
  return { base, day0, meta, layout, kind, notes, matched, mismatches, unchecked };
}

function splitLane(src, project, byId, op) {
  need(src.layout === 'gantt' && op.ids?.length, 'Select activities from one Excel Gantt row.');
  const name = String(op.name || '').trim();
  need(name && name.length <= 80 && !project.resources.some(r => [r.name, r.id].some(v => v?.toLowerCase() === name.toLowerCase())), 'Use a unique resource name.');
  const lane = src.meta.asPlanned[op.ids[0]]?.vessel;
  const original = project.activities.filter(a => src.meta.asPlanned[a.id]?.vessel === lane);
  const chosen = new Set(op.ids);
  need(lane && chosen.size < original.length && op.ids.every(id => byId.has(id) && src.meta.asPlanned[id]?.vessel === lane), 'Leave at least one activity in the original row and select from that row only.');
  need(!src.mismatches.length && !src.unchecked.length, 'Reconcile the original bar dates before splitting a row.');
  const anchor = byId.get('START');
  need(anchor && original.every((a,i) => editable(a) && a.req[lane] === 1 && Object.keys(a.req).length === 1 && a.dur === src.base.index.get(a.id).a.dur && !a.asg?.length && a.preds.length === 1 && a.preds[0].type === 'FS' && a.preds[0].id === (original[i-1] || anchor).id && a.preds[0].lag === src.base.index.get(a.id).a.preds[0].lag), 'Split an unchanged row before editing its links or assignments.');
  let id = 'TEAM-' + (project.resources.length + 1);
  while (project.resources.some(r => r.id === id)) id += 'X';
  project.resources.push({ id, name, cap: 1, rate: 0 });
  const last = new Map();
  for (const a of original) {
    const moved = chosen.has(a.id), rid = moved ? id : lane;
    const prev = last.get(rid), source = src.meta.asPlanned;
    const lag = !prev ? source[a.id].offset : op.compact ? 0 : daysBetween(source[prev.id].end, source[a.id].start)-1;
    need(Number.isInteger(lag) && lag >= 0, 'Overlapping source dates: review the row before splitting.');
    a.preds = [{id:prev?.id || 'START', type:'FS',lag}];
    if (moved) { delete a.req[lane]; a.req[id] = 1; a.wbs = name; }
    last.set(rid,a);
  }
}

export function forecast(src, edits) {
  if (!edits.length) return src.base;
  const p = src.base.project;
  const project = { ...p, resources: p.resources.slice(), activities: p.activities.map(a => ({...a, preds:a.preds.slice(),req:{...a.req}})) };
  const byId = new Map(project.activities.map(a => [a.id,a]));
  for (const op of edits) {
    if (op.kind === 'split') { splitLane(src,project,byId,op); continue; }
    const a = byId.get(op.id);
    need(editable(a), 'Select an unstarted activity. Progress and actual dates are protected.');
    if (op.kind === 'duration') {
      need(a.dur > 0, 'A milestone has no working duration.');
      a.dur = whole(op.days,1,project.horizon-1);
    } else if (op.kind === 'link' || op.kind === 'unlink') {
      need(byId.has(op.from) && op.from !== op.id && ['FS','SS','FF','SF'].includes(op.type), 'Choose a valid predecessor and relationship.');
      const i = a.preds.findIndex(l => l.id === op.from && (l.type || 'FS') === op.type);
      if (op.kind === 'unlink') {
        need(i >= 0 && a.preds.length > 1, 'Keep at least one predecessor. Add a replacement before removing the last link.');
        a.preds.splice(i,1);
      } else {
        const lag = whole(op.lag,-project.horizon+1,project.horizon-1);
        need(lag >= 0 || byId.get(op.from).dur > 0, 'A release cannot precede the project origin.');
        const link = { ...a.preds[i], id:op.from, type:op.type, lag };
        if (i < 0) a.preds.push(link); else a.preds[i] = link;
      }
    } else if (op.kind === 'assign') {
      need(a.dur > 0 && project.resources.some(r => r.id === op.resource) && !a.req[op.resource], 'Choose an available resource not already assigned.');
      need(!op.replace || a.req[op.replace] > 0, 'The resource to replace is not assigned.');
      need(!a.asg?.length, 'This assignment carries cost or progress data. Use the resource editor to change it.');
      a.req[op.resource] = op.replace ? a.req[op.replace] : 1;
      if (op.replace) delete a.req[op.replace];
    } else throw new Error('Unknown change.');
  }
  return calculate(project, src.day0,src.base);
}

export function trialSeries(src, edits, edit, from, to, target) {
  need(['link','duration'].includes(edit.kind) && Number.isInteger(from) && Number.isInteger(to) && to >= from && to-from < 61 && (to-from+1)*src.base.rows.length <= 75000, 'Use a smaller range: up to 61 values or 75,000 activity checks.');
  need(!target || src.base.index.has(target),'Select a target activity.');
  return Array.from({length:to-from+1},(_,i) => {
    const value = i + from;
    try {
      const run = forecast(src,[...edits,{...edit, [edit.kind === 'link' ? 'lag' : 'days']:value}]);
      const r = run.index.get(target);
      return { value, finish:run.finish, delta:run.delta, target:r?.end || run.finish, shift:r?.delta ?? run.delta, blockers:run.blockers };
    } catch (e) { return {value,blockers:[e.message]}; }
  });
}

export function scenarioBytes(src,run) {
  need(!run.blockers.length && !src.mismatches.length, 'Resolve conflicts and source-date differences before saving a schedule.');
  const bytes = encodeSlvDocument(run.project).bytes;
  const reopened = decodeSlvDocument(bytes);
  need(reopened.meta.day0 === src.day0 && sameDates(run.project,run.res,engineApi.cpm(reopened.project)), 'The exported schedule did not reopen at the same dates.');
  return bytes;
}

export function describeEdit(e) {
  if (e.kind === 'duration') return `${e.id} · ${e.days} working days`;
  if (e.kind === 'split') return `${e.name} · ${e.ids.join(', ')} · ${e.compact ? 'close gaps' : 'preserve gaps'}`;
  if (e.kind === 'assign') return `${e.id} · ${e.replace ? e.replace + ' to ' : 'add '}${e.resource}`;
  return `${e.from} → ${e.id} · ${e.type} · ${e.kind === 'unlink' ? 'remove' : e.lag + ' workdays'}`;
}

export function reviewBook(src,cases,target) {
  const all = [{name:'Source CPM',run:src.base,edits:[]},...cases];
  const rows = [['Case','Finish','Change (days)','Moved','Conflicts','Watch ID','Watch finish','Days vs base','Changes']];
  const details = [['Case','ID','Activity','Baseline start','Baseline end','Start','Last day','Change (days)','Resources','Source row']];
  const checks = [['Source','Finding'],['Calendar','Whole days. Last occupied day; milestones use their event date.'],['Sheet',src.meta.sheetName || src.kind],...src.notes.map(n=>['Import',n]),...src.mismatches.map(n=>['Source difference',n])];
  for (const {name,run,edits} of all) {
    const watch = run.index.get(target);
    rows.push([name,run.finish,run.delta,run.changed,run.blockers.length,target,watch?.end,watch?.delta,edits.map(describeEdit).join('; ')]);
    for (const r of run.rows) {
      const b = src.base.index.get(r.id);
      details.push([name,r.id,r.a.name,b.start,b.end,r.start,r.end,r.delta,Object.keys(r.a.req || {}).join(', '),src.meta.asPlanned?.[r.id]?.row]);
    }
    for (const n of [...run.warnings,...run.blockers]) checks.push([name,n]);
  }
  return writeXlsx([{name:'Scenarios',rows},{name:'Activity dates',rows:details},{name:'Checks',rows:checks}]);
}
