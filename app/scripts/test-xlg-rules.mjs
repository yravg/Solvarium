// XLG-187..195, 204, 205 add-in standards as Rules (src/analysis/xlg/rulesStd.js) on the synthetic library (rulesDemo.js): package and section
// counts, inheritance 41 + 15 + 8, validation 53 / 10 / 1, test vectors TV-1..6 and the ADJ-04 edit, version diff inputs, sharing file
// round trip, tenant storage, rights, overrides of the client pack. Every expected number is hand-computed from the boards (66, 67, 70).
import * as S from '../src/analysis/xlg/rulesStd.js';
import { LIBRARY, PFCC_STD, PFCC_STD_13, COMPANY, CLIENT, REPORT_STD, DSV_STD, HLV_STD, PLV_STD, PFDD_STD } from '../src/analysis/xlg/rulesDemo.js';
import { cdFromNtp } from '../src/analysis/xlg/cdRules.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const freeze = (o) => { if (o && typeof o === 'object') { Object.freeze(o); Object.values(o).forEach(freeze); } return o; };
freeze(LIBRARY);

// --- XLG-187 package: owner, effective date, sources, sections with their counts
const eff = S.effectiveRules(LIBRARY, PFCC_STD);
ok(PFCC_STD.owner === 'Operator B' && PFCC_STD.level === 'project' && PFCC_STD.effective === '2026-09-10', 'PFCC Contract 1.2.0: owner Operator B, project level, effective 10 Sep 2026');
ok(PFCC_STD.sources.length === 3, 'PFCC Contract lists 3 sources (CD book R1, CO-38, INS-12)');
const sc = S.sectionCounts(eff.rules);
ok(eq(sc, { cd: 7, adj: 9, kd: 13, sub: 9, chk: 14, eng: 6, risk: 4, rpt: 2 }), `8 sections: CD 7, adjustments 9, key dates 13, submissions 9, checks 14, engine 6, risk + LD 4, reports 2 (${JSON.stringify(sc)})`);
ok(Object.values(sc).filter(Boolean).length === 8, 'every one of the 8 sections holds rules');

// --- XLG-188 inheritance: 64 = 41 inherited + 15 overridden + 8 own; a company change reaches only the inherited ones
ok(eq(eff.counts, { inherited: 41, overridden: 15, own: 8, total: 64 }), `PFCC: 64 rules = 41 + 15 + 8 (${JSON.stringify(eff.counts)})`);
ok(eq(eff.chain.map((c) => c.name + ' ' + c.version), ['Contractor A Engineering 3.1.0', 'Operator B Client 2.0.0', 'PFCC Contract 1.2.0']), 'chain company > client > project');
const crit = eff.rules.find((r) => r.id === 'ENG-04');
ok(crit.origin === 'overridden' && crit.value === 'longest path' && crit.replaces.value === 'total float ≤ 0' && crit.replaces.name === 'Contractor A Engineering', 'ENG-04 override names the company value it replaces (total float ≤ 0)');
const cd5 = eff.rules.find((r) => r.id === 'CD-05');
ok(cd5.origin === 'overridden' && cd5.value === 15 && cd5.replaces.value === 10, 'CD-05 15 d at project level wins over the company 10 d');
ok(eff.rules.find((r) => r.id === 'CD-01').origin === 'own', 'CD-01 (14 m Phase E) is own to PFCC');
// change every company rule: only the 41 inherited rules move
let moved = 0, wrong = 0;
for (const r of COMPANY.rules) {
  const bumped = { ...COMPANY, rules: COMPANY.rules.map((x) => (x.id === r.id ? { ...x, value: typeof x.value === 'number' ? x.value + 1 : x.value + '*' } : x)) };
  const lib = LIBRARY.map((s) => (s === COMPANY ? bumped : s));
  const after = S.effectiveRules(lib, PFCC_STD).rules.find((x) => x.id === r.id), before = eff.rules.find((x) => x.id === r.id);
  if (after.value !== before.value) { moved++; if (before.origin !== 'inherited') wrong++; }
}
ok(moved === 41 && wrong === 0, `changing each company rule moves exactly the 41 inherited ones (${moved}, ${wrong} not inherited)`);
ok(throws(() => S.effectiveRules(LIBRARY, { ...PFCC_STD, parent: { id: 'opb-client', version: '9.9.9' } }), /not in the library/), 'a missing parent version throws');

