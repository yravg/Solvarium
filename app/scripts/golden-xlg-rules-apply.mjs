// RS-XLG.23 golden cases of the standards Apply core (analysis/xlg/rulesApply.js: resolveBindings, resolveDriver, optionsOf, evalChecks,
// diffStates, stampOf, applyStandard, unapply, riskRun, ldTotal, runRows, bindsRow) for engine-rs/golden/xlg-rules-apply.json
// (gen-engine-golden.mjs). The synthetic library and contract of rulesDemo.js / contractDemo.js through the app's own state builder, hand-made
// edges and refusals (output { error }), and seeded synthetic calls (seed 2303). Invented names only, never client data.
// Every input has its object keys sorted (canon): serde_json reads objects sorted, so JS insertion order = Rust order.
import * as A from '../src/analysis/xlg/rulesApply.js';
import { effectiveRules, effectiveBindings } from '../src/analysis/xlg/rulesStd.js';
import { LIBRARY, PFCC_STD, PFCC_STD_13, PFDD_STD, SCHEMES, SOURCES, FACTS, TARGETS, RUN_SOURCES, SCOPE_KM } from '../src/analysis/xlg/rulesDemo.js';
import { PFCC } from '../src/analysis/xlg/contractDemo.js';
import { buildCore, previewApply, stateUnder } from '../src/workspace/logic/xlgRules.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const FNS = {
  resolveBindings: (i) => A.resolveBindings(i.bindings, i.rules, i.core),
  resolveDriver: (i) => A.resolveDriver(i.sources),
  optionsOf: (i) => A.optionsOf(i.rows, i.sources),
  evalChecks: (i) => A.evalChecks(i.rules, i.ctx),
  diffStates: (i) => A.diffStates(i.before, i.after),
  stampOf: (i) => A.stampOf(i),
  applyStandard: (i) => A.applyStandard(i),
  unapply: (i) => A.unapply(i.record, i.at),
  riskRun: (i) => A.riskRun(i),
  ldTotal: (i) => A.ldTotal(i),
  runRows: (i) => A.runRows(i.lib, i.std, i.sources),
  bindsRow: (i) => A.bindsRow(i.rows),
};
const cases = [];
const add = (name, fn, input) => {
  const inp = canon(JSON.parse(JSON.stringify(input)));
  let res;
  try { res = { out: JSON.parse(JSON.stringify(FNS[fn](JSON.parse(JSON.stringify(inp)))) ?? null) }; } catch (e) { res = { error: e.message }; }
  cases.push({ name, fn, input: inp, ...res });
};

