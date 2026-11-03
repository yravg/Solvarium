// Wave 4 gap audit, first half (parity/w4-audit1): the three things the audit found missing and implemented, plus evidence asserts for the rows
// whose gap text was stale. Node only. Usage: node scripts/test-audit1-gaps.mjs
//   EVA-002  actualCostSeries (ACWP over time from the F34 archive) and the wired ACWP legend entry
//   RCS-011  spiderOptimize shouldStop (a caller budget; the kernel itself reads no clock, NFR-004) keeps the best schedule so far
//   NFR-014  licenceKey.js: offline Ed25519 licence tokens (no server, no hardware dongle)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as SP from '../src/io/spider.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { spiderOptimize } from '../src/analysis/parity/spiderOptimize.js';
import { actualCostSeries, acwpPanel } from '../src/workspace/logic/ganttPanes.js';
import { EVA_LEGEND } from '../src/workspace/logic/wsSettings.js';
import { generateLicenceKeys, signLicence, verifyLicence } from '../src/workspace/logic/licenceKey.js';
import * as RS from '../src/workspace/logic/reportStats.js';
import { TYPES as FIELD_TYPES } from '../src/workspace/logic/userFields.js';
import { ABORT_RULES, WARNING_RULES } from '../src/workspace/logic/calcReport.js';
import { spiderFixture } from './test-determinism-x.mjs';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const here = dirname(fileURLToPath(import.meta.url)), read = (f) => readFileSync(join(here, '../src', f), 'utf8');

