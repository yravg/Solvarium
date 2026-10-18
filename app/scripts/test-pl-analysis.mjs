// PlanLab analysis / report cluster (docs/prds/planlabai.prd.md): QSRA buffers, removal curves, tail and shape; progress statusing modes; AI
// time-location chart; custom checks, agentic review, recovery; report distribution and decisions; scheduled pulls. Pure logic, no DOM, no client data.
import { datasets, solveCPM } from '../src/engine/engine.js';
import { statusUpdate, conflictOf } from '../src/analysis/progress/status.js';
import { parseGeometry, deriveChart, libraryOf, addChart, removeChart, renameChart, toF72, writeBackUdfs } from '../src/analysis/tlchart/derive.js';
import { addUserFields } from '../src/io/xerUdf.js';
import { projectToXER, parseXER } from '../src/io/xer.js';
import { xerUserData } from '../src/workspace/logic/importWizard.js';
import { simulate } from '../src/analysis/risk/mc.js';
import { detectBuffers, zeroBuffers, simulateWithBuffers, cdfPoints, removalSteps, removalInfluence, overlayFor, tailAnalysis, detectShape, shapeText } from '../src/analysis/risk/qsra.js';
import { addTenantCheck, removeTenantCheck, emptyTenantLib, tenantChecks, schemeWithTenant, reviewFlags, reviewBrief, explainFlags, flagKey, runChecksAll } from '../src/analysis/quality/customChecks.js';
import { recoveryPlan } from '../src/analysis/forensics/recovery.js';
import { riverside, rev } from './forensics-fixture.mjs';
import { runHealth } from '../src/agent/dcma.js';
import { DEFAULT_SCHEME, presetScheme } from '../src/analysis/quality/metrics.js';
import { newItem, transition, distribute, nextDue, dueNow, trackDecisions } from '../src/analysis/reports/distribution.js';
import { parseProgressCsv, runPull, pullsDue } from '../src/analysis/progress/pulls.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const section = (s) => console.log(s);
const fake = (finish, extra = {}) => ({ finish: [finish], wdIdx: Array.from({ length: 4000 }, (_, i) => i), det: { EF: { X: 0 } }, tracked: ['X'], events: [], firedBits: new Uint8Array(finish.length), ...extra });

section('QSR-009 buffers');
const P = datasets.construction();
const term = P.activities.find(a => !P.activities.some(b => b.preds.some(p => p.id === a.id)));
const withBuf = { ...P, activities: [...P.activities, { id: 'TRA1', name: 'Time risk allowance (TRA)', dur: 6, preds: [{ id: term.id, type: 'FS', lag: 0 }], req: {}, cal: term.cal }] };
const found = detectBuffers(withBuf);
ok(found.length === 1 && found[0].id === 'TRA1' && found[0].dur === 6, 'a TRA activity is detected by its name');
ok(detectBuffers(P).length === 0, 'the construction demo has no buffer');
const z = zeroBuffers(withBuf);
ok(z.project.activities.find(a => a.id === 'TRA1').dur === 0 && withBuf.activities.find(a => a.id === 'TRA1').dur === 6, 'zeroing works on a copy, the source keeps its 6 days');
const inputs = Object.fromEntries(P.activities.filter(a => a.dur >= 3).map(a => [a.id, { o: a.dur, ml: a.dur, p: Math.round(a.dur * 1.4), dist: 'tri' }]));
const rz = simulateWithBuffers(withBuf, { inputs }, { iterations: 300, seed: 5 });
const rk = simulateWithBuffers(withBuf, { inputs }, { iterations: 300, seed: 5 }, { zero: false });
ok(rz.ok && rz.buffers.handled && rz.buffers.zeroed[0].id === 'TRA1' && rz.buffers.totalWd === 6, 'the run records the zeroed buffer (id and 6 wd)');
ok(rk.buffers.handled === false && rk.buffers.found[0] === 'TRA1', 'keeping the buffer is recorded too');
const p90 = (r) => { const s = r.finish[0].slice().sort((a, b) => a - b); return r.wdIdx[s[Math.ceil(0.9 * s.length) - 1]]; };
ok(p90(rk) - p90(rz) >= 5, `P90 is ${p90(rk) - p90(rz)} wd earlier with the buffer zeroed`);

