// Submittal gate suite (T-57-06): scheme scores → disposition and deficiency list. Usage: npm run test:submittal
import * as E from '../src/engine/engine.js';
import { runHealth } from '../src/agent/dcma.js';
import { scoreSubmission, deficiencyCsv, deficiencyMd, deficiencyText, DEFAULT_GATES, submittalStore, submittalRecord, checkGates, SUBMITTAL_CAP, APPROVAL_ROLES, ROUTE_DECISIONS, defaultRoute, checkRoute, setRouteStep, routeStatus, registerRow, submittalCsv, filterSubmittals, submittalRecords } from '../src/analysis/reports/portfolio.js';
import { createStore } from '../src/projects/store.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const P = E.datasets.construction(), f0 = runHealth(P, E.solveCPM(P));
const pass = f0.map(f => ({ ...f, status: 'pass' }));
const set = (id, patch) => pass.map(f => (f.id === id ? { ...f, ...patch } : f));

console.log('dispositions');
ok(scoreSubmission(pass).disposition === 'Pass' && scoreSubmission(pass).deficiencies.length === 0, 'all checks pass → Pass, no deficiencies');
const ids = Array.from({ length: 14 }, (_, i) => 'A' + (i + 1));
const hs = scoreSubmission(set('dcma-negative-float', { status: 'fail', ids, metric: 14, threshold: 0 }).map(f => (f.id === 'dcma-fs-only' ? { ...f, status: 'warn' } : f)));
ok(hs.score >= DEFAULT_GATES.minScore && hs.disposition === 'Return' && /negative float/.test(hs.deciding), `hard-stop fail returns even at score ${hs.score} ≥ ${DEFAULT_GATES.minScore}`);
ok(scoreSubmission(pass.map(f => (/duration/.test(f.id) ? { ...f, status: 'fail' } : f))).disposition === 'Conditional', 'category minimum missed → Conditional');
ok(scoreSubmission(pass.map(f => (f.id.startsWith('dcma-') && !DEFAULT_GATES.hardStops.some(h => h.check === f.id) ? { ...f, status: 'fail' } : f))).disposition === 'Return', 'score under the minimum → Return');

console.log('deficiency list');
const d0 = hs.deficiencies[0];
ok(d0.hardStop && hs.deficiencies.slice(1).every(d => !d.hardStop), 'hard stop listed first');
ok(d0.threshold === 0 && d0.value === 14, 'line carries the threshold and the measured value');
ok(d0.ids.length === 10 && d0.more === 4, 'at most 10 example IDs, with the rest counted');
const csv = deficiencyCsv(hs, { name: 'X', rev: 'r1' }), md = deficiencyMd(hs, { name: 'X', rev: 'r1' });
ok(/Threshold,Measured/.test(csv) && /A1 A2 .* \+4/.test(csv), 'CSV has threshold, measured and IDs');
{ const tx = deficiencyText(hs, { name: 'X', rev: 'r1' }); ok(/^Deficiencies · X · r1/.test(tx) && tx.split('\n')[3].startsWith('[Hard stop]') && /IDs: A1 A2 .* \+4/.test(tx) && !/[|*]/.test(tx), 'plain-text copy: hard stop first, IDs, no Markdown marks (' + tx.length + ' characters)'); }
ok(/\*\*Hard stop\*\*/.test(md) && md.split('\n').filter(l => l.startsWith('| ')).length === hs.deficiencies.length + 1, 'Markdown table: one row per deficiency, hard stop tagged');

console.log('stored records');
{ const m = {}, st = submittalStore({ getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } });
  const rec = submittalRecord({ rev: 'Update 3', file: 'u3.xer', received: '01/10/2026 09:00', res: hs });
  ok(rec.id && rec.scheme === DEFAULT_GATES.name && rec.disposition === 'Return' && rec.res.deficiencies[0].hardStop && 'threshold' in rec.res.deficiencies[0], 'submittal record keeps file, scheme, score, disposition and the deficiency records');
  for (let i = 0; i < SUBMITTAL_CAP + 3; i++) st.add('p1', { ...rec, id: 'x' + i });
  ok(st.list('p1').length === SUBMITTAL_CAP && st.list('p1')[0].id === 'x' + (SUBMITTAL_CAP + 2) && st.list('p2').length === 0, `newest first, ${SUBMITTAL_CAP} kept per project, projects kept apart`);
  ok(st.gates('p1') === DEFAULT_GATES && /minimum score/.test(st.saveGates('p1', { ...DEFAULT_GATES, minScore: 140 }).error) && /unknown hard-stop/.test(checkGates({ ...DEFAULT_GATES, hardStops: [{ check: 'nope' }] })) && st.gates('p1') === DEFAULT_GATES, 'gate rule set: defaults until saved; invalid sets refused and not stored');
  const mine = { name: 'contract B', minScore: 80, hardStops: [{ check: 'dcma-leads', label: 'leads' }], categoryMin: { logic: 90 } };
  ok(st.saveGates('p1', mine).ok && st.gates('p1').minScore === 80 && scoreSubmission(pass, st.gates('p1')).disposition === 'Pass', 'a saved rule set reads back and scores');
  ok(submittalStore({ getItem: () => null, setItem: () => { throw new Error('quota'); } }).add('p', rec) === null, 'full storage → add reports null'); }


