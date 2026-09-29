// Progress rounds in the Projects store. Usage: node scripts/test-analysis-progress.mjs
import * as E from '../src/engine/engine.js';
import { assignLeads, leadOf, roundRecord, proposalRecord, LEAD_STATUS, openRound, listRounds, markSent, stageReturn, proposalsOf, rejectProposals, chase, chaseLog, overdue, acceptProposals } from '../src/analysis/reports/progressStore.js';
import { createStore } from '../src/projects/store.js';
import { returnTemplateCsv, proposalsFromCsv, applyProposals, pctOf, filterProposals, flagged, finishPreview, FLAG_VAR } from '../src/analysis/reports/portfolio.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = (f, re) => { try { f(); return false; } catch (e) { return re.test(e.message); } };
const rejects = async (f, re) => { try { await f(); return false; } catch (e) { return re.test(e.message); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const project = E.datasets.construction();

console.log('T-58-05 round, lead and proposal schema');
const wbsList = [...new Set(project.activities.map(a => a.wbs).filter(Boolean))];
const leads = assignLeads({ [wbsList[0]]: 'Civils', [wbsList[1]]: 'Civils', [wbsList[2]]: 'MEP' }, { dueDate: '2024-10-20' });
ok(leads.length === 2 && leads[0].wbs.length === 2 && leads.every(l => l.status === 'not-sent' && l.dueDate === '2024-10-20'), 'one lead per discipline, Not sent, WBS prefixes grouped');
const r = roundRecord({ dataDate: '2024-10-15', leads, at: '2026-09-29T10:00:00Z' });
ok(r.status === 'open' && r.acceptedCid === null && r.leads.length === 2 && r.leads[0].wbs !== leads[0].wbs, 'round record: open, own copy of leads');
const a = project.activities.find(x => x.wbs === wbsList[2]);
ok(leadOf(r, a).discipline === 'MEP' && leadOf(r, { wbs: 'ZZ' }) === null, 'activity maps to its discipline lead by WBS');
ok(throws(() => roundRecord({ dataDate: '15/10/2024', leads }), /yyyy-mm-dd/) && throws(() => roundRecord({ dataDate: '2024-10-15', leads: [] }), /lead/), 'bad date or no leads refused');
const pr = proposalRecord(1, 2, { id: a.id, name: a.name, now: 0, prop: 40, var: 40 }, 'mep.csv', 't');
ok(pr.state === 'staged' && pr.actId === a.id && pr.roundId === 1 && LEAD_STATUS.length === 4, 'proposal record staged with its round and lead');

console.log('T-58-06 progress store API');
const store = createStore({ E, storage: mem() });
const P = await store.createProject({ from_template: 'blank', project, name: 'Riv', code: 'RIV30', cutoff_date: '2024-10-08' });
const cid = P.cutoffs[0].id;
const rd = openRound(store, cid, { dataDate: '2024-10-15', leads, at: '2026-09-29T10:00:00Z' });
ok(listRounds(store, cid).length === 1 && rd.id === 1 && throws(() => openRound(store, cid, { dataDate: '2024-10-15', leads }), /already exists/), 'open a round; a second round on the same date refused');
markSent(store, cid, rd.id, 1, '2026-09-29T11:00:00Z');
ok(listRounds(store, cid)[0].leads[0].status === 'awaiting', 'send → Awaiting');
ok(overdue(listRounds(store, cid)[0], '2024-10-23').map(o => o.lead.discipline + o.days).join() === 'Civils3,MEP3' && overdue(listRounds(store, cid)[0], '2024-10-20').length === 0, 'overdue leads with days late after the due date');
chase(store, cid, rd.id, 1, { at: '2026-09-30T09:00:00Z', note: 'reminder copied' }); chase(store, cid, rd.id, 2, { at: '2026-09-30T08:00:00Z' });
ok(chaseLog(store, cid, rd.id).map(c => c.leadId).join() === '2,1', 'chase log per round, oldest first');
const work = project.activities.filter(a => a.status !== 'Complete' && a.dur > 0);
const tag = { projectCode: 'RIV30', round: '2024-10-15' };
const csv = returnTemplateCsv(project, tag).split('\n').map(l => (l.startsWith(work[0].id + ',') ? l.replace(/,,$/, ',50,Civils') : l.startsWith(work[1].id + ',') ? l.replace(/,,$/, ',100,Civils') : l)).join('\n');
const staged = stageReturn(store, cid, rd.id, 1, proposalsFromCsv(csv, project, tag), { file: 'civils.csv' });
ok(staged.length === 2 && proposalsOf(store, cid, rd.id, 'staged').length === 2 && listRounds(store, cid)[0].leads[0].status === 'returned', 'staged proposals saved, lead Returned');
stageReturn(store, cid, rd.id, 1, proposalsFromCsv(csv, project, tag), { file: 'civils-2.csv' });
ok(proposalsOf(store, cid, rd.id, 'staged').length === 2, 'a second return from the same lead replaces its staged rows');
const idA = proposalsOf(store, cid, rd.id, 'staged').find(p => p.actId === work[0].id).id, idB = proposalsOf(store, cid, rd.id, 'staged').find(p => p.actId === work[1].id).id;
ok(rejectProposals(store, cid, rd.id, [idB]).length === 1 && proposalsOf(store, cid, rd.id, 'rejected').length === 1, 'reject marks a staged row Rejected');

console.log('T-58-09 round trip, validation, stale block, accept');
{
  const s2 = createStore({ E, storage: mem() });
  const P2 = await s2.createProject({ from_template: 'blank', project, name: 'Riv', code: 'RIV30', cutoff_date: '2024-10-08' });
  const c2 = P2.cutoffs[0].id;
  const r2 = openRound(s2, c2, { dataDate: '2024-10-15', leads });
  ok(JSON.stringify(listRounds(s2, c2)[0]) === JSON.stringify(r2), 'round round-trips through the store unchanged');
  const code = (txt, o) => { try { proposalsFromCsv(txt, project, o); return 'staged'; } catch (e) { return e.code; } };
  const good = returnTemplateCsv(project, tag).replace(new RegExp('^(' + work[0].id + ',.*),,$', 'm'), '$1,40,Civils');
  ok(code(good, { ...tag, projectCode: 'OTHER' }) === 'project' && code(good, { ...tag, round: '2024-10-22' }) === 'round' && code('\u0000\u0001', tag) === 'unreadable' && code('Activity ID,Proposed %\nNOPE,5', tag) === 'no-known', 'import validation failures: other project, other round, unreadable, no known activity');
  ok(proposalsOf(s2, c2, r2.id).length === 0, 'a refused return stages nothing');
  stageReturn(s2, c2, r2.id, 1, proposalsFromCsv(good, project, tag));
  const before = JSON.stringify((await s2.loadVersion(c2)).project);
  const newer = await s2.saveVersion(c2, { cutoff_date: '2024-10-22' });
  ok(await rejects(() => acceptProposals(s2, c2, r2.id, proposalsOf(s2, c2, r2.id).map(p => p.id), applyProposals), /Stale version: Update 2/), 'stale-version block: a newer version refuses the accept');
  const s3 = createStore({ E, storage: mem() });
  const P3 = await s3.createProject({ from_template: 'blank', project, name: 'Riv', code: 'RIV30', cutoff_date: '2024-10-08' });
  const c3 = P3.cutoffs[0].id, r3 = openRound(s3, c3, { dataDate: '2024-10-15', leads });
  stageReturn(s3, c3, r3.id, 1, proposalsFromCsv(good, project, tag));
  const base3 = JSON.stringify((await s3.loadVersion(c3)).project), feed = [];
  const nv = await acceptProposals(s3, c3, r3.id, proposalsOf(s3, c3, r3.id).map(p => p.id), applyProposals, { feed: (...a) => feed.push(a) });
  const after = (await s3.loadVersion(nv.id)).project;
  ok(nv.label === 'Update 2' && nv.cutoff_date === '2024-10-15', 'accept → next version at the round data date');
  ok(pctOf(after.activities.find(a => a.id === work[0].id)) === 40 && after.activities.filter(a => pctOf(a) !== pctOf(project.activities.find(b => b.id === a.id))).length === 1, 'new version holds only the accepted row');
  ok(JSON.stringify((await s3.loadVersion(c3)).project) === base3 && before === JSON.stringify((await s2.loadVersion(c2)).project) && newer.label === 'Update 2', 'previous version unchanged');
  const rr = listRounds(s3, c3)[0];
  ok(rr.status === 'accepted' && rr.acceptedCid === nv.id && rr.leads[0].status === 'accepted' && proposalsOf(s3, c3, r3.id, 'accepted').length === 1, 'round closed, lead Accepted, proposal Accepted');
  ok(feed.length === 1 && /Update 2/.test(feed[0][2]), 'Updates feed entry names the new version');
  ok(await rejects(() => acceptProposals(s3, c3, r3.id, [1], applyProposals), /already accepted/), 'an accepted round cannot be accepted again');
}

console.log('T-58-03 variance review filters and finish preview');
{
  const rows = [{ id: 'A1', name: 'Roof', now: 70, prop: 100, var: 30, from: 'Envelope' }, { id: 'A2', name: 'Cladding', now: 40, prop: 60, var: 20, from: 'Envelope' }, { id: 'B1', name: 'MEP', now: 45, prop: 10, var: -35, from: 'MEP' }];
  ok(flagged(rows[0]) && !flagged(rows[1]) && flagged(rows[2]) && FLAG_VAR === 25, 'variance of 25 points or more (either way) is flagged');
  ok(filterProposals(rows, { from: 'Envelope' }).length === 2 && filterProposals(rows, { flag: true }).map(r => r.id).join() === 'A1,B1' && filterProposals(rows, { text: 'clad' }).map(r => r.id).join() === 'A2' && filterProposals(rows).length === 3, 'filter by lead, flagged only and text');
  const w = project.activities.filter(a => a.status !== 'Complete' && a.dur > 0);
  const before = JSON.stringify(project);
  const fp = finishPreview(E, project, [{ id: w[0].id, now: 0, prop: 100, var: 100 }], '2024-07-01');
  ok(fp && /^\d{4}-\d{2}-\d{2}$/.test(fp.now) && typeof fp.delta === 'number' && fp.delta <= 0, 'finish preview: finish now and with the chosen rows (progress never delays)');
  ok(finishPreview(E, project, [], '2024-07-01').delta === 0 && JSON.stringify(project) === before, 'no rows → no change; the project is untouched');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