// --- XLG-189 versions: 1.3.0 is newer, 3 rules differ (inputs of the upgrade diff, rulesApply covers the CDs and checks)
ok(S.newerOf(LIBRARY, 'pfcc-contract', '1.2.0').version === '1.3.0', '1.3.0 is the newer PFCC version (1.1.0 superseded is not offered)');
ok(S.semverCmp('0.9.0-draft', '0.9.0') < 0 && S.semverCmp('1.10.0', '1.9.0') > 0, 'semver order: pre-release below release, 1.10 above 1.9');
const r13 = S.effectiveRules(LIBRARY, PFCC_STD_13).rules, byId = (rs) => new Map(rs.map(({ origin, from, fromVersion, replaces, ...r }) => [r.id, JSON.stringify(r)]));
const a = byId(eff.rules), b = byId(r13), changed = [...b.keys()].filter((k) => a.get(k) !== b.get(k));
ok(eq(changed.sort(), ['ADJ-01', 'ADJ-03', 'CHK-01']), `1.3.0 changes 3 rules: ADJ-01, ADJ-03, CHK-01 (${changed})`);
ok(S.validate(r13).draft === 9, '1.3.0 has 9 draft rules (CHK-01 confirmed)');
const t13 = S.runTests(r13, PFCC_STD_13.tests);
ok(t13.length === 7 && t13.every((t) => t.pass), `1.3.0 vectors 7 / 7 pass (TV-7 9.4 km = ${t13[6].got} d)`);

// --- XLG-191 Rules sheet: one typed row per rule, counts match the library
ok(eff.rules.every((r) => r.id && r.section && r.label && r.unit !== undefined && 'clause' in r), 'every rule row has ID, section, label, value, unit, clause');
ok(eff.rules.length === eff.counts.total && Object.values(sc).reduce((s, n) => s + n, 0) === 64, 'Rules sheet counts = library counts (64)');

// --- XLG-192 CD rules: EDATE month-end clamp, CD-05 per further platform
const tests = S.runTests(eff.rules, [...COMPANY.tests, ...CLIENT.tests, ...PFCC_STD.tests]);
ok(tests.find((t) => t.id === 'TV-4').got === '2026-02-28', '31 Dec 2024 + 14 m (CD-01) = 28 Feb 2026');
ok(eq(S.monthsOf(eff.rules), { E: 14, F: 19 }), 'base months Phase E 14, Phase F 19');
const cat15 = S.catalogueOf(eff.rules), rules10 = eff.rules.map((r) => (r.id === 'CD-05' ? { ...r, value: 10 } : r)), cat10 = S.catalogueOf(rules10);
ok(cat15.O.days === 15 && cat10.O.days === 10, 'CD-05 feeds the further-platform term O (15 d, 10 d after the edit)');
const ntp = (n) => ({ effective: '2025-02-26', months: 14, first: [{ code: 'P', qty: 5 }], further: Array.from({ length: n - 1 }, () => ({ code: 'O', qty: 1 })) });
const moves = [2, 4, 6].map((n) => [n, cdFromNtp(ntp(n), cat15).cd2, cdFromNtp(ntp(n), cat10).cd2]);
const dd = (x, y) => Math.round((Date.parse(x) - Date.parse(y)) / 864e5);
ok(moves.every(([n, c15, c10]) => dd(c15, c10) === 5 * (n - 1)), `CD-05 15 -> 10 d moves CD2 by 5 x (n - 1): ${moves.map(([n, c15, c10]) => `${n} platforms ${dd(c15, c10)} d`).join(', ')}`);
const adj3 = eff.rules.find((r) => r.id === 'ADJ-03');
ok(S.catalogueOf(eff.rules).R.days === 14 && S.catalogueOf(eff.rules, { reading: 'Contractor A' }).R.days === 21 && adj3.readings.length === 2, 'ADJ-03 two readings: Operator B 14 d (default), Contractor A 21 d');
ok(S.kmQty(eff.rules, 9.4) === 2 && S.kmQty(r13, 9.4) === 3 && S.kmQty(r13, 7) === 0, 'ADJ-01: 9.4 km = 2 d rounded (1.2.0), 3 d rounded up (1.3.0)');
ok(throws(() => S.kmQty([], 9), /unknown rule/), 'kmQty without ADJ-01 throws');