function demoCases() {
  const core0 = buildCore(), core = buildCore({ ...SCHEMES, 'Operator B DWTS 2026': [...SCHEMES['Operator B DWTS 2026'], 'IF-03 float ≥ 3 d'] });
  const ctx = (t, c) => ({ contract: PFCC, phases: TARGETS[t].phases, base: TARGETS[t].base, sources: SOURCES, facts: FACTS, core: c, km: SCOPE_KM });
  for (const std of LIBRARY) {
    const rules = effectiveRules(LIBRARY, std).rules, bindings = effectiveBindings(LIBRARY, std);
    for (const [cn, c] of [['core0', core0], ['core', core]]) {
      add(`resolve/${std.id}@${std.version}/${cn}`, 'resolveBindings', { bindings, rules, core: c });
      const rows = A.resolveBindings(bindings, rules, c).rows;
      add(`options/${std.id}@${std.version}/${cn}`, 'optionsOf', { rows, sources: SOURCES });
      add(`binds/${std.id}@${std.version}/${cn}`, 'bindsRow', { rows });
    }
  }
  add('driver/demo', 'resolveDriver', { sources: SOURCES });
  for (const t of Object.keys(TARGETS)) {
    for (const std of [PFCC_STD, PFCC_STD_13]) {
      const name = `${t}/${std.version}`;
      const p = previewApply(LIBRARY, std, ctx(t, core)), rules = effectiveRules(LIBRARY, std).rules;
      add('checks/' + name, 'evalChecks', { rules, ctx: { cds: p.state.cds, facts: FACTS, dataDate: PFCC.dataDate } });
      add('checks-before/' + name, 'evalChecks', { rules, ctx: { cds: p.before.cds, facts: FACTS, dataDate: PFCC.dataDate } });
      add('diff/' + name, 'diffStates', { before: p.before, after: p.state });
      add('diff-back/' + name, 'diffStates', { before: p.state, after: p.before });
      const runAt = '2026-09-15 10:00';
      add('apply/' + name, 'applyStandard', { std, tests: p.tests, bindings: p.bindings, before: p.before, after: p.state, runAt, core: '2026.10' });
      add('apply-vector/' + name, 'applyStandard', { std, tests: [...p.tests, { id: 'TV-9', pass: false }], bindings: p.bindings, before: p.before, after: p.state, runAt });
      const b0 = A.resolveBindings(effectiveBindings(LIBRARY, std), rules, core0);
      add('apply-unresolved/' + name, 'applyStandard', { std, tests: p.tests, bindings: b0, before: p.before, after: p.state, runAt, rule: 'CD-08' });
      const done = A.applyStandard({ std, tests: p.tests, bindings: p.bindings, before: p.before, after: p.state, runAt, core: '2026.10' });
      if (done.ok) {
        add('unapply/' + name, 'unapply', { record: done.record, at: '2026-09-16 09:00' });
        const open = done.record.state.cds.filter((c) => c.forecast).map((c) => ({ key: c.key, required: c.required, forecast: c.forecast }));
        for (const seed of [42, 7]) add(`risk/${name}/${seed}`, 'riskRun', { cds: open, dataDate: PFCC.dataDate, iterations: 1000, seed, spread: { min: -5, max: 15 } });
        const rows = A.riskRun({ cds: open, dataDate: PFCC.dataDate, iterations: 1000, seed: 42, spread: { min: -5, max: 15 } });
        const lines = rows.map((r) => ({ key: r.key, days: Math.round((Date.parse(r.p80) - Date.parse(open.find((c) => c.key === r.key).required)) / 864e5) }));
        const rate = rules.find((x) => x.id === 'LD-01'), cap = rules.find((x) => x.id === 'LD-02');
        add('ld/' + name, 'ldTotal', { lines, rate, cap });
        add('ld-capped/' + name, 'ldTotal', { lines: [...lines, { key: 'x', days: 1000 }], rate, cap: { ...cap, clause: 'Art. 16.3', draft: '' } });
        add('ld-norate/' + name, 'ldTotal', { lines, rate: { ...rate, clause: '' }, cap });
        add('ld-nocap/' + name, 'ldTotal', { lines, rate, cap: null });
        const st = done.record.state.stamps[0];
        if (st) add('stamp/' + name, 'stampOf', { standard: done.record.standard, cd: st.cd, rule: st.rule, extension: st.extension === 'no extension' ? undefined : st.extension, driver: st.driver, forecast: st.forecast, options: st.options, dataDate: st.dataDate, runAt, core: '2026.10' });
      }
    }
  }
  // run many: the sources as workspace/logic/xlgRules.js runMany hands them to runRows
  const c = ctx('E', core);
  for (const std of [PFCC_STD, PFDD_STD]) {
    const sources = RUN_SOURCES.map((s) => {
      if (s.field && s.field !== std.field) return s;
      if (s.calendar && !(s.calendars || []).includes(s.calendar)) return { ...s, error: `calendar "${s.calendar}" missing, CPM not solved` };
      try { const r = stateUnder(LIBRARY, std, { ...c, phases: s.phases, facts: s.facts || c.facts, driverId: s.driver }); return { ...s, cds: r.state.cds.length, fail: r.state.checks.filter((x) => x.result === 'fail').length }; } catch (e) { return { ...s, error: e.message }; }
    });
    add('run/' + std.id, 'runRows', { lib: LIBRARY, std, sources });
  }
}

