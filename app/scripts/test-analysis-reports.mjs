// Reports area: F46 plan limits in the projects store, F41 demo inputs, F34–F36 portfolio,
// F37 report pack, F38 narrative + trace. Usage: node scripts/test-analysis-reports.mjs
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.ts';
import { weekStart, nextReset, planStatus, fmtDmy } from '../src/analysis/reports/plan.ts';
import { generateDemoInputs, inputsFor, inputLabel, DEMO_TAG, SETUP_TAG } from '../src/analysis/reports/demoInputs.ts';
import { RIVERSIDE } from '../src/analysis/demo/riverside.ts';
import { portfolioRow, scoreSubmission, deficiencyCsv, proposalsFromCsv, applyProposals, returnTemplateCsv, pctOf, sortRows } from '../src/analysis/reports/portfolio.ts';
import { runHealth } from '../src/agent/dcma.js';
import { readFileSync } from 'node:fs';
import { VERSION, stamp, facts, traced, narrative, trace, execHtml, dcmaMd, workbook, simFacts, riskHtml, crashLeastCost } from '../src/analysis/reports/pack.ts';
import { unzipSync, strFromU8 } from 'fflate';
import { policyOf, setPolicy, expiresAt, isPast, retentionSummary, policyText, DEFAULT_YEARS } from '../src/analysis/retention.ts';
import { createAuditLog, WARN_BYTES } from '../src/projects/auditLog.ts';
import * as retention from '../src/analysis/retention.ts';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const throws = async (fn, re, m) => { try { await fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + ' → ' + e.message); } };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const T = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();

console.log('F46 week');
ok(weekStart(T(2024, 10, 15, 10, 20)) === T(2024, 10, 14), 'Tue 15/10/2024 → week of Mon 14/10 00:00');
ok(weekStart(T(2024, 10, 20, 23, 59)) === T(2024, 10, 14), 'Sun 20/10 23:59 still week of 14/10');
ok(weekStart(T(2024, 10, 21, 0, 0)) === T(2024, 10, 21), 'Mon 21/10 00:00 starts a new week');
ok(nextReset(T(2024, 10, 15, 10)) === T(2024, 10, 21), 'next reset Mon 21/10 00:00');
// the account time zone (Intl), UTC when unknown: Tue 15/10/2024 10:20 UTC
const U = Date.UTC(2024, 9, 15, 10, 20);
ok(weekStart(U, 'UTC') === Date.UTC(2024, 9, 14) && nextReset(U, 'UTC') === Date.UTC(2024, 9, 21), 'UTC: week of Mon 14/10 00:00, next reset Mon 21/10 00:00');
ok(weekStart(Date.UTC(2024, 9, 20, 17, 30), 'Asia/Jakarta') === Date.UTC(2024, 9, 20, 17) && weekStart(Date.UTC(2024, 9, 20, 16, 59), 'Asia/Jakarta') === Date.UTC(2024, 9, 13, 17), 'Asia/Jakarta (UTC+7): Monday 00:00 local is Sunday 17:00 UTC');
ok(weekStart(Date.UTC(2024, 10, 4, 5, 30), 'America/New_York') === Date.UTC(2024, 10, 4, 5), 'New York: the week of Mon 04/11 starts 05:00 UTC (EST, after the clocks went back)');
ok(nextReset(Date.UTC(2024, 9, 30, 12), 'America/New_York') === Date.UTC(2024, 10, 4, 5), 'New York: the reset after Tue 29/10 is Mon 04/11 00:00 EST, across the DST change');
ok(weekStart(U, 'Not/AZone') === Date.UTC(2024, 9, 14), 'an unknown zone falls back to UTC');