// --- XLG-193 checks: CHK-02 names its scheme; a check without a clause is draft
const chk2 = eff.rules.find((r) => r.id === 'CHK-02');
ok(chk2.value === 'Operator B DWTS 2026' && chk2.replaces.value === 'Contractor A default', 'CHK-02 names scheme Operator B DWTS 2026 (overrides Contractor A default)');
ok(S.ruleState({ ...chk2, clause: '' }).state === 'draft', 'a check without a clause is draft');
ok(S.ruleState(eff.rules.find((r) => r.id === 'CHK-01')).state === 'draft', 'CHK-01 (clause of another package) is draft');
ok(S.ruleState({ ...chk2, value: 14, range: [6, 'x'] }).reason === '14 not one of 6, x', 'a range with a text bound is a list of options');

// --- XLG-194 validation: 53 confirmed, 10 draft, 1 out of range (SUB-02 600 d) blocks save
const v = S.validate(eff.rules);
ok(v.confirmed === 53 && v.draft === 10 && v.out === 1 && v.blocked, `validation 53 / 10 / 1, save blocked (${v.confirmed} / ${v.draft} / ${v.out})`);
ok(v.rows.find((r) => r.id === 'SUB-02').state === 'out' && /600 outside 1-120/.test(v.rows.find((r) => r.id === 'SUB-02').reason), 'SUB-02 = 600 d is out of range 1-120');
ok(v.rows.find((r) => r.id === 'LD-02').state === 'draft', 'LD-02 cap is draft (no cap clause)');
ok(!S.canSave(LIBRARY, PFCC_STD).ok && eq(S.canSave(LIBRARY, PFCC_STD).out, ['SUB-02']), 'canSave refuses with SUB-02 out of range');
const fixedSub = S.editRule(LIBRARY, PFCC_STD, 'SUB-02', { value: 60 }, 'planning lead');
ok(fixedSub.ok && S.canSave(LIBRARY.map((s) => (s === PFCC_STD ? fixedSub.std : s)), fixedSub.std).ok, 'SUB-02 back to 60 d: save allowed');
ok(throws(() => S.ruleState({ id: 'bad id', section: 'cd', value: 1 }), /not a rule id/) && throws(() => S.ruleState({ id: 'CD-99', section: 'nope', value: 1 }), /unknown section/), 'malformed rules throw');

// --- XLG-195 test vectors: TV-1..6 pass; ADJ-04 = 6 d fails TV-1 (20 May -> 19 May) and keeps the rule draft
const own = tests.filter((t) => /^TV-\d$/.test(t.id));
ok(own.length === 6 && own.every((t) => t.pass), `TV-1..6 pass (${own.map((t) => t.id + ' ' + JSON.stringify(t.got)).join('; ')})`);
ok(eq(tests.find((t) => t.id === 'TV-1').got, { cd1: '2025-05-20' }) && eq(tests.find((t) => t.id === 'TV-6').got, { cd2: '2026-07-31' }), 'TV-1 CD1 20 May 2025, TV-6 NTP#5 CD2 31 Jul 2026');
const e4 = S.editRule(LIBRARY, PFCC_STD, 'ADJ-04', { value: 6 }, 'planning lead');
const tv1 = e4.tests.find((t) => t.id === 'TV-1');
ok(e4.ok && !tv1.pass && tv1.got.cd1 === '2025-05-19', `ADJ-04 6 d: TV-1 fails, 20 May becomes ${tv1.got.cd1}`);
ok(/TV-1/.test(e4.rule.draft) && S.ruleState(e4.rule).state === 'draft', `the edited ADJ-04 stays draft (${e4.rule.draft})`);
ok(S.canSave(LIBRARY.map((s) => (s === PFCC_STD ? e4.std : s)), e4.std).failing.includes('TV-1'), 'canSave lists TV-1 failing');
const back = S.editRule(LIBRARY.map((s) => (s === PFCC_STD ? e4.std : s)), e4.std, 'ADJ-04', { value: 7 }, 'planning lead');
ok(back.ok && !back.rule.draft && back.tests.every((t) => t.pass), 'ADJ-04 back to 7 d: every vector passes and the draft mark goes');

