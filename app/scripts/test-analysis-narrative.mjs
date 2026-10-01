// F38 narrative + trace: slip attribution totals, exposure share, records, determinism, engine unchanged.
// Usage: node scripts/test-analysis-narrative.mjs
import * as E from '../src/engine/engine.js';
import { collectFindings, MODULES } from '../src/analysis/reports/collect.js';
import { createStore } from '../src/projects/store.js';
import { narrativeRecord, toNarrative, checkNarrative, citation, narrativeStore, NARRATIVE_KIND, LOCKED, narrativeBanners } from '../src/analysis/reports/narrativeStore.js';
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
ok(JSON.stringify(toNarrative(rec)) === JSON.stringify({ title: nar2.title, sections: nar2.sections.map(s => ({ label: s.label, lines: s.lines.map(l => ({ text: l.text, cite: l.cite, status: l.status })) })) }), 'record → narrative round-trips the text and citations');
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

console.log('T-60-09 persistence and issue lock');
const err = (fn) => { try { fn(); return ''; } catch (e) { return e.message; } };
ok(/reviewed before issue/.test(err(() => ns.issue())), 'a draft cannot be issued before review');
ns.review(rec, { by: 'enrico', at: '2026-09-29T11:00:00Z' });
const again = narrativeStore(sapi, cid).read();
ok(again.status === 'reviewed' && again.reviewedBy === 'enrico' && again.reviewedAt === '2026-09-29T11:00:00Z', 'reviewed state survives a reload of the store');
const other = await sapi.saveVersion(cid, { project: grown(), startDate: START });
ok(narrativeStore(sapi, other.id).read() === null && narrativeStore(sapi, cid).read().status === 'reviewed', 'per version: a new version starts without a narrative; the old one keeps its own');
ns.issue({ by: 'enrico', at: '2026-09-29T12:00:00Z' });
ok(ns.read().status === 'issued' && ns.read().issuedAt === '2026-09-29T12:00:00Z', 'issued with time and person');
ok([() => ns.save(rec), () => ns.review(rec), () => ns.discard(rec), () => ns.remove(), () => ns.issue()].every(fn => err(fn) === LOCKED), 'issued narrative is locked: save, review, discard, remove and re-issue refused');
ok(JSON.stringify(ns.read().findings) === JSON.stringify(rec.findings), 'issued text unchanged after the refused edits');
const ns2 = narrativeStore(sapi, other.id);
ns2.discard(rec); ok(ns2.read().status === 'discarded', 'discard is kept per version'); ns2.remove(); ok(ns2.read() === null, 'draft again clears the discard');

console.log('T-60-05 findings collector');
const c0 = collectFindings(sapi, cid, { rev: meta.rev, startDate: START });
ok(c0.found.length === 0 && c0.missing.join() === MODULES.join(), 'nothing saved → every module listed as missing');
sapi.saveRecord(cid, 'risk-result', { id: 'pre', at: '2026-09-29T09:00:00Z', confidence: { iterations: 1000, seed: 7, rows: [{ p: { 50: 100, 80: 110, 90: 120 } }] } });
sapi.saveRecord(cid, 'halfstep-analysis', { v: 1, at: '2026-09-28T08:00:00Z', baseline: { label: 'Update 1' }, current: { label: 'Update 2' }, finish: { total: 5, progress: 2, revision: 3 } }, { carry: true });
sapi.saveRecord(cid, 'halfstep-analysis', { v: 1, at: '2026-09-29T08:00:00Z', baseline: { label: 'Update 1' }, current: { label: 'Update 2' }, finish: { total: 6, progress: 2, revision: 4 } }, { carry: true });
sapi.saveRecord(cid, 'tia-analysis', { name: 'TIA 1', at: '2026-09-29T07:00:00Z', events: ['E1', 'E2'], total: 4 });
const c1 = collectFindings(sapi, cid, { rev: meta.rev, startDate: START });
ok(c1.found.length === 3 && c1.missing.join() === 'Trend,Milestones,Cleanse,EoT register,Benchmark', 'saved Monte Carlo, half-step and TIA results read; the other modules missing');
const hsl = c1.found.find(f => f.module === 'Half-step');
ok(/\+6 wd, \+2 from progress and \+4 from revisions/.test(hsl.lines[0].text) && hsl.ranAt === '2026-09-29T08:00:00Z', 'the newest half-step run is the one read, with its run time');
ok(/P80 18\/10\/2024/.test(c1.found[0].lines[0].text) && c1.ranAt['Monte Carlo'] === '2026-09-29T09:00:00Z', 'Monte Carlo P-dates from the saved run, dated');
const n0 = narrative(p2, meta, F, null, c1);
ok(n0.sections[2].lines.some(l => l.cite === 'Monte Carlo · Update 2') && !n0.sections[2].lines.some(l => l.cite === 'Risk · not run'), 'saved run replaces "simulation not run" in the narrative');
ok(n0.sections[1].lines.some(l => /^TIA 1: 2 delay events add \+4 wd/.test(l.text)), 'TIA finding lands in Progress and slip');
ok(!narrative(p2, meta, F, s1, c1).sections[2].lines.some(l => /^Monte Carlo/.test(l.cite)), 'a live simulation wins over the saved run');