function handCases() {
  const core = buildCore();
  const rules = [{ id: 'LD-01', section: 'risk', value: 50000, clause: 'Art. 16' }, { id: 'LD-02', section: 'risk', value: 2e6, clause: '' }, { id: 'ENG-01', section: 'eng', value: 'x', clause: 'a' }];
  add('resolve/edges', 'resolveBindings', { rules, core, bindings: [
    { id: 'B-1', rule: 'NOPE-1', engine: 'p6', value: {} }, { id: 'B-2', rule: null, engine: 'fuse', value: { scheme: 'nope' } },
    { id: 'B-3', rule: null, engine: 'fuse', value: { scheme: 'DCMA 14', metric: 'zz' } }, { id: 'B-4', rule: null, engine: 'fuse', value: { scheme: 'DCMA 14' } },
    { id: 'B-5', rule: null, engine: 'risk', value: { p: '80' } }, { id: 'B-6', rule: null, engine: 'risk', value: { hindcast: 3 } },
    { id: 'B-7', rule: null, engine: 'risk', value: { hindcast: 'on', p: 80 } }, { id: 'B-8', rule: 'LD-01', engine: 'ld', value: { rate: 50000 } },
    { id: 'B-9', rule: 'LD-02', engine: 'ld', value: { cap: 2e6 } }, { id: 'B-10', rule: 'LD-02', engine: 'p6', value: { critical: 'CT_DrivPath' } },
    { id: 'B-11', rule: null, engine: 'airl', value: { on: false } }, { id: 'B-12', rule: null, engine: 'airl', value: { on: 'false' } },
    { id: 'B-13', rule: null, engine: 'p6', value: null }, { id: 'B-14', rule: null, engine: 'p6', value: { critical: { a: 1 } } },
    { id: 'B-15', rule: null, engine: 'report', value: { days: 1.5, format: 'dpr' } }, { id: 'B-16', engine: 'custom', value: { window: 'w' } },
  ] });
  add('resolve/empty', 'resolveBindings', { bindings: [], rules: [], core });
  add('resolve/bad-rule', 'resolveBindings', { bindings: [{ id: 'B', rule: 'X-1', engine: 'p6', value: {} }], rules: [{ id: 'X-1', section: 'qq', value: 1 }], core });
  add('driver/none', 'resolveDriver', { sources: [{ id: 'a', label: 'A' }] });
  add('driver/null', 'resolveDriver', { sources: null });
  add('driver/ties', 'resolveDriver', { sources: [{ id: 'a', approved: '2026-01-01' }, { id: 'b', approved: '2026-01-01' }, { id: 'c', approved: '2025-01-01' }, { id: 'd', approved: '2026-01-01' }] });
  const rows = [
    { id: 'R1', engine: 'p6', status: 'resolved', value: { critical: 'CT_TotFloat', floatType: 'FT_FF' } }, { id: 'R2', engine: 'risk', status: 'draft', value: { iterations: 500, shape: 'tri', p: 90 } },
    { id: 'R3', engine: 'risk', status: 'resolved', value: { seed: 3 } }, { id: 'R4', engine: 'register', status: 'resolved', value: { driver: 'none' } },
    { id: 'R5', engine: 'fuse', status: 'resolved', value: { scheme: 'DCMA 14', metric: 'x' } }, { id: 'R6', engine: 'fuse', status: 'resolved', value: { scheme: 'DCMA 14' } },
    { id: 'R7', engine: 'custom', status: 'resolved', value: { window: 'w' } }, { id: 'R8', engine: 'ld', status: 'resolved', value: { rate: 1 } },
    { id: 'R9', engine: 'p6', status: 'unresolved', value: { critical: 'x' } }, { id: 'R10', engine: 'spider-rsc', status: 'resolved', value: {} },
  ];
  add('options/edges', 'optionsOf', { rows, sources: SOURCES });
  add('options/latest-no-source', 'optionsOf', { rows: [{ id: 'R', engine: 'register', status: 'resolved', value: { driver: 'latest approved DWTS' } }], sources: [] });
  add('options/latest-no-label', 'optionsOf', { rows: [{ id: 'R', engine: 'register', status: 'resolved', value: { driver: 'latest approved DWTS' } }], sources: [{ id: 's', approved: '2026-01-01' }] });
  add('binds/edges', 'bindsRow', { rows });
  add('binds/empty', 'bindsRow', { rows: [] });
  const chk = (id, kind, extra) => ({ id, section: 'chk', label: 'check ' + id, kind, value: 0, clause: 'c', ...extra });
  const cds = [
    { key: 'A/CD1', required: '2026-12-24', stated: '2026-12-20' }, { key: 'A/CD2', required: '2027-01-05', stated: '2027-01-05', forecast: '2027-01-10' },
    { key: 'B/CD1', required: '2026-08-01', actual: '2026-07-30' }, { key: 'B/CD2', required: '2026-09-10', actual: '2026-09-12', forecast: '2026-09-01' },
    { key: 'C/CD1', required: '2026-06-15', forecast: '2026-06-10' },
  ];
  const chks = [chk('S1', 'seasonal', { from: '12-15', to: '01-15', value: 'error' }), chk('S2', 'seasonal', { from: '12-15', to: '01-15', value: 'warn' }), chk('S3', 'seasonal', { from: '03-01', to: '03-31' }),
    chk('S4', 'seasonal', { from: '06-01', to: '08-31', value: 'error' }), chk('D1', 'cd-stated', { value: 3 }), chk('D2', 'cd-stated', { value: 4 }), chk('F1', 'cd-float', { value: 3 }),
    chk('F2', 'cd-float', { value: -20 }), chk('M1', 'cd-met', { value: 60 }), chk('M2', 'cd-met', { value: 1 }), chk('M3', 'cd-met', { value: '60' }),
    chk('X1', 'metric', { metric: 'highFloat', value: 10 }), chk('X2', 'metric', { metric: 'highFloat', value: 15, min: true }), chk('X3', 'metric', { metric: 'nope', value: 1 }),
    chk('X4', 'metric', { metric: 'lags', value: 4 }), chk('P1', 'param'), chk('Q1', 'other'), { id: 'N1', section: 'chk', value: 1 }, { id: 'CD-1', section: 'cd', kind: 'metric', value: 1 }];
  add('checks/edges', 'evalChecks', { rules: chks, ctx: { cds, facts: FACTS, dataDate: '2026-09-14' } });
  add('checks/no-cds', 'evalChecks', { rules: chks, ctx: { dataDate: '2026-09-14' } });
  add('checks/bad-date', 'evalChecks', { rules: [chk('D1', 'cd-stated', { value: 3 })], ctx: { cds: [{ key: 'x', required: '2026-9-1', stated: '2026-09-01' }] } });
  add('checks/month-13', 'evalChecks', { rules: [chk('D1', 'cd-stated', { value: 3 })], ctx: { cds: [{ key: 'x', required: '2026-13-01', stated: '2026-09-01' }] } });
  add('checks/feb-30', 'evalChecks', { rules: [chk('D1', 'cd-stated', { value: 0 })], ctx: { cds: [{ key: 'x', required: '2026-02-30', stated: '2026-03-02' }] } });
  add('checks/bad-data-date', 'evalChecks', { rules: [chk('M1', 'cd-met', { value: 3 })], ctx: { cds, dataDate: 'today' } });
  const st = (o, c, k) => ({ options: o, cds: c, checks: k });
  add('diff/edges', 'diffStates', { before: st({ a: 1, b: [1, 2], c: { x: 1 }, n: null }, [{ key: 'K1', required: '2026-01-01' }, { key: 'K2', required: '2026-02-01' }, { key: 'K1', required: '2026-01-05' }], [{ id: 'C1', result: 'fail' }, { id: 'C2', result: 'pass' }, { id: 'C4', result: 'n/a' }]),
    after: st({ a: 1, b: [2, 1], c: { x: 1 }, d: 'new' }, [{ key: 'K1', required: '2026-01-15', effective: '2025-01-01', statedEffective: '2025-02-01' }, { key: 'K2', required: '2026-02-01' }, { key: 'K3', required: '2026-03-01' }, { key: 'K1', required: '2025-12-31', effective: 'x', statedEffective: 'x' }],
      [{ id: 'C1', result: 'pass' }, { id: 'C2', result: 'fail' }, { id: 'C3', result: 'fail' }, { id: 'C4', result: 'warn' }]) });
  add('diff/empty', 'diffStates', { before: { options: {} }, after: { options: {} } });
  add('diff/bad-date', 'diffStates', { before: st({}, [{ key: 'K', required: '2026-01-01' }], []), after: st({}, [{ key: 'K', required: 'soon' }], []) });
  const stdA = { id: 's', name: 'Std', version: '1.0.0' };
  add('stamp/bare', 'stampOf', { standard: stdA });
  add('stamp/full', 'stampOf', { standard: stdA, cd: 'K/CD1', rule: 'CD-07', extension: 'EOT-1 +5 d', driver: 'P6 R2', forecast: '2026-12-01', options: 'x', dataDate: '2026-09-14', runAt: 'now', core: 'c' });
  add('stamp/odd-month', 'stampOf', { standard: stdA, forecast: '2026-13-01', dataDate: '2026-00-01', rule: null });
  const after = { options: { 'register.driver': 'none' }, cds: [{ key: 'K', required: '2026-01-01' }], dataDate: '2026-01-01' };
  add('apply/no-driver', 'applyStandard', { std: stdA, tests: [], bindings: { ok: true, rows: [] }, before: { history: [{ kind: 'old' }] }, after, runAt: 't' });
  add('apply/two-fail', 'applyStandard', { std: stdA, tests: [{ id: 'T1', pass: false }, { id: 'T2', pass: true }, { id: 'T3' }], bindings: { ok: true }, before: {}, after, runAt: 't' });
  add('apply/unresolved', 'applyStandard', { std: stdA, tests: [], bindings: { ok: false, rows: [{ id: 'B1', status: 'unresolved', reason: 'r1' }, { id: 'B2', status: 'resolved' }, { id: 'B3', status: 'unresolved', reason: 'r3' }] }, before: {}, after, runAt: 't' });
  add('apply/driver', 'applyStandard', { std: stdA, tests: [], bindings: { ok: true }, before: {}, after: { ...after, options: { 'register.driver': 'P6 R1' }, cds: [] }, runAt: 't', rule: null });
  add('unapply/none', 'unapply', { record: {}, at: 't' });
  add('unapply/null', 'unapply', { record: null, at: 't' });
  add('unapply/ok', 'unapply', { record: { standard: stdA, saved: { label: 'l', state: { a: 1 } }, history: [{ kind: 'saved' }] }, at: 't' });
  const rc = [{ key: 'A', required: '2026-10-01', forecast: '2026-10-20' }, { key: 'B', required: '2026-12-01', forecast: '2026-09-01' }];
  add('risk/small', 'riskRun', { cds: rc, dataDate: '2026-09-14', iterations: 7, seed: 0, spread: { min: -5, max: 15 } });
  add('risk/one', 'riskRun', { cds: rc, dataDate: '2026-09-14', iterations: 1, seed: -2147483648, spread: { min: 0, max: 20 }, p: [0, 50, 100] });
  add('risk/flat', 'riskRun', { cds: rc, dataDate: '2026-09-14', iterations: 150, seed: 2147483647, spread: { min: 10, max: 10 }, p: [10, 99.5] });
  add('risk/neg-seed', 'riskRun', { cds: rc, dataDate: '2026-09-14', iterations: 333, seed: -99, spread: { min: -20, max: 0 } });
  add('risk/no-cds', 'riskRun', { cds: [], dataDate: '2026-09-14', iterations: 5, seed: 1, spread: { min: -5, max: 15 } });
  add('risk/zero-iterations', 'riskRun', { cds: rc, dataDate: '2026-09-14', iterations: 0, seed: 42, spread: { min: -5, max: 15 } });
  add('risk/frac-iterations', 'riskRun', { cds: rc, dataDate: '2026-09-14', iterations: 2.5, seed: 42, spread: { min: -5, max: 15 } });
  add('risk/frac-seed', 'riskRun', { cds: rc, dataDate: '2026-09-14', iterations: 5, seed: 4.2, spread: { min: -5, max: 15 } });
  add('risk/bad-forecast', 'riskRun', { cds: [{ key: 'A', required: '2026-10-01', forecast: '' }], dataDate: '2026-09-14', iterations: 5, seed: 1, spread: { min: -5, max: 15 } });
  const rate = { id: 'LD-01', section: 'risk', value: 10000, clause: 'Art. 1' }, cap = { id: 'LD-02', section: 'risk', value: 25000, clause: 'Art. 2' };
  const lines = [{ key: 'A', days: 2 }, { key: 'B', days: -3 }, { key: 'C', days: 0 }];
  add('ld/under-cap', 'ldTotal', { lines, rate, cap });
  add('ld/over-cap', 'ldTotal', { lines: [...lines, { key: 'D', days: 5 }], rate, cap });
  add('ld/draft-cap', 'ldTotal', { lines, rate, cap: { ...cap, draft: 'awaiting' } });
  add('ld/out-rate', 'ldTotal', { lines, rate: { ...rate, range: [0, 100] }, cap });
  add('ld/no-lines', 'ldTotal', { lines: [], rate, cap });
  add('ld/bad-rate', 'ldTotal', { lines, rate: { id: 'ld-1', section: 'risk', value: 1 }, cap });
  const lib = [{ id: 'a', name: 'A std', field: 'F1', tenant: 't1' }, { id: 'b', name: 'B std', field: 'F2', tenant: 't1' }, { id: 'c', field: 'F3', tenant: 't1' }];
  add('run/edges', 'runRows', { lib, std: lib[0], sources: [{ id: 's1', label: 'one', field: 'F2', cds: 3 }, { id: 's2', field: 'F9' }, { id: 's3', field: 'F3' }, { id: 's4', error: 'broken' },
    { id: 's5', field: 'F1', cds: 4, fail: 1, note: 'n' }, { id: 's6', cds: 0, fail: 0 }, { label: 'no id' }] });
  add('run/no-field', 'runRows', { lib, std: { id: 'z', name: 'Z' }, sources: [{ id: 's1', field: 'F2', cds: 1, fail: 0 }] });
}

