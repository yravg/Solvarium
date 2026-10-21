// RS-XLG.18 golden cases of the standards library core (analysis/xlg/rulesStd.js: semverCmp, effectiveRules, sectionCounts, ruleState,
// validate, kmQty) for engine-rs/golden/xlg-rules.json (gen-engine-golden.mjs). The synthetic library of rulesDemo.js, hand-made refusals
// (output { error }) and seeded synthetic chains (seed 1407). Invented names only, never client data.
import { semverCmp, effectiveRules, sectionCounts, ruleState, validate, kmQty, SECTIONS } from '../src/analysis/xlg/rulesStd.js';
import { LIBRARY, PFCC_STD } from '../src/analysis/xlg/rulesDemo.js';

function rng(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const ex = (f) => { try { return { out: f() }; } catch (e) { return { error: e.message }; } };
const effOut = (lib, std) => { const e = effectiveRules(lib, std); return { ...e, sections: sectionCounts(e.rules) }; };

function semverCases() {
  const list = [['1.2.0', '1.3.0'], ['1.3.0', '1.2.0'], ['1.2.0', '1.2.0'], ['1.2.0-rc.1', '1.2.0'], ['1.2.0', '1.2.0-rc.1'], ['1.2.0-a', '1.2.0-b'],
    ['10.0.0', '9.9.9'], ['0.0.1', '0.0.10'], ['1.2', '1.2.0'], ['1.2.0', 'v1.2.0'], ['1.2.0 ', '1.2.0'], ['1.2.0-', '1.2.0'], [1, '1.0.0'], [null, '1.0.0']];
  return list.map(([a, b], i) => ({ name: 'semver/' + i, input: { a, b }, ...ex(() => semverCmp(a, b)) }));
}

function effCases() {
  const cases = LIBRARY.map((std, i) => ({ name: 'eff/demo-' + std.id + '-' + std.version, input: { demo: true, std: i }, ...ex(() => effOut(LIBRARY, std)) }));
  const a = { id: 'x-a', name: 'A', version: '1.0.0', rules: [{ id: 'CD-01', section: 'cd', value: 1 }] };
  const b = { id: 'x-b', name: 'B', version: '1.0.0', parent: { id: 'x-a', version: '1.0.0' }, rules: [{ id: 'CD-01', section: 'cd', value: 2, replaces: 'kept' }, { id: 'RPT-1', section: 'rpt', value: 'x' }] };
  const c = { id: 'x-c', name: 'C', version: '1.0.0', parent: { id: 'x-b', version: '1.0.0' }, rules: [{ id: 'CD-01', section: 'cd', value: 3, origin: 'mine' }, { id: 'AA-1', section: 'zz', value: 0 }] };
  const loopA = { id: 'l-a', name: 'LA', version: '1.0.0', parent: { id: 'l-b', version: '1.0.0' }, rules: [] };
  const loopB = { id: 'l-b', name: 'LB', version: '1.0.0', parent: { id: 'l-a', version: '1.0.0' } };
  const hand = [
    ['three', [a, b, c], 2], ['no-rules', [{ id: 'x', name: 'X', version: '1.0.0' }], 0],
    ['missing-parent', [{ ...c, parent: { id: 'x-q', version: '2.0.0' } }], 0], ['cycle', [loopA, loopB], 0],
    ['no-value', [{ ...a, rules: [{ id: 'CD-01', section: 'cd' }] }, { ...b, rules: [{ id: 'CD-01', section: 'cd', value: 5 }] }], 1],
    ['own-id-order', [{ id: 'o', name: 'O', version: '1.0.0', rules: ['KD-10', 'KD-2', 'CD-9', 'CD-10', 'KD-02'].map((id) => ({ id, section: id.slice(0, 2).toLowerCase(), value: 1 })) }], 0],
  ];
  for (const [n, lib, k] of hand) cases.push({ name: 'eff/' + n, input: { lib, std: k }, ...ex(() => effOut(lib, lib[k])) });
  // seeded chains of 1-4 levels; ids from a small pool so overrides are common
  const r = rng(1407), int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)), pick = (x) => x[Math.floor(r() * x.length)];
  for (let s = 0; s < 25; s++) {
    const lib = [], n = int(1, 4);
    for (let l = 0; l < n; l++) {
      const rules = Array.from({ length: int(0, 6) }, () => { const sec = pick(SECTIONS); return { id: sec.toUpperCase() + '-' + int(1, 5), section: sec, value: r() < 0.5 ? int(0, 30) : 'v' + int(0, 3), clause: r() < 0.7 ? 's.' + int(1, 9) : '' }; });
      lib.push({ id: 's' + l, name: 'Std ' + l, version: '1.' + l + '.0', level: pick(['company', 'client', 'project']), ...(l ? { parent: { id: 's' + (l - 1), version: '1.' + (l - 1) + '.0' } } : {}), rules });
    }
    cases.push({ name: 'eff/seed-' + s, input: { lib, std: n - 1 }, ...ex(() => effOut(lib, lib[n - 1])) });
  }
  return cases;
}

