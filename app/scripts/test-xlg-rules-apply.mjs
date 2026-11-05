// XLG-189, 196..203, 206 standards as Rules applied (src/analysis/xlg/rulesApply.js + workspace/logic/xlgRules.js) on the synthetic PFCC
// contract (analysis/xlg/contractDemo.js, row 13) and library (rulesDemo.js): upgrade diff 1.2.0 -> 1.3.0, engine bindings and their resolution
// against the installed core, risk and LD under the standard, the evidence stamp, the Apply preview, Apply in one step, Unapply, the run over
// six sources and the release gate of the two client builds. Expected numbers are hand-computed from boards 66 and 68-70.
import * as A from '../src/analysis/xlg/rulesApply.js';
import * as S from '../src/analysis/xlg/rulesStd.js';
import * as D from '../src/analysis/xlg/rulesDemo.js';
import { PFCC } from '../src/analysis/xlg/contractDemo.js';
import { buildCore, stateUnder, previewApply, applyNow, runMany } from '../src/workspace/logic/xlgRules.js';
import * as ST from '../src/workspace/logic/xlgRulesStore.js';
import { zipSync, strToU8 } from 'fflate';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const freeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
freeze(D.LIBRARY); freeze(PFCC);

const fixed = { ...D.SCHEMES, 'Operator B DWTS 2026': [...D.SCHEMES['Operator B DWTS 2026'], 'IF-03 float ≥ 3 d'] };
const core0 = buildCore(), core = buildCore(fixed);
const ctx = (t, c = core) => ({ contract: PFCC, phases: D.TARGETS[t].phases, base: D.TARGETS[t].base, sources: D.SOURCES, facts: D.FACTS, core: c, km: D.SCOPE_KM });
const lib = D.LIBRARY, std = D.PFCC_STD;