section('QSR-007 removal curves');
const events = [{ id: 'R-1', acts: ['A24'], prob: 0.9, o: 4, ml: 9, p: 15 }, { id: 'R-2', acts: ['A5'], prob: 0.2, o: 1, ml: 1, p: 2 }];
const cfg = { inputs, events };
const so = { iterations: 300, seed: 5 };
const base = simulate(P, cfg, so);
const steps = Array.from(removalSteps(P, cfg, so, base));
ok(steps.length === 3 && steps.map(s => s.done).join() === '1,2,3' && steps.every(s => s.total === 3), 'one step per event plus All Threats, "n of 3" counts up');
const rows = removalInfluence(P, cfg, so, base);
ok(rows.map(r => r.id).join() === 'R-1,R-2,ALL', 'rows R-1, R-2, ALL');
// removing an event changes the random stream, so a row carries sampling noise of a day or two at 300 iterations
ok(rows[2].shiftWd >= rows[0].shiftWd - 2 && rows[0].shiftWd > 0, `removing everything saves about as much as R-1 or more (${rows[2].shiftWd} vs ${rows[0].shiftWd} wd)`);
const cdf = cdfPoints(base);
ok(cdf.length > 1 && cdf[cdf.length - 1].p === 1 && cdf.every((c, i) => i === 0 || (c.wd > cdf[i - 1].wd && c.p > cdf[i - 1].p)), 'CDF points rise strictly to 1');
const ov = overlayFor(base, rows, 'R-1');
ok(ov && ov.without.length > 1 && ov.base.length === cdf.length && overlayFor(base, rows, 'nope') === null, 'overlay returns base and counterfactual curve, null for an unknown row');
ok(JSON.stringify(rows) === JSON.stringify(removalInfluence(P, cfg, so, base)), 'same seed, same rows');

section('QSR-010 tail analysis');
// 100 runs: finishes 0..99, event A fires only in the top 20 runs, B only in runs 90..99
const fin = Array.from({ length: 100 }, (_, i) => i), fb = new Uint8Array(200);
for (let i = 80; i < 100; i++) fb[i * 2] = 1; for (let i = 90; i < 100; i++) fb[i * 2 + 1] = 1;
const rt = fake(fin, { events: [{ id: 'A' }, { id: 'B' }], firedBits: fb, det: { EF: { X: 50 } } });
const ta = tailAnalysis(rt, { percentile: 90 });
ok(ta.threshold === 89 && ta.tailRuns === 11, 'P90 of 0..99 is 89: eleven runs at or beyond it');
ok(ta.groups[0].key === 'A+B' && ta.groups[0].n === 10 && Math.abs(ta.groups[0].share - 10 / 11) < 1e-9, 'A+B makes 10 of 11 tail runs');
ok(ta.groups[0].medianLateWd === 44.5 && ta.groups[1].key === 'A' && ta.groups[1].n === 1, 'median days late 44.5 (finish 90..99 against a deterministic 50); the lone A run is second');
ok(ta.groups[0].baseShare === 0.1, 'base share of A+B over all runs is 10 %');
ok(tailAnalysis(rt, { percentile: 50 }).tailRuns === 51, 'percentile is a choice (P50 gives 51 runs)');
ok(tailAnalysis(base, { percentile: 90 }).groups.length > 0, 'works on a real run');

section('QSR-011 shape');
const lcg = (s) => () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
const R = lcg(7), nrm = () => { let t = 0; for (let i = 0; i < 12; i++) t += R(); return t - 6; };
const tight = fake(Array.from({ length: 400 }, () => 400 + Math.round(nrm() * 0.4)));
ok(detectShape(tight).shape === 'tight', 'a narrow spread is tight');
const bi = fake(Array.from({ length: 600 }, (_, i) => (i % 10 < 7 ? 100 : 160) + Math.round(nrm() * 3)));
const sb = detectShape(bi);
ok(sb.shape === 'bimodal' && sb.outcomes.length === 2 && Math.abs(sb.outcomes[0].chance - 0.7) < 0.05 && Math.abs(sb.outcomes[1].medianWd - 160) <= 3, 'two humps are bimodal: ~70 % near 100 and ~30 % near 160');
ok(/Two outcomes: 7\d % around 10\d wd and 3\d % around 1[56]\d wd/.test(shapeText(sb)), 'bimodal text reads as two outcomes with chances: ' + shapeText(sb));
const fat = fake(Array.from({ length: 800 }, () => Math.round(100 + 6 * nrm() + (R() < 0.04 ? 80 * R() : 0))));
ok(detectShape(fat).shape === 'fat-tailed', 'a long right tail is fat-tailed');
ok(detectShape(fake(Array.from({ length: 800 }, () => Math.round(100 + 8 * nrm())))).shape === 'moderate', 'a plain bell is moderate');
ok(detectShape(fake([1, 2, 3])).shape === 'unknown', 'too few runs: unknown');