console.log('F46 store');
let clock = T(2024, 10, 14, 9, 0);
const testPlan = { tier: 'free', activeLimit: 2, archivesPerWeek: 2 }; // pinned to 2: tests full-plan limits (commit 477dd4cfdb set online free limit to 20)
const api = createStore({ E, storage: mem(), plan: testPlan, clock: () => clock, user: 'planner' });
const proj = () => E.datasets.construction();
const riv = await api.createProject({ project: proj(), code: 'RIV30', name: 'Riverside · 30', identity: { short: 'RIV30', db: 'demo-p6-db' } });
const hbw = await api.createProject({ project: proj(), code: 'HBW12', name: 'Harbour Works · 12', identity: { short: 'HBW12', db: 'demo-p6-db' } });
ok(api.planStatus().used === 2 && api.planStatus().free === 0, 'two active projects fill the free plan');
await throws(() => api.createProject({ project: proj(), code: 'QWL40', name: 'Quay Wall · 40', identity: { short: 'QWL40', db: 'demo-p6-db' } }),
  /Free plan: 2 active projects\. Archive one \(2 archives left this week\) or upgrade/, 'third import refused, message offers archive or upgrade');
ok((await api.projects()).length === 2, 'refused import stored nothing');
const rev = await api.createProject({ project: proj(), name: 'Riverside · 30', identity: { short: 'riv30', db: 'DEMO-P6-DB' }, cutoff_date: '2024-10-15' });
ok(rev.id === riv.id && rev.cutoffs.length === 2 && (await api.projects()).length === 2, 'new revision of an existing identity imports with two active projects, no slot used');
await throws(() => api.createProject({ from_template: 'blank' }), /Free plan/, 'a blank new project also needs a slot');

console.log('F46 archive limit');
await api.archiveProject(hbw.id);
ok(api.planStatus().free === 1 && api.planStatus().archivesLeft === 1, 'archive frees a slot · 1 archive left');
await throws(() => api.saveVersion(hbw.cutoffs[0].id, {}), /archived and read-only/, 'archived project is read-only');
await throws(() => api.createProject({ project: proj(), name: 'Harbour', identity: { short: 'HBW12', db: 'demo-p6-db' } }), /archived/, 'revision of an archived project is refused');
// two imports at the same moment with one free slot → exactly one new project
const race = await Promise.allSettled([
  api.createProject({ project: proj(), code: 'AAA', identity: { short: 'AAA', db: 'x' } }),
  api.createProject({ project: proj(), code: 'BBB', identity: { short: 'BBB', db: 'x' } }),
]);
ok(race.filter(r => r.status === 'fulfilled').length === 1 && (await api.projects()).filter(p => !p.archived_at).length === 2, 'two simultaneous imports, one slot → exactly one new project');
const won = (await api.projects()).find(p => p.code === 'AAA' || p.code === 'BBB');
await throws(() => api.unarchiveProject(hbw.id), /no free slot/, 'un-archive needs a free slot');
await api.archiveProject(won.id);
ok(api.planStatus().archivesLeft === 0, 'second archive this week uses the last one');
const third = await api.archiveProject(riv.id);
ok(third.archived_at, 'a third archive in one week is allowed (US-EN01)');
const held = api.planStatus();
ok(held.used === 0 && held.pending === 1 && held.pendingIds[0] === riv.id && held.free === 1 && held.archivesLeft === 0 && fmtDmy(held.pendingUntil) === '21/10/2024', 'but it frees no slot: 1 pending, 1 of 2 free, held until Mon 21/10/2024 00:00');
ok(api.audit().some(a => a.action === 'archive' && a.result === 'allow' && /held until Mon 21\/10\/2024 00:00/.test(a.message)), 'the decision says the slot is held until the reset');
clock = T(2024, 10, 21, 0, 0);
ok(api.planStatus().archivesLeft === 2 && api.planStatus().pending === 0 && api.planStatus().free === 2, 'Monday 00:00 resets the counter and releases the held slot');
await api.unarchiveProject(riv.id);
ok(api.planStatus().used === 1, 'un-archive works after the reset');

console.log('F46 audit + downgrade');
const aud = api.audit().filter(a => a.result);
ok(aud.some(a => a.action === 'import' && a.result === 'refuse' && a.user === 'planner' && a.at), 'refusals are audited with user and time');
ok(aud.some(a => a.action === 'archive' && a.result === 'allow') && aud.some(a => a.action === 'unarchive' && a.result === 'refuse'), 'archive allow and un-archive refuse audited');
const st = planStatus([{ id: 1, kind: 'my' }, { id: 2, kind: 'my' }, { id: 3, kind: 'my' }], [], clock, testPlan);
ok(st.readOnlyIds.length === 1 && st.readOnlyIds[0] === 3, 'after a downgrade the project beyond the limit is read-only, not deleted');
const local = createStore({ E, storage: mem() });
for (let i = 0; i < 3; i++) await local.createProject({ from_template: 'blank' });
ok((await local.projects()).length === 3 && local.planStatus().enforced === false, 'local / offline store has no limits');