// --- XLG-190 sharing, storage, rights
const file = JSON.parse(JSON.stringify(S.toSolstd(LIBRARY, PFCC_STD)));
const copy = S.fromSolstd(file, 'Contractor B', 'their planner');
const strip = (rs) => rs.map(({ origin, from, fromVersion, replaces, ...r }) => r);
ok(eq(S.effectiveRules([copy], copy).rules.map(({ origin, from, fromVersion, replaces, ...r }) => r), strip(eff.rules)), 'the exported file re-imports with identical rules (64)');
ok(eq(S.runTests(S.effectiveRules([copy], copy).rules, copy.tests), tests), 'and identical test results');
ok(copy.tenant === 'Contractor B' && !copy.parent && copy.importedFrom.tenant === 'Contractor A', 'an import is a flat copy owned by the importing tenant, no link back');
ok(throws(() => S.fromSolstd({ format: 'x' }, 'T'), /not a Solvarium standard/) && throws(() => S.fromSolstd({ ...file, rules: [...file.rules, file.rules[0]] }, 'T'), /twice/), 'a foreign or doubled file is refused');
ok(throws(() => S.fromSolstd({ ...file, standard: { ...file.standard, name: 7 } }, 'T'), /without id or name/) && throws(() => S.fromSolstd({ ...file, standard: { ...file.standard, sources: 'x' } }, 'T'), /sources/) && throws(() => S.fromSolstd({ ...file, bindings: [null] }, 'T'), /not a binding or test/), 'an import with a text-less name, odd sources or a broken binding is refused');
const viewer = S.editRule(LIBRARY, PFCC_STD, 'CD-05', { value: 16 }, 'Operator B planning');
ok(!viewer.ok && /viewer/.test(viewer.error), 'a viewer cannot edit a rule');
const list = S.listFor(LIBRARY, 'Contractor A');
ok(list.rows.length === 11 && list.hidden === 2 && list.rows.every((s) => s.tenant !== 'Contractor C'), `tenant Contractor A sees 11 standards, 2 of another tenant hidden (${list.rows.length}, ${list.hidden})`);

// --- XLG-204 / 205 packs
const packs = [DSV_STD, HLV_STD, PLV_STD, REPORT_STD, PFCC_STD, PFDD_STD];
ok(packs.every((p) => S.effectiveRules(LIBRARY, p).rules.length > 0), 'each of the 6 packs opens in Rules');
ok(eq(packs.map((p) => p.tests.length), [9, 7, 6, 12, 6, 4]), 'pack tests: DSV 9, HLV 7, PLV 6, Report 12, PFCC 6, PFDD 4');
ok(packs.every((p) => S.runTests(S.effectiveRules(LIBRARY, p).rules, p.tests).every((t) => t.pass)), 'every pack vector passes');
const ov = S.overridesOf(LIBRARY, CLIENT);
ok(ov.length === 11 && ov.find((o) => o.id === 'RSK-02').parent.value === 50 && ov.find((o) => o.id === 'RSK-02').value === 80, `Operator B Client 2.0.0 lists its 11 overrides against Contractor A 3.1.0 (RSK-02 P50 -> P80)`);
const noRsk = S.removeOverride(CLIENT, 'RSK-02'), lib2 = LIBRARY.map((s) => (s === CLIENT ? noRsk : s));
ok(S.effectiveRules(lib2, PFCC_STD).rules.find((r) => r.id === 'RSK-02').value === 50, 'removing the RSK-02 override restores the company P50 on PFCC');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