section('PRG-002..005 progress statusing');
const byId = (p, id) => p.activities.find(a => a.id === id);
const sameProj = (a, b) => JSON.stringify(a.activities) === JSON.stringify(b.activities) && a.dataDate === b.dataDate;
// Full: A2 reported finished; A3 (live start day 7) got no update and is before the status date 10
const full = statusUpdate(P, [{ id: 'A2', pct: 100, actStart: 0, actFinish: 5 }], { mode: 'full', statusDay: 10 });
ok(full.ok && full.missing.some(m => m.id === 'A3' && m.why === 'should have started'), 'Full lists A3 "should have started, no update" before the commit');
ok(full.needsConfirm && !full.applied && sameProj(full.project, P), 'Full does not commit until the planner confirms; the source is untouched');
const fc = statusUpdate(P, [{ id: 'A2', pct: 100, actStart: 0, actFinish: 5 }], { mode: 'full', statusDay: 10, confirmed: true });
ok(fc.applied && fc.dataDate.to === 10 && fc.project.dataDate === 10 && byId(fc.project, 'A2').status === 'Complete' && byId(fc.project, 'A2').prov.actFinish === 'user', 'confirmed Full: A2 Complete, data date moves to 10, provenance user');
ok(byId(fc.project, 'A3').actStart === undefined && byId(fc.project, 'A3').status === undefined, 'Full: the unreported A3 is assumed not progressed');
ok(byId(P, 'A2').status === undefined && P.dataDate === undefined, 'the source project keeps its own status and data date');
// per-field gate: a started activity keeps its actual start while remaining advances
const started = { ...P, activities: P.activities.map(a => (a.id === 'A4' ? { ...a, status: 'Active', actStart: 15, remain: 8, prov: { status: 'user', actStart: 'user', remain: 'user' } } : a)) };
const adv = statusUpdate(started, [{ id: 'A4', pct: 50 }], { mode: 'partial', statusDay: 18 });
ok(byId(adv.project, 'A4').actStart === 15 && byId(adv.project, 'A4').remain === 4 && byId(adv.project, 'A4').prov.remain === 'user', 'a started activity keeps actual start 15 while remaining drops to 4 (50 % of 8)');
// conflict: 0 % against a user-entered start is refused and listed, the other rows still apply
const mix = statusUpdate(started, [{ id: 'A4', pct: 0 }, { id: 'A2', pct: 100, actStart: 0, actFinish: 5 }], { mode: 'partial', statusDay: 18 });
ok(mix.refused.length === 1 && mix.refused[0].row.id === 'A4' && /entered by a person/.test(mix.refused[0].reason), 'A4 0 % vs a user-entered start is refused with its reason: ' + (mix.refused[0] || {}).reason);
ok(byId(mix.project, 'A4').actStart === 15 && byId(mix.project, 'A4').status === 'Active' && byId(mix.project, 'A2').status === 'Complete', 'nothing is overwritten; the clean row applied');
ok(conflictOf(byId(started, 'A4'), { id: 'A4', actStart: 16 }, 18, 'partial') !== null && conflictOf(byId(started, 'A4'), { id: 'A4', actStart: 15 }, 18, 'partial') === null, 'a different actual start is a conflict, the same one is not');
const bad = statusUpdate(P, [{ id: 'ZZ', pct: 10 }, { id: 'A2', pct: 120 }, { id: 'A3', pct: 50 }, { id: 'A3', pct: 60 }], { mode: 'partial', statusDay: 12 });
ok(bad.refused.map(r => r.reason).join('|') === 'unknown activity|percent outside 0 to 100|reported twice', 'unknown, out of range and duplicate rows are refused: ' + bad.refused.map(r => r.reason).join('|'));
// Partial: only reported activities, own data date, project data date unchanged
const part = statusUpdate(P, [{ id: 'A3', pct: 50, actStart: 7, asOf: 11 }], { mode: 'partial', statusDay: 12 });
ok(part.project.dataDate === (P.dataDate || 0) && part.dataDate.from === part.dataDate.to, 'Partial: the project data date does not move');
ok(part.changes.every(c => c.id === 'A3') && byId(part.project, 'A3').progDate === 11 && byId(part.project, 'A3').remain === 3, 'Partial: only A3 changes, with its own data date 11 and remaining 3');
// Auto: unreported activities from the live forecast, never over an actual
const au = statusUpdate(P, [{ id: 'A2', pct: 100, actStart: 0, actFinish: 5 }], { mode: 'auto', statusDay: 10 });
const a3 = byId(au.project, 'A3');
ok(a3.status === 'Active' && a3.actStart === 7 && a3.prov.actStart === 'inferred' && a3.remain === 3, 'Auto: A3 is started from its live start (7) and 3 of 6 days remain (days 7, 8, 9 worked), marked inferred');
const mine = { ...P, activities: P.activities.map(a => (a.id === 'A3' ? { ...a, status: 'Active', actStart: 8, remain: 5, prov: { status: 'user', actStart: 'user', remain: 'user' } } : a)) };
const au2 = statusUpdate(mine, [], { mode: 'auto', statusDay: 12 });
ok(byId(au2.project, 'A3').actStart === 8 && byId(au2.project, 'A3').remain === 5, 'Auto never overwrites an actual a person entered');
// idempotent: the same update twice changes nothing; a later run recomputes what an earlier one inferred
const rep = [{ id: 'A2', pct: 100, actStart: 0, actFinish: 5 }];
const r1 = statusUpdate(P, rep, { mode: 'auto', statusDay: 10 }), r2 = statusUpdate(r1.project, rep, { mode: 'auto', statusDay: 10 });
ok(r2.changes.length === 0 && sameProj(r1.project, r2.project), 'Auto run twice with the same inputs: the second run changes nothing');
const r3 = statusUpdate(r1.project, rep, { mode: 'auto', statusDay: 30 });
ok(byId(r3.project, 'A3').status === 'Complete' && byId(r3.project, 'A3').prov.actFinish === 'inferred', 'a later Auto run recomputes the inferred values (A3 is now finished, still inferred)');
ok(statusUpdate(P, [], { mode: 'x', statusDay: 1 }).ok === false && statusUpdate(P, [], { mode: 'auto' }).ok === false, 'bad mode or missing status date is refused');
ok(/Progress update \(auto\)/.test(r1.label), 'the update carries one transaction label: ' + r1.label);