function seeded() {
  const r = rng(2303), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (x) => x[Math.floor(r() * x.length)];
  const core = buildCore(), engines = [...Object.keys(core.engines), 'fuse', 'nope'];
  const day = (base, span) => new Date(Date.UTC(2026, 0, 1) + (base + int(-span, span)) * 864e5).toISOString().slice(0, 10);
  const valueFor = (eng) => {
    if (eng === 'fuse') { const sc = pick([...Object.keys(core.schemes), 'X']); return r() < 0.5 ? { scheme: sc } : { scheme: sc, metric: pick([...(core.schemes[sc] || []), 'zz']) }; }
    const spec = core.engines[eng] || { a: 'number' }, keys = [...Object.keys(spec), 'bogus'], out = {};
    for (let k = int(0, 3); k > 0; k--) { const key = pick(keys), s = spec[key]; out[key] = Array.isArray(s) ? (r() < 0.8 ? pick(s) : 'zz') : s === 'number' ? (r() < 0.8 ? int(0, 100) : 'n') : s === 'text' ? (r() < 0.8 ? 'txt' + int(0, 9) : int(0, 9)) : int(0, 9); }
    return out;
  };
  for (let s = 0; s < 30; s++) {
    const rules = Array.from({ length: int(0, 5) }, (_, i) => ({ id: 'LD-0' + i, section: 'risk', value: int(1, 9) * 1000, clause: r() < 0.6 ? 'Art. ' + i : '', ...(r() < 0.2 ? { draft: 'open' } : {}) }));
    const bindings = Array.from({ length: int(1, 8) }, (_, i) => { const eng = pick(engines); return { id: 'B-' + i, rule: r() < 0.5 ? null : 'LD-0' + int(0, 5), engine: eng, value: valueFor(eng), source: 'src ' + i }; });
    add('resolve/seed-' + s, 'resolveBindings', { bindings, rules, core });
    const rows = A.resolveBindings(bindings, rules, core).rows;
    add('options/seed-' + s, 'optionsOf', { rows, sources: SOURCES });
    add('binds/seed-' + s, 'bindsRow', { rows });
  }
  const kinds = ['seasonal', 'cd-stated', 'cd-float', 'cd-met', 'metric', 'param'];
  for (let s = 0; s < 30; s++) {
    const cds = Array.from({ length: int(0, 8) }, (_, i) => {
      const c = { key: 'N' + int(1, 4) + '/CD' + (i % 2 + 1), required: day(260, 200) };
      if (r() < 0.6) c.stated = day(260, 200);
      if (r() < 0.3) c.actual = day(250, 40); else if (r() < 0.7) c.forecast = day(270, 120);
      if (r() < 0.3) { c.effective = day(0, 300); c.statedEffective = r() < 0.5 ? c.effective : day(0, 300); }
      return c;
    });
    const rules = Array.from({ length: int(1, 7) }, (_, i) => {
      const kind = pick(kinds), x = { id: 'CHK-' + i, section: 'chk', label: 'L' + i, kind, clause: 'c', value: int(-10, 60) };
      if (kind === 'seasonal') Object.assign(x, { from: day(int(0, 360), 0).slice(5), to: day(int(0, 360), 0).slice(5), value: pick(['error', 'warn']) });
      if (kind === 'metric') Object.assign(x, { metric: pick([...Object.keys(FACTS), 'none']), ...(r() < 0.5 ? { min: true } : {}) });
      return x;
    });
    const facts = Object.fromEntries(Object.keys(FACTS).map((k) => [k, int(0, 20)]));
    add('checks/seed-' + s, 'evalChecks', { rules, ctx: { cds, facts, dataDate: day(258, 30) } });
    const checks = A.evalChecks(rules, { cds, facts, dataDate: '2026-09-15' }), after = cds.map((c) => (r() < 0.5 ? { ...c, required: day(260, 200) } : c));
    const opt = () => Object.fromEntries(['p6.critical', 'risk.run', 'register.driver', 'fuse.scheme'].filter(() => r() < 0.7).map((k) => [k, r() < 0.5 ? int(0, 2) : { p: int(0, 2) }]));
    add('diff/seed-' + s, 'diffStates', { before: { options: opt(), cds, checks }, after: { options: opt(), cds: after, checks: A.evalChecks(rules, { cds: after, facts, dataDate: '2026-09-15' }) } });
    const open = cds.filter((c) => c.forecast).map((c) => ({ key: c.key, required: c.required, forecast: c.forecast }));
    add('risk/seed-' + s, 'riskRun', { cds: open, dataDate: '2026-09-15', iterations: int(1, 400), seed: int(-1e6, 1e6), spread: { min: int(-30, 0), max: int(0, 40) }, ...(r() < 0.3 ? { p: [int(1, 99), int(1, 99)] } : {}) });
    const lrate = { id: 'LD-01', section: 'risk', value: int(1, 20) * 500, clause: r() < 0.8 ? 'a' : '' }, lcap = r() < 0.2 ? null : { id: 'LD-02', section: 'risk', value: int(1, 50) * 1000, clause: r() < 0.6 ? 'b' : '' };
    add('ld/seed-' + s, 'ldTotal', { lines: open.map((c) => ({ key: c.key, days: int(-20, 40) })), rate: lrate, cap: lcap });
    add('stamp/seed-' + s, 'stampOf', { standard: { name: 'Std ' + s, version: '1.' + s + '.0' }, cd: 'K' + s, rule: r() < 0.8 ? 'CD-0' + int(1, 9) : undefined, extension: r() < 0.5 ? 'EOT-' + s : '', driver: r() < 0.5 ? 'P6 R' + s : null, forecast: r() < 0.5 ? day(260, 100) : null, dataDate: day(258, 30), runAt: 't' + s, core: 'c' });
  }
}

export function xlgRulesApplyGolden() {
  cases.length = 0;
  demoCases(); handCases(); seeded();
  return { cases };
}