// --- XLG-196 / 199 bindings: 20, 18 resolved, LD-02 draft, CHK-07 unresolved until the metric is in the scheme
const rules = S.effectiveRules(lib, std).rules, binds = S.effectiveBindings(lib, std);
const r0 = A.resolveBindings(binds, rules, core0);
ok(binds.length === 20 && r0.resolved === 18 && r0.draft === 1 && r0.unresolved === 1 && !r0.ok, `20 bindings: 18 resolved, 1 draft, 1 unresolved (${r0.resolved} / ${r0.draft} / ${r0.unresolved})`);
const chk7 = r0.rows.find((b) => b.id === 'CHK-07');
ok(chk7.status === 'unresolved' && /IF-03 float ≥ 3 d" is not in scheme Operator B DWTS 2026/.test(chk7.reason), `CHK-07 unresolved: ${chk7.reason}`);
ok(r0.rows.find((b) => b.id === 'LD-02').status === 'draft', 'LD-02 cap binding is draft (rule draft, money)');
ok(A.resolveBindings(binds, rules, core).ok && A.resolveBindings(binds.filter((b) => b.id !== 'CHK-07'), rules, core0).ok, 'CHK-07 resolves once the metric is in the scheme, or when the binding is removed');
ok(core0.schemes['Operator B DWTS 2026'].length === 18, 'scheme Operator B DWTS 2026 holds 18 metrics');
const bad = A.resolveBindings([{ id: 'X-01', rule: null, engine: 'spider-rsc', value: { field: 'nope' } }, { id: 'X-02', rule: null, engine: 'qux', value: {} }, { id: 'X-03', rule: null, engine: 'p6', value: { colour: 'red' } }], rules, core);
ok(bad.unresolved === 3 && /not allowed/.test(bad.rows[0].reason) && /not in core 2026.10/.test(bad.rows[1].reason) && /no setting colour/.test(bad.rows[2].reason), 'an invalid value, a missing engine and an unknown setting are unresolved');
const opts = A.optionsOf(A.resolveBindings(binds, rules, core).rows, D.SOURCES);
ok(opts['p6.critical'] === 'CT_DrivPath' && opts['p6.progress'] === 'Retained logic' && opts['spider-rsc.field'] === 'alapFinish' && opts['spider-cpm.profile'] === 'spider',
  'PFCC sets P6 longest path + retained logic, Spider minute CPM and RSC priority least float');
ok(opts['register.driver'] === 'P6 R14' && A.resolveDriver(D.SOURCES).file === 'PFCC_DWTS_R14.xer', 'the driver resolves to P6 R14 (latest approved DWTS, not R13)');
ok(eq(opts['risk.run'], { iterations: 1000, seed: 42, p: 80 }), 'risk run: P80, 1,000 iterations, seed 42');

// --- XLG-200 Apply preview on Phase E Update 14: 5 options, 8 of 12 CDs (NTP#5 CD2 +150 d), 3 fail / 2 pass, nothing written
const before = JSON.stringify([lib, PFCC]);
const pv = previewApply(lib, std, ctx('E'));
ok(pv.diff.options.length === 5 && eq(pv.diff.options.map((o) => o.key).sort(), ['fuse.scheme', 'p6.critical', 'p6.progress', 'register.driver', 'risk.run']), `5 options change: ${pv.diff.options.map((o) => o.key).join(', ')}`);
const drv = pv.diff.options.find((o) => o.key === 'register.driver');
ok(drv.now === 'none' && drv.after === 'P6 R14', 'Driver per CD: none -> P6 R14');
ok(pv.diff.moved === 8 && pv.diff.of === 12, `CDs moved: ${pv.diff.moved} of ${pv.diff.of}`);
const e5 = pv.diff.cds.find((c) => c.key === 'E#5/CD2');
ok(e5.now === '2026-03-03' && e5.after === '2026-07-31' && e5.delta === 150 && e5.term.what === 'chain' && e5.term.effective === '2025-02-26' && e5.term.stated === '2024-09-27',
  'NTP#5 CD2 03 Mar 2026 -> 31 Jul 2026 (+150 d), term: chain effective 26 Feb 2025 vs stated 27 Sep 2024');
ok(eq(pv.diff.fail.map((c) => c.id).sort(), ['CHK-03', 'CHK-05', 'CHK-09']) && eq(pv.diff.pass.map((c) => c.id).sort(), ['CHK-06', 'CHK-08']), `checks: 3 newly failing (${pv.diff.fail.map((c) => c.id)}), 2 newly passing (${pv.diff.pass.map((c) => c.id)})`);
const f5 = pv.diff.fail.find((c) => c.id === 'CHK-05').detail.short.find((x) => x.key === 'E#6/CD2');
ok(f5.float === -18 && f5.forecast === '2026-09-19', 'float to NTP#6 CD2: forecast 19 Sep 2026 vs 01 Sep 2026 = -18 d');
const met = pv.diff.pass.find((c) => c.id === 'CHK-08').detail.met.find((x) => x.key === 'E#3/CD2');
ok(met.early === 4 && met.actual === '2026-04-06', 'NTP#3 CD2 met 4 d early (actual 06 Apr 2026, computed 10 Apr)');
ok(pv.before.checks.find((c) => c.id === 'CHK-08').detail.met.find((x) => x.key === 'E#3/CD2').early === -50, 'and was 50 d late on the stated 15 Feb 2026');
ok(JSON.stringify([lib, PFCC]) === before, 'Cancel: the preview wrote nothing (library and contract byte-identical)');

// --- XLG-201 Apply in one step: a failing vector or an unresolved binding stops at its step; success stamps every CD
const blocked = applyNow(lib, std, ctx('E', core0), '2026-09-15 08:12');
ok(!blocked.ok && blocked.step === 2 && /CHK-07/.test(blocked.reason), `unresolved CHK-07 stops Apply at step 2 (${blocked.reason})`);
const e4 = S.editRule(lib, std, 'ADJ-04', { value: 6 }, 'planning lead'), lib4 = lib.map((s) => (s === std ? e4.std : s));
const vfail = applyNow(lib4, e4.std, ctx('E'), '2026-09-15 08:12');
ok(!vfail.ok && vfail.step === 1 && /TV-1/.test(vfail.reason), `a failing vector stops Apply at step 1 (${vfail.reason})`);
const done = applyNow(lib, std, ctx('E'), '2026-09-15 08:12');
ok(done.ok && done.record.state.stamps.length === 12 && done.record.state.stamps.every((s) => s.standard === 'PFCC Contract 1.2.0'), 'Apply stamps all 12 CDs with PFCC Contract 1.2.0');
ok(done.record.saved.label === 'before PFCC Contract 1.2.0' && eq(done.record.saved.state, done.preview.before), 'Apply saves "before PFCC Contract 1.2.0" first');

// --- XLG-198 evidence stamp on Phase E NTP#5 CD2
const st = done.record.state.stamps.find((s) => s.cd === 'E#5/CD2');
ok(st.text === 'PFCC Contract 1.2.0 / CD-07 / no extension / P6 R14 forecast 22 Sep 2026 / 14 Sep 2026', `stamp: ${st.text}`);
ok(st.options === 'retained logic · longest path' && st.runAt === '2026-09-15 08:12' && st.core === '2026.10', 'stamp carries options, run time and core version');
ok(done.record.state.stamps.find((s) => s.cd === 'E#4/CD1').extension === 'CO-15 +1 d', 'a CD with an approved change order names it in the stamp');

// --- XLG-202 Unapply on Phase F returns Update 9 exactly, History keeps both
const fNow = previewApply(lib, std, ctx('F')).before, fDone = applyNow(lib, std, { ...ctx('F'), current: fNow }, '2026-09-15 07:40');
const un = A.unapply(fDone.record, '2026-09-16 09:00');
ok(fDone.ok && eq(un.state, fNow), 'Unapply on Phase F restores Update 9 exactly (options, CDs, check results)');
ok(eq(un.history.map((h) => h.kind), ['saved', 'applied', 'unapplied']) && un.history[1].state.standard.version === '1.2.0', 'History lists the save, the applied state and the unapply');
ok(throws(() => A.unapply({}), /nothing to unapply/), 'Unapply without a saved version throws');

// --- XLG-189 upgrade diff 1.2.0 -> 1.3.0 on Phase E: 3 rules, 2 CDs +1 d, CHK-01 newly failing; the pin stays until Upgrade
const changed = S.rulesChanged(lib, std, D.PFCC_STD_13);
const s12 = stateUnder(lib, std, ctx('E')).state, s13 = stateUnder(lib, D.PFCC_STD_13, ctx('E')).state, up = A.diffStates(s12, s13);
ok(changed.length === 3, `1.3.0: 3 rules changed (${changed.map((c) => c.id)})`);
ok(up.cds.length === 2 && up.cds.every((c) => c.delta === 1), `2 CDs move +1 d (${up.cds.map((c) => c.key + ' ' + c.now + ' -> ' + c.after).join(', ')})`);
ok(eq(up.fail.map((c) => c.id), ['CHK-01']) && eq(up.fail[0].detail.hit.map((h) => h.key), ['E#4/CD2', 'E#3/CD1']), 'CHK-01 newly failing on Phase E (NTP#4 CD2 04 Jan 2026, NTP#3 CD1 05 Feb 2026 in 1 Nov - 28 Feb)');
const fUp = A.diffStates(stateUnder(lib, std, ctx('F')).state, stateUnder(lib, D.PFCC_STD_13, ctx('F')).state);
ok(fUp.cds.length === 0 && eq(fUp.fail.map((c) => c.id), ['CHK-01']), 'Phase F: no CD moves, 1 check (CHK-01)');
const pins = D.PINS.slice();
ok(pins.find((p) => p.project === 'PFCC Phase E').pinned === '1.2.0', 'Phase E stays on 1.2.0 after the diff');
const pins2 = S.upgradePin(pins, 'PFCC Phase E', '1.3.0');
ok(pins2.find((p) => p.project === 'PFCC Phase E').pinned === '1.3.0' && pins2.find((p) => p.project === 'PFCC Phase F').pinned === '1.2.0', 'Upgrade moves Phase E only; Phase F stays on 1.2.0');

// --- XLG-197 risk and LD under the standard: P50 / P80 / P90 per CD, seed 42 repeatable; the draft cap is not applied and the total is flagged
const open = done.record.state.cds.filter((c) => c.forecast);
const run = (seed) => A.riskRun({ cds: open, dataDate: PFCC.dataDate, iterations: opts['risk.run'].iterations, seed, spread: { min: -5, max: 15 } });
const r42 = run(42);
ok(r42.length === 2 && r42.every((r) => r.p50 <= r.p80 && r.p80 <= r.p90), `P50 / P80 / P90 per open CD (${r42.map((r) => `${r.key} ${r.p50} ${r.p80} ${r.p90}`).join('; ')})`);
const far = (seed) => A.riskRun({ cds: [{ key: 'far', required: '2027-06-30', forecast: '2027-09-14' }], dataDate: PFCC.dataDate, iterations: 1000, seed, spread: { min: -5, max: 15 } });
ok(eq(run(42), r42) && eq(far(42), far(42)) && !eq(far(7), far(42)), 'seed 42 repeats the run exactly; another seed differs on a CD a year out');
ok(r42.every((r) => r.meet === 0), 'both open CDs miss their date in every iteration (forecasts are past the CDs)');
ok(throws(() => A.riskRun({ cds: open, dataDate: PFCC.dataDate, iterations: 0, seed: 42, spread: { min: -5, max: 15 } }), /iterations/), 'zero iterations throws');
const late = r42.map((r) => ({ key: r.key, days: Math.round((Date.parse(r.p80) - Date.parse(open.find((c) => c.key === r.key).required)) / 864e5) }));
const rateR = rules.find((r) => r.id === 'LD-01'), capR = rules.find((r) => r.id === 'LD-02');
const ld = A.ldTotal({ lines: late, rate: rateR, cap: capR });
ok(ld.flagged && !ld.capApplied && ld.total === late.reduce((s, l) => s + l.days * 45000, 0), `LD at P80: USD ${ld.total} uncapped and flagged (${ld.reason})`);
const capped = A.ldTotal({ lines: [{ key: 'x', days: 1000 }], rate: rateR, cap: { ...capR, clause: 'Art. 16.3' } });
ok(capped.capApplied && capped.total === 42000000 && !capped.flagged, 'a confirmed cap limits the total to USD 42.0 M');
const noRate = A.ldTotal({ lines: late, rate: { ...rateR, clause: '' }, cap: capR });
ok(noRate.total === null && noRate.lines.every((l) => l.amount === null), 'a draft LD rate gives no money figure at all');

// --- XLG-203 run over 6 sources: 4 ok, R13 calendar missing, PFDD wrong standard
const rows = runMany(lib, std, D.RUN_SOURCES, { ...ctx('E'), sources: D.SOURCES });
ok(rows.length === 6 && rows.filter((r) => r.result === 'ok').length === 4, `6 rows, 4 ok (${rows.map((r) => r.label + ' ' + r.result + ' ' + r.cds + '/' + r.fail).join('; ')})`);
ok(/calendar "PFCC 7d" missing/.test(rows.find((r) => r.id === 'e-r13').note) && /wrong standard: PFDD projects take PFDD Contract/.test(rows.find((r) => r.id === 'pfdd').note), 'R13 "calendar missing", PFDD "wrong standard"');
ok(rows.find((r) => r.id === 'e-p6').cds === 12 && rows.find((r) => r.id === 'f-p6').cds === 6 && rows.find((r) => r.id === 'ef-spider').cds === 18, 'CDs per row: Phase E 12, Phase F 6, Spider E/F 18');

// --- XLG-204 binds row per pack matches its Bindings sheet; XLG-206 release gate per build
const row = (s) => A.bindsRow(A.resolveBindings(S.effectiveBindings(lib, s), S.effectiveRules(lib, s).rules, core).rows);
ok(eq(row(std), { cpm: 'bound', rsc: 'bound', airl: 'bound', p6: 'bound', fuse: 'bound', risk: 'bound', ld: 'draft', rpt: 'bound' }), 'PFCC binds every engine, LD draft');
ok(eq(row(D.DSV_STD), { cpm: 'bound', rsc: null, airl: null, p6: null, fuse: 'bound', risk: null, ld: null, rpt: 'bound' }), 'DSV book binds CPM, Fuse, Rpt');
ok(row(D.REPORT_STD).rpt === 'bound' && Object.entries(row(D.REPORT_STD)).filter(([, v]) => v).length === 1, 'Report Standard binds report formats only');
ok(row(D.COMPANY).ld === null && row(D.PFDD_STD).ld === 'bound', 'Contractor A Engineering binds no LD; PFDD binds LD');
const gB = A.releaseGate(lib, D.BUILDS[0], core), gA = A.releaseGate(lib, D.BUILDS[1], core);
ok(gB.ok && gB.vectors.pass === 31 && gB.vectors.total === 31 && gB.packs.length === 5, `Operator B build: client base + 4 packs, 31 vectors pass (${gB.vectors.pass} / ${gB.vectors.total})`);
ok(gA.ok && !gA.contract && gB.contract, 'Contractor A fleet build carries no contract pack');
ok(!A.releaseGate(lib, D.BUILDS[0], core0).ok, 'the Operator B build is not released while CHK-07 is unresolved');
const foreign = A.releaseGate([...lib, { ...D.FOREIGN[0], version: '1.0.0' }], { ...D.BUILDS[1], packs: [...D.BUILDS[1].packs, { id: 'cc-eng', version: '1.0.0' }] }, core);
ok(!foreign.ok && eq(foreign.foreign, ['Contractor C Engineering']), 'a build with another tenant\'s standard inside is refused');

// --- XLG-188 / 190 the tenant's library in storage and the .solstd file
const mem = () => { const m = {}; return { get: (k, d) => (k in m ? m[k] : d), set: (k, v) => { m[k] = v; } }; };
const pf = mem(), s0 = ST.loadState(pf);
ok(s0.user === 'planning lead' && ST.libraryOf(s0).length === lib.length && s0.pins.length === 4, 'empty storage = the demo library, 4 pins');
const ed = S.editRule(lib, std, 'CD-05', { value: 10 }, s0.user);
ST.saveState(pf, ST.withStd(s0, ed.std));
const l1 = ST.libraryOf(ST.loadState(pf));
ok(S.findStd(l1, 'pfcc-contract', '1.2.0').rules.find((r) => r.id === 'CD-05').value === 10 && l1.length === lib.length, 'an edited standard replaces its demo version in the library, nothing else moves');
ok(ST.coreOf(ST.addMetric(s0, 'Operator B DWTS 2026', 'IF-03 float ≥ 3 d')).schemes['Operator B DWTS 2026'].length === 19 && ST.coreOf(s0).schemes['Operator B DWTS 2026'].length === 18, 'adding the metric to the scheme is kept per tenant (18 -> 19)');
const back = ST.readSolstd(ST.solstdZip(lib, std), 'Operator B', 'Operator B planning');
ok(ST.solstdName(std) === 'PFCC_Contract_v1.2.0.solstd' && back.tenant === 'Operator B' && back.kind === 'contract' && back.field === 'PFCC' && back.rules.length === 64 && eq(back.rights.editors, ['Operator B planning']), 'a .solstd export imports as a flat 64-rule copy owned by the importing tenant');
ok(throws(() => ST.readSolstd(zipSync({ 'x.txt': strToU8('hi') }), 'T', 'u'), /standard.json is missing/), 'a zip without standard.json is refused');
ok(throws(() => ST.readSolstd(zipSync({ 'standard.json': strToU8('{bad') }), 'T', 'u'), /not valid JSON/), 'a broken standard.json is refused');
const badRule = { format: 'solvarium.standard', version: 1, standard: { id: 'x', name: 'X', version: '1.0.0' }, rules: [{ id: 'CD-01' }], bindings: [], tests: [] };
ok(throws(() => ST.readSolstd(zipSync({ 'standard.json': strToU8(JSON.stringify(badRule)) }), 'T', 'u'), /./), 'a malformed rule in an import is refused');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
