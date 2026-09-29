// F38 narrative + trace: slip attribution totals, exposure share, records, determinism, engine unchanged.
// Usage: node scripts/test-analysis-narrative.mjs
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { narrativeRecord, toNarrative, checkNarrative, citation, narrativeStore, NARRATIVE_KIND } from '../src/analysis/reports/narrativeStore.js';
import { facts, traced, trace, narrative, slipAttribution, simFacts, exposureShare } from '../src/analysis/reports/pack.js';

let fails = 0;
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const START = '2024-07-01';
const meta = { name: 'Riv', rev: 'Update 2', dataDate: '15/10/2024 08:00', startDate: START };
const base = () => E.datasets.construction();
const grown = () => { const p = base(); p.activities = p.activities.map(a => (a.dur > 3 ? { ...a, dur: a.dur + 2 } : a)); return p; };

console.log('T-60-06 slip attribution');
const p2 = grown();
const F = facts(E, p2, START, { project: base(), label: 'Update 1' });
const A = F.attr;
const sum = Object.values(A.byId).reduce((s, v) => s + v, 0) + A.logicWd + A.startWd + A.otherWd;
ok(A && A.totalWd === F.slipWd && F.slipWd > 0, 'total attributed slip = project slip (' + F.slipWd + ' wd)');
ok(sum === A.totalWd, 'activities + logic + start + other add up to the total (' + sum + ')');
ok(A.chain.length > 1 && Object.keys(A.byId).every(id => A.chain.includes(id)), 'only driving-chain activities get days (' + A.chain.length + ' on chain)');
const one = base(); const bump = one.activities.find(a => a.id === A.chain[Math.floor(A.chain.length / 2)]);
const q = base(); q.activities = q.activities.map(a => (a.id === bump.id ? { ...a, dur: a.dur + 3 } : a));
const F1 = facts(E, q, START, { project: base(), label: 'Update 1' });
ok(F1.attr.byId[bump.id] === 3 && Object.keys(F1.attr.byId).length === 1 && F1.slipWd === 3, 'one activity 3 wd longer on the driving path gets all 3 wd');
const F0 = facts(E, base(), START, { project: base(), label: 'Update 1' });
ok(F0.slipWd === 0 && Object.keys(F0.attr.byId).length === 0, 'no change → nothing attributed');
ok(facts(E, p2, START, null).attr === null, 'no earlier update → no attribution');
const t = trace(p2, meta, F, null, bump.id);
const row = traced(p2, F, null, p2.activities.length).find(r => r.id === bump.id);
ok(t.contribWd === F.attr.byId[bump.id] && row.contribWd === t.contribWd, 'trace and table show the same days to slip for ' + bump.id);
const nar = narrative(p2, meta, F, null);
const attrLine = nar.sections[1].lines.find(l => /^Slip attribution/.test(l.cite));
ok(attrLine && Object.entries(F.attr.byId).filter(([, v]) => v > 0).slice(0, 1).every(([id, v]) => attrLine.text.includes(`${id} added +${v} wd`)), 'narrative names the drivers with the same days, cited to Slip attribution');
ok(typeof slipAttribution === 'function', 'slipAttribution exported for the collector');

console.log('T-60-07 exposure share');
const run = (extra) => simFacts({ ok: true, finish: [[100, 110, 120, 130, 140]], crit: { A25: 0.8, A29: 0.4 }, iterations: 5, seed: 42, ...extra }, START);
const s0 = run({});
const e0 = exposureShare(s0);
ok(e0.basis === 'Monte Carlo' && Math.abs(e0.of('A25') - 0.8 / 1.2) < 1e-9 && e0.of('A1') === 0, 'no cost: share = criticality share (A25 ' + Math.round(e0.of('A25') * 100) + '%)');
const s1 = run({ hasCost: true, durStats: [{ id: 'A25', costCorr: 0.2 }, { id: 'A29', costCorr: 0.6 }, { id: 'A3', costCorr: -0.4 }] });
const e1 = exposureShare(s1);
ok(e1.basis === 'Monte Carlo + cost' && Math.abs(e1.of('A29') - (0.4 / 1.2 + 0.75) / 2) < 1e-9 && e1.of('A3') === 0, 'with cost: criticality and cost shares averaged, negative correlation ignored');
const all = p2.activities.reduce((s, a) => s + (e1.of(a.id) || 0), 0);
ok(Math.abs(all - 1) < 1e-9, 'shares over all activities sum to 100%');
ok(exposureShare(null) === null, 'no simulation → no share (shown "not run")');
const nr = narrative(p2, meta, F, s1).sections[2].lines.find(l => /^Exposure/.test(l.cite));
const tA29 = trace(p2, meta, F, s1, 'A29');
ok(nr && nr.text.includes('A29 carries ' + Math.round(tA29.share * 100) + '%') && /Monte Carlo \+ cost/.test(nr.cite), 'narrative exposure line matches the trace share (' + Math.round(tA29.share * 100) + '%)');

console.log('T-60-04 narrative record schema');
const cit = citation('Slip attribution · Update 1→2', '2026-09-29T10:00:00Z');
ok(cit.module === 'Slip attribution' && cit.rev === 'Update 1→2' && cit.ranAt === '2026-09-29T10:00:00Z', 'citation: module, revision, time it ran');
const nar2 = narrative(p2, meta, F, s1);
const rec = narrativeRecord(nar2, { cid: 'c1', rev: meta.rev, now: '2026-09-29T10:05:00Z', ranAt: { Risk: '2026-09-29T09:00:00Z' } });
ok(checkNarrative(rec) === null && rec.status === 'draft' && rec.findings.length === nar2.sections.reduce((s, x) => s + x.lines.length, 0), 'record: draft, one finding per cited sentence (' + rec.findings.length + ')');
ok(rec.findings.every(f => f.citation.module && f.citation.rev) && rec.findings.find(f => f.citation.module === 'Risk').citation.ranAt === '2026-09-29T09:00:00Z', 'every finding carries its citation; ran-at time from the collector');
ok(rec.findings.some(f => f.activityIds.includes('A29')), 'activity IDs picked out of the finding text');
ok(JSON.stringify(toNarrative(rec)) === JSON.stringify({ title: nar2.title, sections: nar2.sections.map(s => ({ label: s.label, lines: s.lines.map(l => ({ text: l.text, cite: l.cite })) })) }), 'record → narrative round-trips the text and citations');
ok(/no citation/.test(checkNarrative({ ...rec, findings: [{ ...rec.findings[0], citation: { module: '' } }] })) && /status/.test(checkNarrative({ ...rec, status: 'final' })), 'uncited finding and unknown status are refused');
const sapi = createStore({ E, storage: mem() });
const sp = await sapi.createProject({ project: base(), name: 'Riv', startDate: START });
const cid = sp.cutoffs[0].id;
const ns = narrativeStore(sapi, cid);
ok(ns.read() === null, 'no narrative saved yet → null');
ns.save(rec);
ok(JSON.stringify(narrativeStore(sapi, cid).read().findings) === JSON.stringify(rec.findings) && sapi.loadRecords(cid, NARRATIVE_KIND).length === 1, 'saved in the local store per version, one row');
let threw = ''; try { ns.save({ ...rec, rev: '' }); } catch (e) { threw = e.message; }
ok(/Narrative not saved/.test(threw), 'a malformed record is not saved');

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