console.log('T-60-03 review, issue and stale-source banners');
const kinds = (x) => x.map(b => b.kind).join();
ok(kinds(narrativeBanners(null)) === 'review' && kinds(narrativeBanners({ ...rec, status: 'draft' })) === 'review', 'a draft (saved or not) shows the review banner');
ok(kinds(narrativeBanners({ ...rec, status: 'discarded' })) === '', 'a discarded draft shows none');
const rv = { ...rec, status: 'reviewed', reviewedAt: '2026-09-29T11:00:00Z' };
ok(kinds(narrativeBanners(rv, { ranAt: { 'Monte Carlo': '2026-09-29T09:00:00Z' }, live: toNarrative(rv) })) === '', 'reviewed, sources older, text unchanged → no banner');
const st1 = narrativeBanners(rv, { ranAt: { 'Monte Carlo': '2026-09-29T13:00:00Z', TIA: '2026-09-29T07:00:00Z' } });
ok(kinds(st1) === 'stale' && st1[0].sources.join() === 'Monte Carlo', 'a module re-run after review → stale banner naming it');
const liveChanged = { ...toNarrative(rv), sections: toNarrative(rv).sections.map((x, i) => (i ? x : { ...x, lines: [{ text: 'changed', cite: 'Quality · Update 2' }] })) };
ok(narrativeBanners(rv, { live: liveChanged })[0].sources.join() === 'schedule', 'live draft differs from the reviewed text → stale: the schedule');
const is1 = narrativeBanners({ ...rv, status: 'issued', issuedAt: '2026-09-29T12:00:00Z', issuedBy: 'enrico' }, { ranAt: { TIA: '2026-09-30T08:00:00Z' } });
ok(kinds(is1) === 'issued,stale' && is1[0].by === 'enrico', 'issued shows the issue banner, plus stale when a source moved on');

console.log('T-60-12 totals, determinism, engine unchanged');
{
  const cur = grown(), prev = base();
  const before = JSON.stringify(cur), prevBefore = JSON.stringify(prev);
  const c0 = E.solveCPM(cur);
  const sig = (c) => JSON.stringify({ m: c.makespan, crit: [...c.critical].sort(), ES: c.ES, EF: c.EF, TF: c.TF });
  const run = () => {
    const Fx = facts(E, cur, START, { project: prev, label: 'Update 1' });
    const n = narrative(cur, meta, Fx, s1, c1);
    const r = narrativeRecord(n, { cid: 'c9', rev: meta.rev, now: 'T', ranAt: c1.ranAt });
    return { Fx, n, r, rows: traced(cur, Fx, s1, cur.activities.length), tr: cur.activities.map(a => trace(cur, meta, Fx, s1, a.id)) };
  };
  const r1 = run(), r2 = run();
  ok(JSON.stringify(r1.n) === JSON.stringify(r2.n) && JSON.stringify(r1.r) === JSON.stringify(r2.r) && JSON.stringify(r1.tr) === JSON.stringify(r2.tr), 'deterministic: two runs give the same narrative, record and traces');
  ok(JSON.stringify(cur) === before && JSON.stringify(prev) === prevBefore, 'no activity edited: both revisions byte-identical after drafting');
  ok(sig(E.solveCPM(cur)) === sig(c0), 'engine unchanged: finish, critical path, ES/EF/TF identical after drafting');
  const A = r1.Fx.attr;
  ok(Object.values(A.byId).reduce((s, v) => s + v, 0) + A.logicWd + A.startWd + A.otherWd === r1.Fx.slipWd, 'totals: attributed days add up to the ' + r1.Fx.slipWd + ' wd slip');
  ok(Math.abs(r1.rows.reduce((s, x) => s + (x.share || 0), 0) - 1) < 1e-9, 'totals: exposure shares over all activities = 100%');
  ok(r1.tr.filter(t => r1.rows.some(x => x.id === t.id)).every(t => t.contribWd === r1.rows.find(x => x.id === t.id).contribWd && t.share === r1.rows.find(x => x.id === t.id).share), 'every trace matches its table row (days to slip, share)');
  const texts = r1.n.sections.flatMap(x => x.lines);
  ok(texts.every(l => l.cite && / · /.test(l.cite)), 'every sentence ends with a module · revision citation (' + texts.length + ')');
  const saved = narrativeStore(sapi, other.id); saved.save(r1.r);
  const back = toNarrative(narrativeStore(sapi, other.id).read());
  ok(JSON.stringify(back) === JSON.stringify({ title: r1.n.title, sections: r1.n.sections.map(x => ({ label: x.label, lines: x.lines.map(l => ({ text: l.text, cite: l.cite, status: l.status })) })) }), 'after a store reload the narrative reads back word for word');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