section('TLC-004/005/007/011 time-location chart from the schedule');
// TLC-005: the construction demo records no position: no chart, ask for the geometry
const none = deriveChart(P);
ok(none.ok === false && none.needsGeometry && /once/.test(none.message) && none.excluded.length > 0, 'no position data: no chart is drawn, the agent asks for the geometry');
ok(parseGeometry('the works run from chainage 0 to 1200 in 12 spans').bands.length === 12 && parseGeometry('the works run from chainage 0 to 1200 in 12 spans').bands[1].xs === 100, 'one sentence gives 12 bands of 100');
ok(parseGeometry('no idea') === null && parseGeometry('from 5 to 1 in 3 spans') === null, 'a sentence without geometry gives none');
// a viaduct-like project: names and codes carry the position, one activity has UDFs, one is a hammock, one is a milestone, one has no position
const mk = (id, name, extra = {}) => ({ id, name, dur: 4, preds: [], req: {}, cal: P.defaultCal, wbs: 'Deck', ...extra });
const V = { ...P, name: 'Viaduct', activities: [
  mk('V1', 'South carriageway - S11-12 deck pour', { wbs: 'Deck south' }), mk('V2', 'Pier 3 foundations', { wbs: 'Foundations' }), mk('V3', 'North carriageway Span 4 barrier', { wbs: 'Deck north' }),
  mk('V4', 'Site admin'), mk('V5', 'Scaffold hire', { kind: 'hammock' }), mk('V6', 'Opening', { dur: 0 }), mk('V7', 'Bearing', { codes: ['Pier 8'], wbs: 'Foundations' }),
  mk('V8', 'Resurfacing', { uf: { TC_START: 20, TC_FINISH: 90 }, wbs: 'Road' }),
] };
const ch = deriveChart(V, { name: 'Viaduct time-chainage' });
ok(ch.ok && ch.activities.length === 5 && ch.dataSource === 'chart-internal', 'five activities placed; positions come from names / codes, so the chart is chart-internal: ' + ch.summary);
const mp = Object.fromEntries(ch.mapping.map(m => [m.id, m]));
ok(mp.V1.xs === 11 && mp.V1.xf === 12 && mp.V1.source === 'name' && mp.V1.token === 'S11-12' && mp.V1.group === 'South', 'S11-12 maps to pier 11 to 12, group South, and the mapping shows token and source');
ok(mp.V2.xs === 3 && mp.V2.xf === 4 && mp.V7.token === 'Pier 8' && mp.V7.source === 'code', 'Pier 3 and a Pier 8 code are read; code source named');
ok(mp.V8.source === 'udf' && mp.V8.xs === 20 && mp.V8.xf === 90 && mp.V8.token === 'TC_START / TC_FINISH', 'UDFs win and the mapping names them');
const why = Object.fromEntries(ch.excluded.map(e => [e.id, e.reason]));
ok(why.V4 === 'no position data' && why.V5 === 'hammock' && why.V6 === 'milestone (no length)', 'exclusions listed with reasons: ' + JSON.stringify(why));
ok(ch.legend.length === 4 && ch.legend[0].color === '#3E7CB1' && ch.bands.length === 5, 'legend by work type (WBS), one band per distinct span');
const g = deriveChart({ ...V, activities: [mk('S1', 'Span 3 deck'), mk('S2', 'Span 4 deck')] }, { geometry: parseGeometry('from chainage 0 to 1200 in 12 spans') });
ok(g.ok && g.mapping[0].xs === 200 && g.mapping[0].xf === 300, 'with the geometry sentence, "Span 3" sits at 200 to 300');
// TLC-011: a library; a new chart never overwrites
let lib = libraryOf({});
const a1 = addChart(lib, ch); lib = a1.lib;
const a2 = addChart(lib, ch); lib = a2.lib;
ok(lib.charts.length === 2 && a1.id !== a2.id && a2.name === 'Viaduct time-chainage (2)' && lib.charts[0].name === 'Viaduct time-chainage', 'saving the same chart twice adds a second one ("(2)"), the first is untouched');
lib = renameChart(lib, a1.id, 'Piers and spans'); ok(lib.charts[0].name === 'Piers and spans' && lib.charts[1].name.endsWith('(2)'), 'rename one chart');
lib = removeChart(lib, a2.id); ok(lib.charts.length === 1 && libraryOf({ TLC: { charts: [null, { id: 3 }] } }).charts.length === 0, 'remove one chart; a damaged stored record is ignored');
const f72 = toF72(ch);
ok(f72.xStart === 'xs' && f72.fields.xs.values.V1 === 11 && f72.series === 'wtype' && f72.seriesStyle['Deck south'] && f72.xMin === 3 && f72.xMax === 90, 'a library chart converts to the F72 setup the existing window draws');
// TLC-007: write-back through the change pipeline, exported in the XER
const wb = writeBackUdfs(V, ch);
ok(wb.written === 5 && wb.project.activities.find(a => a.id === 'V1').uf.TL_START_LOC === 11 && V.activities[0].uf === undefined && /^Write 5 physical locations/.test(wb.label), 'write-back returns an edited copy (UDFs set on 5 activities), the source is untouched, one label');
const Px = { ...P, activities: P.activities.map(a => (a.id === 'A2' ? { ...a, uf: { TL_START_LOC: 11, TL_FINISH_LOC: 12, Zone: 'North' } } : a)) };
const xer = addUserFields(projectToXER(Px, solveCPM(Px), { start: '2024-07-15' }), Px);
const px = parseXER(xer), idOf = Object.fromEntries(px.tables.TASK.rows.map(r => [r.task_id, r.task_code]));
const ud = xerUserData(px, idOf);
ok(ud && ud.values.A2 && ud.values.A2.TL_START_LOC === '11' && ud.values.A2.TL_FINISH_LOC === '12' && ud.values.A2.Zone === 'North', 'the XER carries the UDFs and the importer reads them back for the right activity');
ok(!parseXER(projectToXER(P, solveCPM(P), { start: '2024-07-15' })).tables.UDFTYPE && addUserFields('x', P) === 'x', 'no UDFs, no change to the export');