console.log('US-TS01 party, received by and approval route');
{
  const res = scoreSubmission(set('dcma-negative-float', { status: 'fail', ids: ['A1', 'A2'], metric: 2, threshold: 0 }));
  ok(APPROVAL_ROLES.join() === 'Submitter,Planner,Reviewer,Approver' && ROUTE_DECISIONS.join() === 'approved,returned,rejected', 'the role list is one constant: Submitter, Planner, Reviewer, Approver (owner decision pending)');
  const rec = submittalRecord({ rev: 'Update 4', file: 'u4.xer', received: '22/09/2024 14:10', res, party: ' Subcontractor B ', receivedBy: 'P. Nguyen' });
  ok(rec.party === 'Subcontractor B' && rec.receivedBy === 'P. Nguyen' && rec.route.length === 4 && rec.route.every((s, i) => s.role === APPROVAL_ROLES[i] && s.name === '' && s.decision === null && s.at === null), 'a record carries party, received by and an unstarted route over the default roles');
  const old = submittalRecord({ rev: 'U1', received: '', res }); delete old.party; delete old.receivedBy; delete old.route;
  ok(registerRow(old).party === '' && routeStatus(old.route).state === 'not started' && routeStatus(old.route).next === 'Submitter', 'a record saved before the route existed reads as blank party and an unstarted route');
  const r1 = setRouteStep(rec, 'Submitter', { name: 'A. Lee' });
  ok(!r1.error && r1.route[0].name === 'A. Lee' && r1.route[0].decision === null && rec.route[0].name === '', 'naming a step does not mutate the original');
  const r2 = setRouteStep(r1, 'Submitter', { decision: 'approved' }, '2024-09-22T14:10:00Z');
  ok(r2.route[0].decision === 'approved' && r2.route[0].at === '2024-09-22T14:10:00Z' && routeStatus(r2.route).state === 'in route' && routeStatus(r2.route).next === 'Planner', 'a decision stamps who and when; the next role is named');
  ok(/name who approved/.test(setRouteStep(rec, 'Planner', { decision: 'approved' }).error) && /unknown route role/.test(setRouteStep(rec, 'Boss', { name: 'x' }).error) && /decision must be/.test(setRouteStep(rec, 'Planner', { name: 'x', decision: 'maybe' }).error), 'a decision needs a name; an unknown role or decision is refused');
  let r3 = r2; for (const [role, name, decision, at] of [['Planner', 'P. Nguyen', 'approved', '2024-09-23T09:30:00Z'], ['Reviewer', 'M. Ortiz', 'approved', '2024-09-24T10:00:00Z'], ['Approver', 'S. Kim', 'approved', '2024-09-25T11:00:00Z']]) r3 = setRouteStep(setRouteStep(r3, role, { name }), role, { decision }, at);
  ok(routeStatus(r3.route).state === 'approved' && routeStatus(r3.route).by === 'S. Kim' && checkRoute(r3.route) === null, 'all four approve → approved, by the last approver');
  const back = setRouteStep(setRouteStep(r2, 'Planner', { name: 'P. Nguyen' }), 'Planner', { decision: 'returned' }, '2024-09-23T09:30:00Z');
  ok(routeStatus(back.route).state === 'returned' && routeStatus(back.route).by === 'P. Nguyen' && routeStatus(back.route).next === null, 'a return stops the route and names who returned it');
  ok(setRouteStep(back, 'Planner', { decision: null }).route[1].at === null && checkRoute([{ role: 'X', decision: 'approved', name: 'n' }]) && !checkRoute(defaultRoute(['A', 'B'])), 'clearing a decision clears its time; a decision without time is refused; the roles can be replaced');
  const rr = registerRow({ ...r2, res });
  ok(rr.submission === 'Update 4 · u4.xer' && rr.party === 'Subcontractor B' && rr.receivedBy === 'P. Nguyen' && rr.received === '22/09/2024 14:10' && rr.score === res.score && rr.failedGates === 1 && rr.disposition === res.disposition && /in route · next Planner/.test(rr.route), 'register row: submission, party, received, auto-score, failed gates, disposition, route');
  const csv = submittalCsv([r2, rec].map(x => ({ ...x, res })));
  ok(csv.split('\n')[0] === 'Submission,Party,Received by,Received,Score,Failed gates,Disposition,Deciding gate,Route' && /"Subcontractor B","P\. Nguyen"/.test(csv) && csv.split('\n').length === 3, 'register export has the party, received-by and route columns');
  ok(filterSubmittals([r2], 'subcontractor', 'all').length === 1 && filterSubmittals([r2], 'nguyen', 'all').length === 1 && filterSubmittals([r2], 'nobody', 'all').length === 0, 'the register search finds party and received-by');
  // store update in place, both backends
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const st = submittalStore(mem());
  st.add('p', rec); st.add('p', old);
  st.update('p', r2);
  ok(st.list('p').length === 2 && st.list('p').find(x => x.id === rec.id).route[0].decision === 'approved' && st.list('p')[0].id === old.id, 'localStorage register: update replaces the record in place (same id, same position)');
  const api = createStore({ E, storage: mem() });
  const pr = await api.createProject({ project: E.datasets.construction(), code: 'T', name: 'T', startDate: '2024-07-01', cutoff_date: '2024-07-01' });
  const sr = submittalRecords(api, pr.cutoffs[0].id);
  sr.add(rec); sr.add(old);
  ok(sr.add(r2).length === 2 && sr.list().find(x => x.id === rec.id).route[0].name === 'A. Lee' && sr.list().find(x => x.id === rec.id).route[0].decision === 'approved' && sr.list()[1].id === rec.id, 'Projects-store register: the same add call updates the record in place');
  const nv = await api.saveVersion(pr.cutoffs[0].id, { project: E.datasets.construction(), startDate: '2024-07-01' });
  ok(submittalRecords(api, nv.id).list().find(x => x.id === rec.id).party === 'Subcontractor B', 'party and route carry into the next version with the register');
}

console.log(fails ? `\n✗ ${fails} failed` : '\n✓ submittal suite passed');
process.exit(fails ? 1 : 0);