// ---------------------------------------------------------------- EVA-002: ACWP series
console.log('EVA-002 actualCostSeries');
{
  const mk = (archive) => ({ dataDate: 10, activities: [], ext: { F34: { archive } } });
  const per = (id, finish, costs) => ({ id, start: '2024-07-15', finish, rows: costs.map((c, k) => ({ id: 'A' + k, actualCost: c })) });
  eq(actualCostSeries(mk([]), '2024-07-15'), null, 'no archive: no series');
  eq(actualCostSeries(mk([per(1, '2024-07-19', [0, 0])]), '2024-07-15'), null, 'archive without cost: no series');
  // day 0 = 2024-07-15: period 1 closes on day 4 (100 + 50), period 2 on day 11 (+ 25.5)
  const s = actualCostSeries(mk([per(1, '2024-07-19', [100, 50]), per(2, '2024-07-26', [25.5])]), '2024-07-15');
  eq(s, [{ t: 0, v: 0 }, { t: 4, v: 150 }, { t: 11, v: 175.5 }], 'cumulative actual cost at every period finish, from 0 at day 0');
  eq(actualCostSeries(mk([per(2, '2024-07-26', [25.5]), per(1, '2024-07-19', [100])]), '2024-07-15').map(p => p.v), [0, 100, 125.5], 'periods out of order are sorted by finish');
  eq(actualCostSeries(mk([{ id: 1, finish: 'bad', rows: [{ id: 'A', actualCost: 5 }] }]), '2024-07-15'), null, 'a period with an unreadable finish is skipped');
  // trust boundary: ext comes from an imported file, a malformed archive must not throw out of the Gantt render
  for (const bad of [{}, 'x', 5, [null], [{ finish: '2024-07-19', rows: 'x' }], [{ finish: '2024-07-19', rows: [null, { actualCost: 'a' }] }]]) eq(actualCostSeries(mk(bad), '2024-07-15'), null, 'malformed archive: no series, no throw: ' + JSON.stringify(bad));
  eq(actualCostSeries(mk([null, per(1, '2024-07-19', [100])]), '2024-07-15').map(p => p.v), [0, 100], 'a null period is skipped, the rest is kept');
  const acwp = EVA_LEGEND.find(e => e.key === 'acwp');
  ok(acwp && acwp.wired === true, 'the ACWP legend entry is drawn by the Gantt');
  ok(/evaPane\(/.test(read('state/ganttView.js')) && /export function evaPane[\s\S]*?actualCostSeries\(project, startIso\)/.test(read('workspace/logic/ganttPanes.js')), 'the Gantt EVA pane draws the ACWP series (the shared evaPane composition)');
}

// ---------------------------------------------------------------- G-04: ACWP pane readout, budget, rows read, unreadable archive
console.log('G-04 acwpPanel');
{
  const per = (id, finish, costs) => ({ id, start: '2024-07-15', finish, rows: costs.map((c, k) => ({ id: 'A' + k, actualCost: c })) });
  const eva = { series: [{ name: 'PV', pts: [{ t: 0, v: 0 }, { t: 10, v: 1000 }] }, { name: 'EV', pts: [{ t: 0, v: 0 }, { t: 4, v: 100 }, { t: 11, v: 120 }] }] };
  const mk = (archive, extra) => ({ dataDate: 11, activities: [], ext: { F34: { archive } }, ...extra });
  const r = acwpPanel(mk([per(1, '2024-07-19', [100, 50]), per(2, '2024-07-26', [25.5, 0])]), '2024-07-15', eva);
  eq([r.read.ac, r.read.ev, r.read.pv, r.read.cv, r.read.cpi, r.read.over], [175.5, 120, 1000, -55.5, 0.68, true], 'readout at the data date');
  eq([r.read.rows, r.read.bad, r.budget], [3, 0, 1000], 'rows read (cost > 0), no unreadable period, budget = the plan total (last BCWS value)');
  const e = acwpPanel(mk([per(1, '2024-07-19', [100]), null, { finish: 'bad', rows: [] }, { finish: '2024-07-26', rows: 'x' }]), '2024-07-15', eva);
  eq([e.read.rows, e.read.bad], [1, 3], 'unreadable periods are counted, the readable ones still draw');
  eq(e.read.good, 1, 'readable period count');
  const allBad = acwpPanel(mk([null, { finish: 'bad', rows: [] }]), '2024-07-15', eva);
  eq([allBad.note, allBad.bad], ['no actual cost', 2], 'nothing readable: the empty state, and the count of what could not be read');
  const p6 = acwpPanel(mk([], { activities: [{ actCost: 40 }, { actCost: 0 }, { actCost: 60 }] }), '2024-07-15', eva);
  eq([p6.read.ac, p6.read.rows], [100, 2], 'no archive: the P6 actual cost of the activities, rows = activities with cost');
  // round 2: on a Spider project the three lines are the Spider EVA ones (same BCWP / BCWS as the EVA pane above), ACWP = the file's CostFact
  const sp = { series: [{ name: 'Expenses [ACWP]', pts: [{ t: 0, v: 0 }, { t: 5, v: 300 }] }, { name: 'Expenses [BCWP]', pts: [{ t: 0, v: 0 }, { t: 5, v: 200 }] }, { name: 'Expenses [BCWS]', pts: [{ t: 0, v: 0 }, { t: 20, v: 900 }] }], rows: 7 };
  const s = acwpPanel(mk([per(1, '2024-07-19', [9999])]), '2024-07-15', sp);
  eq(s.series.map(q => q.name), ['AC', 'EV', 'PV'], 'Spider: series renamed ACWP, BCWP, BCWS');
  eq([s.read.ac, s.read.ev, s.read.cv, s.read.cpi, s.read.rows, s.budget], [300, 200, -100, 0.67, 7, 900], 'Spider: readout from the Spider values (the F34 archive is not added), rows = performance rows with CostFact');
  eq(acwpPanel({ dataDate: 0, activities: [], ext: {} }, '2024-07-15', sp, {}, 5.75).read.dd, 5, 'no day-grid data date: the Spider CurTime (days) is the data date, floored');
  eq(acwpPanel(mk([]), '2024-07-15', sp, {}, 9).read.dd, 11, 'a project data date wins over the override');
  const sNo = acwpPanel(mk([]), '2024-07-15', { series: sp.series.slice(1) });
  eq(sNo.note, 'no actual cost', 'Spider without CostFact and without other actuals: the empty state');
  eq(acwpPanel(mk([]), '2024-07-15', { note: 'cost not set up (F42)' }).note, 'cost not set up (F42)', 'no cost plan: the cost-plan note');
}

// ---------------------------------------------------------------- RCS-011: shouldStop
console.log('RCS-011 spiderOptimize shouldStop');
{
  const rsc = runSpiderLevel(SP.spiderToProject(spiderFixture()).project, {});
  const full = spiderOptimize(rsc.net, rsc.model, { iters: 60 });
  ok(full.ok && full.evaluated > 60 && !full.stopped, 'the search runs to its iteration count without a hook');
  const calls = [];
  const cut = spiderOptimize(rsc.net, rsc.model, { iters: 60, shouldStop: (it, ev) => { calls.push([it, ev]); return it >= 5; } });
  ok(cut.ok && cut.stopped === true, 'the hook stops the search and the best schedule so far is returned');
  ok(cut.evaluated < full.evaluated, 'fewer evaluations ran');
  ok(cut.verify.ok, 'the stopped schedule still passes the feasibility check');
  ok(cut.workingUnits <= cut.seeds.reduce((m, s) => Math.max(m, s.workingUnits), 0), 'never worse than the worst dispatch seed');
  ok(cut.workingUnits <= cut.seeds.find(s => s.name === cut.base).workingUnits, 'never worse than the best dispatch seed it started from');
  eq(calls[0], [0, calls[0][1]], 'the hook sees the iteration number first');
  const now = spiderOptimize(rsc.net, rsc.model, { iters: 60, shouldStop: () => true });
  ok(now.ok && now.stopped && now.workingUnits === now.seeds.find(s => s.name === now.base).workingUnits, 'stopping at once returns the best dispatch seed');
  const again = spiderOptimize(rsc.net, rsc.model, { iters: 60, shouldStop: (it) => it >= 5 });
  eq([again.workingUnits, again.evaluated], [cut.workingUnits, cut.evaluated], 'a count-based hook is deterministic');
}

// ---------------------------------------------------------------- NFR-014: licence keys
console.log('NFR-014 licenceKey');
{
  const keys = await generateLicenceKeys();
  const other = await generateLicenceKeys();
  const day = (s) => Date.parse(s + 'T00:00:00Z');
  const lic = { holder: 'Acme Ltd', edition: 'pro', issued: '2026-01-01', expires: '2027-01-01' };
  const tok = await signLicence(lic, keys.privateKey);
  ok(typeof tok === 'string' && tok.split('.').length === 2, 'a token is payload.signature');
  let r = await verifyLicence(tok, keys.publicKey, { now: day('2026-10-13') });
  ok(r.ok && r.edition === 'pro' && r.holder === 'Acme Ltd' && r.expires === '2027-01-01', 'a valid token yields the edition');
  r = await verifyLicence(tok, keys.publicKey, { now: day('2027-01-02') });
  ok(!r.ok && r.code === 'expired', 'an expired token is refused');
  r = await verifyLicence(tok, keys.publicKey, { now: day('2025-12-31') });
  ok(!r.ok && r.code === 'not-yet', 'a token before its issue date is refused');
  r = await verifyLicence(tok, other.publicKey, { now: day('2026-10-13') });
  ok(!r.ok && r.code === 'bad-signature', 'another vendor key does not verify it');
  const [p, sig] = tok.split('.');
  const forged = Buffer.from(JSON.stringify({ ...lic, edition: 'standard' })).toString('base64url') + '.' + sig;
  r = await verifyLicence(forged, keys.publicKey, { now: day('2026-10-13') });
  ok(!r.ok && r.code === 'bad-signature', 'an edited payload does not verify');
  for (const bad of ['', 'x', 'a.b.c', p + '.', '.' + sig, null, 42]) {
    r = await verifyLicence(bad, keys.publicKey, { now: day('2026-10-13') });
    ok(!r.ok && r.code === 'malformed', 'malformed token refused: ' + JSON.stringify(bad));
  }
  r = await verifyLicence(await signLicence({ ...lic, edition: 'platinum' }, keys.privateKey), keys.publicKey, { now: day('2026-10-13') });
  ok(!r.ok && r.code === 'edition', 'an unknown edition is refused even when signed');
  r = await verifyLicence(await signLicence({ holder: 'X', edition: 'lite', issued: '2026-01-01' }, keys.privateKey), keys.publicKey, { now: day('2040-01-01') });
  ok(r.ok && r.expires === null, 'no expires = perpetual');
  const bound = await signLicence({ ...lic, machine: 'M-1' }, keys.privateKey);
  r = await verifyLicence(bound, keys.publicKey, { now: day('2026-10-13'), machine: 'M-2' });
  ok(!r.ok && r.code === 'machine', 'a machine-bound token is refused on another machine');
  r = await verifyLicence(bound, keys.publicKey, { now: day('2026-10-13'), machine: 'M-1' });
  ok(r.ok, 'and accepted on its own');
  r = await verifyLicence(tok, 'not-a-key', { now: day('2026-10-13') });
  ok(!r.ok && r.code === 'bad-key', 'an unreadable vendor key is a visible error, not a throw');
  await assert.rejects(() => signLicence({ edition: 'pro' }, keys.privateKey), /holder/); n++;
}

// ---------------------------------------------------------------- rows whose gap text was stale: the evidence is in the code
console.log('stale gap texts: evidence');
{
  ok(typeof RS.availabilityReport === 'function' && typeof RS.aggregateReport === 'function', 'RPT-002 availability and aggregate reports exist apart from the overload report');
  ok(/aggregate/.test(read('workspace/logic/reportsMenu.js')) && /'aggregate'/.test(read('workspace/windows/F47Window.jsx')), 'RPT-002 Reports menu opens the F47 aggregate tab');
  ok(['color', 'link', 'note'].every(t => FIELD_TYPES.includes(t)), 'FLD-002 colour, link and note user-field types');
  ok(ABORT_RULES.length === 10 && WARNING_RULES.length === 8, 'SCH-007 the ten abort and eight warning rules of the calculation report');
  ok((read('workspace/windows/F10Window.jsx').match(/showInGantt/g) || []).length >= 3, 'SCH-007 click-to-select in the calculation report window');
  ok(/teamsForEngine/.test(read('workspace/logic/levelRun.js')), 'ASG-003 the F18 run feeds the F51 teams to the leveller');
}

console.log(`\n${n} checks passed`);