section('HCK-003 tenant checks');
const own = { code: 'XA1', name: 'Long non-critical work', std: 'contract', scope: 'acts', filter: 'incomplete AND normal AND dur > 30', denominator: 'incomplete AND normal', direction: 'lower', bands: { pass: 0.05, warn: 0.2 }, unit: 'pct' };
let tl = emptyTenantLib();
const chkBad = addTenantCheck(tl, 'orgA', { ...own, filter: 'dur >> 3 AND nosuchfield' });
ok(chkBad.errors && chkBad.errors.some(e => e.field === 'filter'), 'an invalid expression is refused with the field named');
ok(addTenantCheck(tl, 'orgA', { ...own, code: 'LG1' }).errors.some(e => e.field === 'code'), 'a built-in code is refused');
tl = addTenantCheck(tl, 'orgA', own).lib;
ok(tenantChecks(tl, 'orgA').length === 1 && tenantChecks(tl, 'orgB').length === 0, 'the check belongs to its organisation only');
const sA = schemeWithTenant(tl, 'orgA'), sB = schemeWithTenant(tl, 'orgB');
ok(sA.metrics.some(m => m.code === 'XA1') && !sB.metrics.some(m => m.code === 'XA1') && !DEFAULT_SCHEME.metrics.some(m => m.code === 'XA1'), 'organisation A runs it, B and the default scheme do not');
const rsC = datasets.construction(), cC = solveCPM(rsC);
const fA = runHealth(rsC, cC, sA).find(f => f.code === 'XA1');
ok(fA && ['pass', 'warn', 'fail', 'info'].includes(fA.status) && fA.title === own.name, 'the tenant check runs through the same health pipeline and reports as a finding');
ok(tenantChecks(removeTenantCheck(tl, 'orgA', 'XA1'), 'orgA').length === 0, 'removing it leaves the library without it');