function stateCases() {
  const ok = { id: 'CD-05', section: 'cd', value: 14, range: [6, 30], clause: 's.5' };
  const list = [ok, { ...ok, value: 31 }, { ...ok, value: 5.5 }, { ...ok, value: '14' }, { ...ok, range: [0.5, 2.25], value: 3 }, { ...ok, range: [6, 'x'] },
    { ...ok, value: 'on', range: ['on', 'off'] }, { ...ok, value: 'mid', range: ['on', 'off', null, 7] }, { ...ok, value: 7, range: ['on', 7] }, { ...ok, range: [] },
    { ...ok, range: null }, { ...ok, range: [14] }, { ...ok, draft: 'awaiting reply' }, { ...ok, draft: '' }, { ...ok, clause: '' }, { ...ok, clause: null },
    { ...ok, clause: 0 }, { ...ok, draft: true }, { ...ok, value: 99, draft: 'x' },
    { ...ok, id: 'cd-05' }, { ...ok, id: 'CDXYZ-1' }, { ...ok, id: 'CD-1234' }, { ...ok, id: 12 }, { section: 'cd', value: 1 }, { ...ok, id: null },
    { ...ok, section: 'xx' }, { id: 'CD-05', value: 1 }, { ...ok, value: null }, { ...ok, value: true }, { ...ok, range: 'a-b' }, null, 'CD-05', 7];
  const cases = list.map((rule, i) => ({ name: 'state/' + i, input: rule, ...ex(() => ruleState(rule)) }));
  const eff = effectiveRules(LIBRARY, PFCC_STD).rules;
  cases.push({ name: 'validate/pfcc', input: eff, ...ex(() => validate(eff)) });
  cases.push({ name: 'validate/empty', input: [], ...ex(() => validate([])) });
  cases.push({ name: 'validate/bad', input: [ok, { ...ok, section: 'q' }], ...ex(() => validate([ok, { ...ok, section: 'q' }])) });
  return cases;
}

function kmCases() {
  const up = [{ id: 'ADJ-01', section: 'adj', value: 1, round: 'up' }], near = [{ id: 'ADJ-01', section: 'adj', value: 1, round: 'nearest' }];
  const kms = [0, 7, 7.0000000001, 7.4, 7.5, 8, 12.4, 10.3, 19.5, 6.2, -3, 1e6];
  const cases = [];
  for (const [n, rules] of [['up', up], ['nearest', near], ['none', [{ id: 'ADJ-01', section: 'adj', value: 1 }]], ['missing', [{ id: 'ADJ-02', section: 'adj', value: 1 }]]])
    kms.forEach((km, i) => cases.push({ name: `km/${n}-${i}`, input: { rules, km }, ...ex(() => kmQty(rules, km)) }));
  return cases;
}

export function xlgRulesGolden() {
  return { demo: LIBRARY, semver: semverCases(), effective: effCases(), state: stateCases(), km: kmCases() }; // demo = the library of every { demo: true } case
}