console.log('F41 demo inputs');
const g1 = generateDemoInputs(), g2 = generateDemoInputs();
ok(JSON.stringify(g1) === JSON.stringify(g2), 'seeded: two runs give identical inputs');
ok(g1.revisions.length === 7 && g1.revisions[6].rev === RIVERSIDE.rev && g1.revisions[6].dataDate === RIVERSIDE.dataDate && g1.revisions[6].parity.state === 'passed', 'rev 01..07, current rev 07 at the demo data date, parity passed');
ok(new Set(g1.revisions.slice(0, 6).map(r => r.parity.failed)).size === 6, 'each earlier revision fails a different parity precondition');
const vals = [g1.money.ldRatePerWd, g1.money.vesselDayRate, g1.money.indirectWeekly, g1.contract.ldFrom, ...g1.crash.map(c => c.slope), ...g1.riskRegister.map(r => r.cost)];
ok(vals.every(v => v && v.demo && inputLabel(v) === DEMO_TAG), 'every generated money input carries the demo value tag (' + vals.length + ')');
ok(g1.money.direct.value + g1.money.indirect.value === g1.money.normal.value, 'normal = direct + indirect');
const realIn = inputsFor({ isDemo: false });
ok(inputLabel(realIn.money.ldRatePerWd) === SETUP_TAG && realIn.riskRegister.length === 0, 'real project gets "set in project setup", never a demo value');

console.log('F34 portfolio');
const store2 = createStore({ E, storage: mem() });
const pr = await store2.createProject({ project: E.datasets.construction(), name: 'Riv', startDate: '2024-07-01' });
const p2 = E.datasets.construction(); p2.activities = p2.activities.map(a => (a.dur > 3 ? { ...a, dur: a.dur + 2 } : a));
const c2 = await store2.saveVersion(pr.cutoffs[0].id, { project: p2, startDate: '2024-07-01' });
const vers = await Promise.all([pr.cutoffs[0], c2].map(async c => ({ cutoff: c, ...(await store2.loadVersion(c.id)) })));
const row = portfolioRow(E, pr, vers, null);
ok(row.score >= 0 && row.trend.length === 2 && row.slipWd > 0, 'row: score, trend over versions, slip ' + row.slipWd + ' wd');
ok(row.p80 === null && row.from.rev === 'Update 2' && row.from.at === c2.cutoff_date, 'no simulation → P80 null (shown "not run"); numbers from the latest revision');
ok(row.next && row.next.date && /^\d{4}-/.test(row.next.date), 'next milestone with a date: ' + (row.next && row.next.id));
ok(sortRows([{ rag: 'green', slipWd: 0 }, { rag: 'red', slipWd: 1 }, { rag: 'amber', slipWd: 9 }, { rag: 'amber', slipWd: 11 }]).map(r => r.slipWd).join() === '1,11,9,0', 'sorted by RAG, then slip');

console.log('F35 submittal gate');
const cp = E.datasets.construction(); const cc = E.solveCPM(cp);
const f0 = runHealth(cp, cc);
const neg = f0.map(f => (f.id === 'dcma-negative-float' ? { ...f, status: 'fail', ids: ['A1', 'A2'] } : { ...f, status: 'pass' }));
const s1 = scoreSubmission(neg);
ok(s1.score >= 70 && s1.disposition === 'Return' && /negative float/.test(s1.deciding), 'hard-stop fail returns whatever the score (' + s1.score + '), metric named');
ok(scoreSubmission(f0.map(f => ({ ...f, status: 'pass' }))).disposition === 'Pass', 'all pass → Pass');
const lowDur = f0.map(f => (/duration/.test(f.id) ? { ...f, status: 'fail' } : { ...f, status: 'pass' }));
ok(scoreSubmission(lowDur).disposition === 'Conditional', 'category minimum missed → Conditional');
ok(/A1 A2/.test(deficiencyCsv(s1, { name: 'X', rev: 'r1' })), 'deficiency list carries activity IDs');