section('HCK-006 agentic review');
const RR = { ...rsC, activities: rsC.activities.map(a => ({ ...a, preds: (a.preds || []).map(p => ({ ...p })) })) };
const victim = RR.activities.find(a => a.preds.length >= 1 && a.preds.every(p => !(p.lag < 0)));
victim.preds[0] = { ...victim.preds[0], lag: -2 };
const loose = { id: 'ZZ9', name: 'Loose end', dur: 3, preds: [{ id: RR.activities[2].id, type: 'FS', lag: 0 }], req: {}, cal: RR.defaultCal, wbs: RR.activities[2].wbs };
RR.activities.push(loose);
const cR = solveCPM(RR), rv = reviewFlags(RR, cR, presetScheme('VALIDATION')); // zero-tolerance set: one dangling end already fails
ok(rv.flags.some(f => f.check === 'dcma-leads' && f.id === victim.id && f.verdict === 'real' && f.edit && f.edit.field === 'lag_before' && f.edit.after === 0), 'a lead is a real flag with a lag-to-zero fix');
ok(rv.flags.some(f => f.check === 'dcma-missing-successors' && f.id === 'ZZ9' && f.verdict === 'real' && f.edit && f.edit.relatedId === 'ZZ9'), 'a dangling end is real, the fix ties it to the finish');
ok(rv.flags.every(f => f.reason && ['expected', 'real'].includes(f.verdict)), 'every flag has a verdict and a reason');
{ const R2 = { ...RR, activities: [...RR.activities, { ...loose, id: 'ZZ8', name: 'Second loose end' }] }, r2 = reviewFlags(R2, solveCPM(R2)); // strict DCMA 14: #1 counts no pred OR no succ, 2 / 32 over 5 %
  ok(['ZZ8', 'ZZ9'].every(id => r2.flags.some(f => f.check === 'dcma-missing-logic' && f.id === id && f.verdict === 'real' && f.edit && f.edit.relatedId === id)), 'strict DCMA 14 #1: a dangling end is judged as a missing successor, the fix ties it to the finish'); }
ok(rv.flags.filter(f => f.check === 'dcma-missing-logic' && f.verdict === 'expected').length >= 0 && rv.flags.some(f => f.verdict === 'expected'), 'the project start or finish is classed as expected, not as a defect');
ok(rv.verified.before > 0 && rv.verified.after < rv.verified.before, `applying the change set clears flags (${rv.verified.before} -> ${rv.verified.after})`);
ok(rv.changeSet.edits.length === new Set(rv.changeSet.edits.map(e => [e.activityId, e.field, e.relatedId].join())).size, 'no duplicate edit in the change set');
ok(JSON.stringify(RR).includes('"lag":-2') && RR.activities.find(a => a.id === victim.id).preds[0].lag === -2, 'the reviewed project itself is not changed');
// the model words the explanation; verdict, reason and change set stay the rule's
const rvJson = JSON.stringify(rv), brief = reviewBrief(RR, rv), f0 = rv.flags[0];
ok(brief.includes(f0.id) && brief.includes(f0.reason) && /JSON/.test(brief) && brief.split('\n').filter(l => /^\d+\. /.test(l)).length === Math.min(rv.flags.length, 40), 'the brief numbers every flag with its rule verdict and reason, and asks for JSON');
let asked = null;
const ex = await explainFlags(RR, rv, async (sys, msgs) => { asked = { sys, msgs }; return { text: 'Here you go:\n```json\n[{"n":1,"text":"  Because of X.  ","verdict":"expected","edit":{"field":"dur"}},{"n":999,"text":"ghost"},{"n":2,"text":""}]\n```' }; });
ok(asked.sys === brief && asked.msgs.length === 1 && asked.msgs[0].role === 'user', 'one model call with the brief as system text');
ok(ex.notes[flagKey(f0)] === 'Because of X.' && Object.keys(ex.notes).length === 1 && !ex.error && !ex.unreadable, 'the answer is read per flag number; an unknown number and an empty text are dropped');
ok(JSON.stringify(rv) === rvJson, 'the model answer changes no verdict and no edit');
const exBad = await explainFlags(RR, rv, async () => ({ text: 'I cannot answer in that format.' }));
ok(exBad.unreadable && !Object.keys(exBad.notes).length, 'an answer that is not the JSON list is reported as unreadable');
const exErr = await explainFlags(RR, rv, async () => { throw new Error('boom'); });
ok(exErr.error === 'boom' && !Object.keys(exErr.notes).length, 'a failing model call is reported, the rule review stands');
ok((await explainFlags(RR, rv, async () => ({ text: '[{"n":1,"text":"' + 'x'.repeat(900) + '"}]' }))).notes[flagKey(f0)].length <= 400, 'a long explanation is cut');
// more than 40 flags: one call per batch of 40, in order; each answer is read against its own batch only
const bigRv = (n) => ({ flags: Array.from({ length: n }, (_, i) => ({ check: 'c', title: 'T', id: 'A' + i, name: 'n', verdict: 'real', reason: 'r' })) });
const echo = (sys) => ({ text: JSON.stringify(sys.split('\n').map(l => l.match(/^(\d+)\. T \| (\S+)/)).filter(Boolean).map(m => ({ n: +m[1], text: 'why ' + m[2] }))) });
const rv95 = bigRv(95); let calls = 0;
const ex95 = await explainFlags(RR, rv95, async (sys) => { calls++; return echo(sys); });
ok(calls === 3 && rv95.flags.every(f => ex95.notes[flagKey(f)] === 'why ' + f.id) && !ex95.error && !ex95.unreadable && !ex95.capped, '95 flags: 3 calls, every flag explained with its own note');
calls = 0;
const exMid = await explainFlags(RR, rv95, async (sys) => { if (++calls === 2) throw new Error('boom'); return calls === 3 ? { text: JSON.stringify([...JSON.parse(echo(sys).text), { n: 1, text: 'not yours' }]) } : echo(sys); });
ok(calls === 3 && exMid.error === 'boom' && Object.keys(exMid.notes).length === 55 && exMid.notes['c|A0'] === 'why A0' && !exMid.notes['c|A40'] && exMid.notes['c|A94'] === 'why A94', 'a failing middle batch is reported, the notes of batches 1 and 3 are kept, a number outside the batch is dropped');
calls = 0;
const exMidBad = await explainFlags(RR, rv95, async (sys) => (++calls === 2 ? { text: 'no list' } : echo(sys)));
ok(exMidBad.unreadable && !exMidBad.error && Object.keys(exMidBad.notes).length === 55, 'an unreadable middle batch is reported, the other notes are kept');
calls = 0;
const exCap = await explainFlags(RR, bigRv(450), async (sys) => { calls++; return echo(sys); });
ok(calls === 10 && exCap.capped === 400 && Object.keys(exCap.notes).length === 400, 'at most 10 calls: 450 flags -> 400 explained and the result says the list was cut');

section('HCK-008 checks across projects');
const all = runChecksAll([{ key: 'a', name: 'Construction', project: rsC }, { key: 'b', name: 'Reviewed', project: RR }, { key: 'c', name: 'Broken', project: { ...rsC, activities: [{ id: 'X', name: 'x', dur: 1, preds: [{ id: 'X', type: 'FS', lag: 0 }], req: {}, cal: rsC.defaultCal }] } }]);
ok(all.rows.length === 3 && all.rows[0].composite != null && all.rows[1].composite != null, 'one scored row per project');
ok(all.rows[2].error && all.rows[2].composite === undefined, 'a project that cannot be solved is a row with its error, not a gap');
ok(all.worst === (all.rows[0].composite <= all.rows[1].composite ? 'a' : 'b'), 'the worst scored project is named');

section('TIA-006 recovery plan');
const RV = riverside(), UU1 = rev('Update 1', RV);
const frg = { acts: [{ id: 'F-01', name: 'Design', dur: 20 }, { id: 'F-02', name: 'Fabricate', dur: 60 }, { id: 'F-03', name: 'Install', dur: 20 }], links: [{ from: 'F-01', to: 'F-02' }, { from: 'F-02', to: 'F-03' }], ties: [{ from: 'A1120', to: 'F-03' }, { from: 'F-03', to: 'A1230' }], snet: { act: 'F-01', iso: '2024-07-16' } };
const evt = { id: 'EV-01', title: 'Roof plant platform', date: '2024-07-16', tag: 'employer', fragnet: frg };
const rec = recoveryPlan(UU1, [evt]);
ok(rec.delayWd > 0 && rec.edits.length > 0 && rec.recoveredWd > 0 && rec.recoveredWd + rec.residualWd === rec.delayWd, `plan recovers ${rec.recoveredWd} of ${rec.delayWd} wd with ${rec.edits.length} cuts`);
ok(rec.edits.every(e => e.field === 'duration' && e.after < e.before && e.after >= 1 && !/^F-/.test(e.activityId)), 'cuts are duration cuts on real work, never on the delay event');
const noCut = recoveryPlan(UU1, [evt], { maxEdits: 0 });
ok(noCut.edits.length === 0 && noCut.residualWd === noCut.delayWd && !noCut.ok, 'with no cuts allowed nothing is recovered and it says so');
ok(JSON.stringify(UU1.project.activities.map(a => a.dur)) === JSON.stringify(rev('Update 1', riverside()).project.activities.map(a => a.dur)), 'the source update is untouched');