console.log('F36 progress');
const tpl = returnTemplateCsv(cp);
ok(/^Activity ID,Activity,WBS,Current %,Proposed %,Lead/.test(tpl), 'return template header');
const work = cp.activities.filter(a => a.dur > 0);
const csv = 'Activity ID,Proposed %,Lead\n' + work[0].id + ',100,civils\n' + work[1].id + ',40,civils\nNOPE,50,x\n' + work[2].id + ',0,x';
const props = proposalsFromCsv(csv, cp);
ok(props.length === 2 && props[0].prop === 100 && props[1].var === 40, 'CSV return → 2 proposals (unknown IDs and unchanged values skipped)');
ok(cp.activities.every(a => pctOf(a) === 0), 'before acceptance the project is unchanged');
const acc = applyProposals(cp, [props[0]], 10);
ok(acc.activities.find(a => a.id === work[0].id).status === 'Complete' && pctOf(acc.activities.find(a => a.id === work[1].id)) === 0, 'accept writes only the selected proposal');
ok(E.solveCPM(acc).ok, 'accepted revision solves');
{
  const tag = { projectCode: 'RIV30', round: '2024-10-15' };
  const t2 = returnTemplateCsv(cp, tag), filled = t2.replace(new RegExp('^(' + work[0].id + ',.*),,$', 'm'), '$1,60,civils');
  ok(/^# project: RIV30\n# round: 2024-10-15\nActivity ID/.test(t2), 'T-58-07 template names the project and round');
  ok(proposalsFromCsv(filled, cp, tag).map(p => p.id + p.prop).join() === work[0].id + '60', 'T-58-07 matching return → proposals');
  const code = (txt, o = tag) => { try { proposalsFromCsv(txt, cp, o); return 'staged'; } catch (e) { return e.code; } };
  ok(code(filled, { ...tag, projectCode: 'OTHER' }) === 'project' && code(filled, { ...tag, round: '2024-11-15' }) === 'round', 'T-58-07 another project or another round → refused');
  ok(code('PK\u0003\u0004') === 'unreadable' && code('') === 'unreadable' && code('a;b\n1;2') === 'columns' && code('Activity ID,Proposed %\nNOPE,50') === 'no-known', 'T-58-07 unreadable, wrong columns, no known activity → refused');
  const rs = proposalsFromCsv('Activity ID,Proposed %\n' + work[0].id + ',150\n' + work[1].id + ',abc\n' + work[2].id + ',30\nNOPE,5', cp, tag);
  ok(rs.length === 1 && rs.skipped.map(s => s.reason).join() === 'percent,percent,unknown', 'T-58-07 bad rows skipped with a reason, good rows kept');
}

console.log('F37 report pack');
ok(VERSION === 'Solvarium ' + JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version, 'footer version matches package.json');
const meta = { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024 08:00', startDate: '2024-07-01' };
const stm = stamp(meta, { state: 'passed', mismatches: 0 }, T(2026, 9, 29, 10, 12));
ok(stm.parity === 'passed · 0 mismatches' && stm.generated === '29/09/2026 10:12' && stamp(meta, { state: 'failed' }).parityOk === false, 'footer stamp: revision, data date, parity, version, generated');
const Fp = facts(E, p2, '2024-07-01', { project: E.datasets.construction(), label: 'Update 1' });
ok(Fp.ok && Fp.slipWd > 0 && Fp.score >= 0, 'facts: score ' + Fp.score + ' and slip ' + Fp.slipWd + ' wd since previous revision');
const nar = narrative(p2, meta, Fp, null);
ok(nar.sections.map(s => s.label).join() === 'Quality,Progress and slip,Risk,Benchmark' && nar.sections.every(s => s.lines.every(l => l.text && l.cite)), 'narrative: 4 sections, every sentence cited');
ok(/not run/.test(nar.sections[2].lines[0].cite), 'no simulation: risk cited as not run, no P-dates');
const html = execHtml(nar, traced(p2, Fp, null), stm, 'Client PM');
ok(/Update 2/.test(html) && /Solvarium 1/.test(html) && /parity passed/.test(html) && /For: Client PM/.test(html), 'executive summary HTML carries the footer stamp and recipient');
ok(/Update 2 · DD 15\/10\/2024/.test(dcmaMd(p2, Fp, stm)), 'DCMA markdown ends with the stamp');
const stD = stamp(meta, { state: 'passed' }, T(2026, 9, 29, 10, 12), true);
ok(!/demo value/.test(dcmaMd(p2, Fp, stm)) && /demo value/.test(dcmaMd(p2, Fp, stD)) && /demo value<\/footer>/.test(execHtml(nar, traced(p2, Fp, null), stD)), 'demo stamp (T-22-11): report footers carry the demo value tag only on the demo');
const wb = unzipSync(workbook(p2, Fp, stm));
ok(Object.keys(wb).filter(k => /worksheets\/sheet/.test(k)).length === 12 && /Update 2/.test(strFromU8(wb['xl/worksheets/sheet1.xml'])) && /Summary pivot/.test(strFromU8(wb['xl/worksheets/sheet1.xml'])), 'workbook: summary pivot + nine metric category sheets + validation checks + activities');
ok(riskHtml(p2, meta, null, stm) === null, 'risk package refused without a simulation');

console.log('F38 trace');
const fakeSim = simFacts({ ok: true, finish: [[100, 110, 120, 130, 140]], crit: { A25: 0.8, A29: 0.4 }, iterations: 5, seed: 42 }, '2024-07-01');
ok(fakeSim.p80 === '07/11/2024' && fakeSim.crit[0][0] === 'A25', 'P80 from the simulation finish distribution: ' + fakeSim.p80);
const tr = trace(p2, meta, Fp, fakeSim, 'A25');
ok(tr && tr.lines.length === 3 && tr.slipWd != null && Math.abs(tr.share - 0.8 / 1.2) < 1e-9 && /rank 1 of 2/.test(tr.lines[2].text), 'trace: checks, slip, criticality share and rank');
const top = traced(p2, Fp, fakeSim);
ok(top.length === 3 && top.every(r => 'checks' in r && 'share' in r), 'top traced activities');

console.log('F39 crash');
const cp0 = E.datasets.construction(); const b0 = E.solveCPM(cp0);
const slopes = cp0.activities.filter(a => a.dur > 2).map((a, i) => ({ id: a.id, maxCutWd: 2, slope: 1 + (i % 5) }));
const cr = crashLeastCost(E, cp0, slopes, 4);
ok(cr.ok && cr.after < cr.before && cr.steps.length <= 4 && cr.cuts.reduce((s, c) => s + c.wd, 0) === cr.steps.length, 'crash shortens the finish in least-cost steps (' + cr.before + ' to ' + cr.after + ', cost ' + cr.cost + ')');
ok(E.solveCPM(cp0).makespan === b0.makespan, 'crash proposal leaves the project unchanged');
console.log('F46 audit retention');
{
  const st = mem(), log = createAuditLog({ storage: st, clock: () => T(2026, 9, 30) });
  const old = log.append({ user: 'a', project: 'P1', text: 'old proposal', at: T(2017, 1, 10) }), young = log.append({ user: 'a', project: 'P2', text: 'new proposal' });
  ok(DEFAULT_YEARS === 7 && policyOf(null, st).years === 7 && policyOf(null, st).forever === false && policyOf(null, st).scope === 'default', 'default retention is 7 years');
  const r = setPolicy({ years: 10, forever: false }, { st, log, role: 'owner', user: 'admin' });
  ok(r.ok && policyOf('P1', st).years === 10 && policyOf('P1', st).scope === 'workspace', 'workspace period saved');
  const rows = log.list();
  ok(rows.length === 3 && rows[2].action === 'retention' && rows[2].text === 'retention set to 10 years' && rows[2].before === '7 years' && rows[2].after === '10 years' && rows[2].user === 'admin', 'change audited with old and new period');
  ok(setPolicy({ years: 3, forever: false }, { st, log, role: 'viewer' }).code === 'role' && setPolicy({ years: 3, forever: false }, { st, log, role: 'editor' }).code === 'role' && policyOf('P1', st).years === 10 && log.list().length === 3, 'only an owner changes it; nothing saved or logged otherwise');
  ok(['0', '100', 'x'].every(y => setPolicy({ years: y, forever: false }, { st, log }).code === 'years') && policyOf(null, st).years === 10, 'years outside 1-99 refused');
  setPolicy({ years: 5, forever: false }, { st, log, scope: 'P1' });
  ok(policyOf('P1', st).years === 5 && policyOf('P1', st).scope === 'project' && policyOf('P2', st).years === 10, 'project override applies to its project only');
  const p7 = { years: 7, forever: false }, now = T(2026, 9, 30);
  ok(isPast(T(2019, 9, 29), p7, now) && !isPast(T(2019, 10, 1), p7, now) && expiresAt(T(2019, 10, 1), p7) === T(2026, 10, 1), 'entry is past retention 7 years after its own date');
  ok(expiresAt(T(2001, 1, 1), { years: 7, forever: true }) === null && !isPast(T(2001, 1, 1), { years: 7, forever: true }, now), 'keep forever: never flagged');
  const S = retentionSummary([{ at: T(2017, 1, 10) }, { at: T(2024, 7, 15) }, { at: new Date(T(2025, 1, 1)).toISOString() }], () => p7, now);
  ok(S.entries === 3 && S.past === 1 && S.oldest === T(2017, 1, 10) && S.firstFlag === expiresAt(T(2017, 1, 10), p7), 'summary: entries, oldest, past retention, first flag date');
  ok(retentionSummary([], () => p7).oldest === null && retentionSummary([{ at: T(2001, 1, 1) }], () => ({ years: 7, forever: true })).firstFlag === null, 'empty and forever summaries');
  ok(log.list().length === 4 && log.list('P1')[0].seq === old.seq && !Object.keys(retention).some(k => /purge|delete|remove|prune/i.test(k)), 'nothing is purged: flagged rows stay in the log and the module has no delete');
  ok(policyText({ years: 1, forever: false }) === '1 year' && policyText({ years: 7, forever: true }) === 'kept forever' && young.seq === 2, 'policy text');
}

console.log('F46 retention: nothing dropped, keyed by code, synced to the organisation');
{
  const st = mem(), log = createAuditLog({ storage: st, clock: () => T(2026, 9, 30) });
  for (let i = 0; i < 5200; i++) log.append({ user: 'a', project: 'P-100', text: 'p' + i });
  ok(log.list().length === 5200 && log.list()[0].text === 'p0' && log.list().at(-1).seq === 5200, 'no row cap: 5,200 rows all kept, oldest first still there');
  ok(!log.status().near && !log.status().failed && log.status().rows === 5200 && log.status().bytes > 0, 'status: rows and bytes, no warning below the threshold');
  const big = mem(); big.setItem('airl.audit.v1', JSON.stringify([{ seq: 1, at: 1, pad: 'x'.repeat(WARN_BYTES) }]));
  ok(createAuditLog({ storage: big }).status().near && createAuditLog({ storage: big }).list().length === 1, 'status warns at the size threshold and deletes nothing');
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } }, fl = createAuditLog({ storage: full });
  fl.append({ user: 'a', project: 'P-100', text: 'x' });
  ok(fl.status().failed, 'a write the browser refuses is reported, not swallowed');
  const s2 = mem(); setPolicy({ years: 3, forever: false }, { st: s2, scope: 'P-100', now: 111 });
  ok(policyOf('P-100', s2).years === 3 && policyOf('Riverside', s2).scope === 'default' && policyOf('P-100', s2).scope === 'project', 'the override is keyed by the project code; a display name does not match it');

  const { syncRetention, FORMAT } = await import('../src/analysis/retentionSync.ts');
  const calls = [], org = { data: null };
  const jr = (status, body) => ({ ok: status < 400, status, json: async () => body });
  const fake = (signedIn) => async (u, init = {}) => {
    calls.push((init.method || 'GET') + ' ' + u);
    if (u === '/api/auth/me') return signedIn ? jr(200, { user: { id: 'u1' }, orgs: [{ id: 7, name: 'A' }, { id: 8, name: 'B' }] }) : jr(401, { error: 'no' });
    if (init.method === 'PUT') { org.data = JSON.parse(init.body).data; return jr(200, {}); }
    return org.data ? jr(200, { data: org.data }) : jr(404, {});
  };
  const withOrg = (m) => { m.setItem('airl.org.v1', '8'); return m; };
  const a = withOrg(mem());
  ok(await syncRetention(a, { fetchImpl: fake(false) }) === 'none' && await syncRetention(a, { embed: true, fetchImpl: fake(true) }) === 'none', 'sync: signed out or single-file build stays in the browser');
  ok(await syncRetention(a, { fetchImpl: fake(true) }) === 'same' && !calls.some(c => c.startsWith('PUT')), 'sync: nothing set on either side changes nothing');
  setPolicy({ years: 10, forever: false }, { st: a, now: 200 }); setPolicy({ years: 4, forever: false }, { st: a, scope: 'P-100', now: 300 });
  ok(await syncRetention(a, { fetchImpl: fake(true) }) === 'pushed' && org.data.format === FORMAT && org.data.policy.workspace.years === 10 && org.data.policy.projects['P-100'].years === 4 && calls.includes('PUT /api/orgs/8/records/setting/retention'), 'sync: a newer local setting is written to the organisation (kind setting)');
  const b = withOrg(mem());
  ok(await syncRetention(b, { fetchImpl: fake(true) }) === 'pulled' && policyOf(null, b).years === 10 && policyOf('P-100', b).years === 4, 'sync: another browser of the same organisation takes the organisation copy');
  setPolicy({ years: 12, forever: false }, { st: b, now: 400 });
  ok(await syncRetention(b, { fetchImpl: fake(true) }) === 'pushed' && await syncRetention(a, { fetchImpl: fake(true) }) === 'pulled' && policyOf(null, a).years === 12, 'sync: the newer stamp wins in either direction');
  ok(await syncRetention(a, { fetchImpl: fake(true) }) === 'same', 'sync: equal stamps change nothing');
  ok(await syncRetention(a, { fetchImpl: async u => { if (u === '/api/auth/me') return jr(200, { user: {}, orgs: [{ id: 8 }] }); throw new Error('offline'); } }) === 'none'
    && await syncRetention(withOrg(Object.assign(mem(), {})), { fetchImpl: async (u, i = {}) => (u === '/api/auth/me' ? jr(200, { user: {}, orgs: [{ id: 8 }] }) : jr(500, {})) }) === 'none', 'sync: an API failure keeps the browser copy');
}