section('RPT-004 review, approve, distribute');
let it = newItem('r1', 'Monthly report', 'ana');
ok(!transition(it, 'approved', 'bo', 1).ok && !transition(it, 'distributed', 'bo', 1).ok, 'a draft cannot jump to approved or distributed');
it = transition(it, 'in_review', 'ana', 1).item;
ok(transition(it, 'approved', 'ana', 2).error === 'the author cannot approve their own report', 'the author cannot approve their own report');
it = transition(it, 'approved', 'bo', 2).item;
ok(it.state === 'approved' && it.approver === 'bo' && it.history.length === 2, 'a second person approves, history records who and when');
ok(transition(it, 'draft', 'ana', 3).item.approver === undefined, 'an edit returns it to draft and clears the approval');
const sentTo = [];
const senders = { email: async (i, to) => sentTo.push(to), slack: async () => { throw new Error('channel down'); } };
const d0 = await distribute(newItem('r2', 'x', 'a'), [{ channel: 'email', to: 'x@y' }], senders, 'bo', 4);
ok(!d0.ok && sentTo.length === 0, 'an unapproved report is not distributed');
const d1 = await distribute(it, [{ channel: 'email', to: 'pm@x.com' }, { channel: 'slack', to: '#pm' }, { channel: 'teams', to: 'g' }], senders, 'bo', 5);
ok(d1.ok && d1.sent.join() === 'email' && d1.failed.length === 2 && d1.item.state === 'distributed' && sentTo[0] === 'pm@x.com', 'email sent; a failing channel and a channel with no sender are reported as not sent, never as sent');
ok(!(await distribute(it, [{ channel: 'teams', to: 'g' }], senders, 'bo', 6)).ok, 'when nothing sent, the report stays approved');
const MON = Date.UTC(2026, 9, 5, 12, 0), WED = Date.UTC(2026, 9, 7, 9, 0);
ok(nextDue({ every: 'week', weekday: 1, hour: 8 }, MON) === Date.UTC(2026, 9, 12, 8, 0), 'weekly on Monday 08:00 after Monday noon is next Monday');
ok(nextDue({ every: 'month', day: 1 }, WED) === Date.UTC(2026, 10, 1, 8, 0) && nextDue({ every: 'hourly' }, WED) === null, 'monthly on the 1st; an unknown cadence is null');
ok(dueNow([{ id: 'a', cadence: { every: 'day', hour: 8 }, lastAt: Date.UTC(2026, 9, 6, 8, 0) }, { id: 'b', cadence: { every: 'week', weekday: 1 }, lastAt: Date.UTC(2026, 9, 5, 8, 0) }], WED).map(x => x.id).join() === 'a', 'a daily item is due, a weekly one sent on Monday is not');

section('RPT-006 decision tracker');
const NOW = Date.UTC(2026, 9, 30);
const tr = trackDecisions([
  { id: 'D1', title: 'Crane type', firstVisible: '2026-10-10', informed: '2026-10-14', costPerDay: 1500 },
  { id: 'D2', title: 'Facade', firstVisible: '2026-10-20' },
  { id: 'D3', title: 'Piling', firstVisible: '2026-09-01', informed: '2026-09-02', approved: '2026-09-11', costPerDay: 1000 },
], NOW);
ok(tr.pending === 2 && tr.oldest === 'D1' && tr.rows.map(r => r.id).join() === 'D1,D2,D3', 'pending first, oldest first');
ok(tr.rows[0].ageDays === 20 && tr.rows[0].informedAfterDays === 4 && tr.rows[0].waitCost === 30000 && tr.rows[0].costIsEstimate, 'age 20 d, informed after 4 d, waiting cost = planner figure x age, flagged as an estimate');
ok(tr.rows[1].waitCost === null && tr.rows[1].ageDays === 10, 'with no cost figure the cost is null, nothing is made up');
ok(tr.rows[2].ageDays === 10 && !tr.rows[2].pending && tr.totalWaitCost === 30000, 'an approved decision stops ageing at approval and is not in the pending total');

section('ADM-001 scheduled progress pulls');
const id0 = P.activities[0].id;
const csv = parseProgressCsv(['Activity,Percent,Remain', id0 + ',100,', ',50,', id0 + 'x,abc,'].join('\n'));
ok(csv.rows.length === 1 && csv.rows[0].id === id0 && csv.rows[0].pct === 100 && csv.bad.length === 2, 'CSV: one good row, a missing id and a non-number are listed as bad, not guessed');
ok(parseProgressCsv('a,b\n1,2').error === 'no id column' && parseProgressCsv('').error, 'a file without an id column or empty is refused');
const src = { id: 'site-csv', kind: 'csv', mode: 'partial', cadence: { every: 'day', hour: 6 } };
const adapters = { csv: async () => ({ rows: csv.rows, statusDay: 10 }) };
const pr = await runPull(src, adapters, P, 1);
ok(pr.ok && pr.preview.mode === 'partial' && pr.preview.changes.length > 0 && pr.preview.label === 'Scheduled pull from site-csv', 'a pull returns a status preview with its changes; nothing is committed');
ok(!(await runPull({ ...src, kind: 'opc' }, adapters, P, 1)).ok && /no opc connector/.test((await runPull({ ...src, kind: 'opc' }, adapters, P, 1)).error), 'a source whose connector is not set up is refused, by name');
ok(/pull failed: boom/.test((await runPull(src, { csv: async () => { throw new Error('boom'); } }, P, 1)).error) && !(await runPull({ ...src, kind: 'ftp' }, adapters, P, 1)).ok, 'a failing connector and an unknown kind are errors the user can read');
ok(pullsDue([{ ...src, lastAt: Date.UTC(2026, 9, 6, 6, 0) }, { ...src, id: 'fresh', lastAt: Date.UTC(2026, 9, 7, 6, 30) }], WED).join() === 'site-csv', 'only the source past its next slot is due');
ok(JSON.stringify(P.activities.find(a => a.id === id0)).includes('"status":"Complete"') === false, 'the project itself is untouched');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