console.log('screens render (real project)');
{
  const { build } = await import('esbuild');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const { makeAnalysisContext } = await import('../src/analysis/context.ts');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.an-reports-'));
  const src = (f) => JSON.stringify(join(here, '../src/views/analysis/', f).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Reports } from ${src('reports/Reports.jsx')};\nexport { default as Trace } from ${src('reports/Trace.jsx')};\nexport { default as Agent } from ${src('reports/Agent.jsx')};\nexport { default as Portfolio } from ${src('projects/Portfolio.tsx')};\nexport { default as Limits } from ${src('projects/Limits.tsx')};\nexport { default as AuditLogView } from ${JSON.stringify(join(here, '../src/views/AuditLogView.tsx').split(String.fromCharCode(92)).join('/'))};\nexport { renderToString } from 'react-dom/server';\nexport { createElement } from 'react';`);
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: join(tmp, 'b.mjs'), jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*', 'fflate'], logLevel: 'error' });
  const M = await import(pathToFileURL(join(tmp, 'b.mjs')).href);
  rmSync(tmp, { recursive: true, force: true });
  {
    const alog = createAuditLog({ storage: mem(), clock: () => T(2017, 1, 10) });
    alog.append({ user: 'a', project: 'P1', text: 'ancient', before: '1', after: '2' });
    alog.append({ user: 'a', project: 'P1', text: 'recent', before: '1', after: '2', at: Date.now() });
    const av = M.renderToString(M.createElement(M.AuditLogView, { project: 'P1', onClose: () => {}, log: alog }));
    ok(/data-testid="audit-retention"/.test(av) && /Retention: 7 years/.test(av) && /past retention/.test(av) && /kept</.test(av), 'audit log view states the retention period and flags rows past it');
  }
  const rows = await store2.projects();
  for (const demo of [true, false]) {
    const ctx = makeAnalysisContext({ tab: 'reports', subState: {}, go: () => {}, v: {}, E, project: demo ? null : p2, cpm: null, startDate: '2024-07-01', datasetKey: demo ? 'construction' : 'mine', realMeta: { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024', source: 'test' }, an: {}, setAn: () => {}, toast: () => {}, store: { api: store2, rows, open: () => {}, reload: () => {}, openId: pr.id } });
    for (const k of ['Reports', 'Trace', 'Agent', 'Portfolio', 'Limits']) {
      let html = '';
      try { html = M.renderToString(M.createElement(M[k], { ctx })); } catch (e) { html = 'THROW ' + e.message; }
      ok(!html.startsWith('THROW') && html.length > 200, `${demo ? 'demo' : 'real'} ${k} renders${html.startsWith('THROW') ? ': ' + html : ''}`);
      if (k === 'Reports') {
        const pv = M.renderToString(M.createElement(M.Reports, { ctx: { ...ctx, an: { reports: { preview: { key: 'dcma', html: '<p>x</p>' } } } } }));
        ok(/data-testid="report-preview"/.test(pv) && /srcDoc|srcdoc/i.test(pv), `${demo ? 'demo' : 'real'} Reports shows the print preview dialog`);
        // the composer reads its chosen report from the per-project members slot (UX-019), never a flat bag key
        const pkOf = (await import(new URL('../src/analysis/forensics/stores.ts', import.meta.url).href)).projectKey;
        const lbCtx = { ...ctx, an: { reports: { members: { [pkOf(ctx)]: { sel: [], pick: 'schedule' } }, pack: 'variance', packSel: ['dcma'] } } };
        const lb = M.renderToString(M.createElement(M.Reports, { ctx: lbCtx }));
        ok(/data-testid="layout-box"/.test(lb) && /data-testid="layout-col-tf"/.test(lb) && /data-testid="pack-tick-dcma"/.test(lb) && !/data-testid="layout-box"/.test(html), `${demo ? 'demo' : 'real'} Reports shows the layout box for the chosen report only, ignoring legacy flat keys`);
      }
      if (k === 'Reports') {
        ok(/data-testid="pack-pdf"/.test(html) && /data-testid="template-box"/.test(html) && /data-testid="template-save"/.test(html) && /data-testid="template-source"/.test(html) && /data-testid="stamp-author"/.test(html) && /Quality &amp; Risk report/.test(html), `${demo ? 'demo' : 'real'} Reports: PDF button, cover template box, author in the footer stamp, the Quality & Risk report in the pack`);
        ok(/data-testid="trace-ld"/.test(html) && /LD share/.test(html) && /Exposure share/.test(html), `${demo ? 'demo' : 'real'} Reports: the trace has the LD share tile and keeps the exposure share`);
      }
      if (k === 'Trace') ok(/LD share/.test(html) && /Exposure share/.test(html) && /data-testid="trace-row-ld"/.test(html), `${demo ? 'demo' : 'real'} Trace table: LD share column beside the exposure share`);
      if (k === 'Limits') ok(/data-testid="retention"/.test(html) && /data-testid="retention-never-purge"[^>]*disabled/.test(html) && /Never purge automatically/.test(html) && /Save retention/.test(html) && /First flag date/.test(html), `${demo ? 'demo' : 'real'} Limits shows the retention panel with purge locked off`);
      if (!demo && k === 'Reports') ok(/Update 2/.test(html) && /cite/.test(html) && !/Riverside · 30/.test(html), 'real Reports shows the open revision, cited, no demo text');
    }
  }
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
