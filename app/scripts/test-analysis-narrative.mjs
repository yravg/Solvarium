// F38 narrative + trace: slip attribution totals, exposure share, records, determinism, engine unchanged.
// Usage: node scripts/test-analysis-narrative.mjs
import * as E from '../src/engine/engine.js';
import { collectFindings, MODULES } from '../src/analysis/reports/collect.js';
import { createStore } from '../src/projects/store.js';
import { narrativeRecord, toNarrative, checkNarrative, citation, narrativeStore, NARRATIVE_KIND, LOCKED, narrativeBanners } from '../src/analysis/reports/narrativeStore.js';
import { facts, traced, trace, narrative, slipAttribution, simFacts, exposureShare, baselineLines, execHtml, stamp } from '../src/analysis/reports/pack.js';
import { ldContext, ldShareOf, ldTotal, LD_BASIS } from '../src/analysis/reports/ldShare.js';
import { emptyInputs } from '../src/analysis/timecost/costs.js';
import { entryOf } from '../src/analysis/quality/benchmark.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { milestoneGrid } from '../src/analysis/forensics/history.js';
import { applyRewrite } from '../src/analysis/reports/rewrite.js';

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


console.log('US-ST01 LD share per activity');
{
  const prev = { project: base(), label: 'Update 1' };
  const reg = { governing: 'MS1', milestones: [{ id: 'MS1', name: 'Handover', act: '', contract: '2024-12-02', ld: 'LD', claims: [{ ev: 'E1', claimed: 5, awarded: 3 }, { ev: 'E2', claimed: 2, awarded: null }] }] };
  const inp = (patch = {}) => { const i = emptyInputs(); i.contract = [{ id: 'MS1', name: 'Handover', main: true, contractDate: '2024-12-02', ldDate: '2024-12-09' }]; i.money.ldRate = 5000; i.ldRefs = { MS1: { exhibit: 'C', clause: '12.3', page: '45' } }; return Object.assign(i, patch); };
  const ld = ldContext({ inputs: inp(), reg });
  ok(ld.rate === 5000 && ld.status === 'referenced' && !ld.placeholder && ld.milestone.id === 'MS1' && ld.ref === 'C · cl. 12.3 · p. 45', 'rate from Project setup, milestone from the EoT register through contractSelector, with its contract reference');
  ok(ldContext({ inputs: inp({ demo: true }), reg }).placeholder === true && ldContext({ inputs: inp({ demo: true }), reg }).status === 'placeholder', 'a demo rate stays labelled a placeholder');
  ok(ldContext({ inputs: inp({ ldRefs: {} }), reg }).status === 'draft' && ldContext({ inputs: inp({ ldRefs: {} }), reg }).rate === null, 'a rate without exhibit, clause and page is a draft: left out, not used');
  ok(ldContext({ inputs: emptyInputs(), reg }).status === 'none' && /No LD rate/.test(ldContext({ inputs: emptyInputs(), reg: null }).text), 'no rate set → none, said in words');
  ok(ldContext({ inputs: inp(), reg, rates: [{ id: 'ldRate:MS1', confirmed: null }] }).placeholder === true && ldContext({ inputs: inp(), reg, rates: [{ id: 'ldRate:MS1', confirmed: { by: 'cm', at: '2026-09-30' } }] }).status === 'confirmed', 'the rate store\'s confirmation decides placeholder or confirmed');
  const frozenReg = JSON.stringify(reg), frozenInp = JSON.stringify(inp());
  const F2 = facts(E, p2, START, prev, { ld });
  const rows = traced(p2, F2, null, p2.activities.length), withDays = rows.filter(r => r.contribWd > 0);
  ok(withDays.length > 0 && withDays.every(r => r.ld === r.contribWd * 5000) && rows.filter(r => !(r.contribWd > 0)).every(r => r.ld === 0 || r.ld === null), 'LD share = days added to the slip × the LD rate (' + withDays.map(r => r.id + ' ' + r.ld).join(', ') + ')');
  const tr0 = trace(p2, meta, F2, null, withDays[0].id);
  ok(tr0.ld === withDays[0].ld && tr0.ldInfo.rate === 5000 && tr0.ldBasis === LD_BASIS && tr0.lines.length === 3 && tr0.share === null, 'the trace carries LD share and its basis; the three lines and the exposure share are still there');
  ok(ldTotal(rows.map(r => r.ld), { ...ld, cap: 10000 }) === 10000 && ldTotal(rows.map(r => r.ld), ld) === rows.reduce((a, r) => a + (r.ld || 0), 0) && ldShareOf(-3, ld) === 0 && ldShareOf(null, ld) === null && ldShareOf(2, { rate: null }) === null, 'total capped at the LD cap; recovered days count 0; no rate or no slip → null');
  const Fn = facts(E, p2, START, prev);
  ok(traced(p2, Fn, null, 3).every(r => r.ld === null), 'no LD context → no LD money, never 0');
  const sim = simFacts({ ok: true, finish: [[100, 110]], crit: { A25: 0.8 }, iterations: 2, seed: 1 }, START);
  const ex = traced(p2, F2, sim, p2.activities.length).find(r => r.id === 'A25');
  ok(ex.share != null && 'ld' in ex, 'the exposure share is kept beside the LD share');
  const html = execHtml(narrative(p2, meta, F2, null), traced(p2, F2, null), stamp(meta, { state: 'passed' }), null, null, { ld });
  ok(/<th>LD share<\/th><th>Exposure share<\/th>/.test(html) && /LD share = days added to the slip × LD rate per day · MS1 · LD rate 5000 per day/.test(html), 'executive summary table has the LD share and exposure share columns, with the rate basis');
  const phtml = execHtml(narrative(p2, meta, F2, null), traced(p2, F2, null), stamp(meta, { state: 'passed' }), null, null, { ld: ldContext({ inputs: inp({ demo: true }), reg }) });
  ok(/PLACEHOLDER rate, not for claims/.test(phtml), 'a placeholder rate is printed as one');
  ok(JSON.stringify(reg) === frozenReg && JSON.stringify(inp()) === frozenInp, 'read-only: the register and the setup inputs are untouched');
}

console.log('US-AI01 narrative: modules, status, milestone shifts, baseline, cleanse, EoT, benchmark');
{
  const st2 = createStore({ E, fetchText: async () => '' });
  const pr = await st2.createProject({ name: 'AI01', from_template: 'demo-riv' });
  const cid2 = pr.cutoffs[0].id;
  const cur = grown(), prevP = base();
  const Fc = facts(E, cur, START, { project: prevP, label: 'Update 1' });
  // benchmark: no set → "No benchmark set is loaded"; thin set → says so; a set of 6 → quartile narrative from the module
  const sNow = scheduleOf(cur, Fc.cpm);
  const nb0 = narrative(cur, meta, Fc, null, collectFindings(st2, cid2, { rev: meta.rev, startDate: START }));
  ok(nb0.sections[3].lines.length === 1 && nb0.sections[3].lines[0].text === 'No benchmark set is loaded for this project.' && nb0.sections[3].lines[0].status === 'not run', 'no library → "No benchmark set is loaded", status not run');
  const mk = (n) => Array.from({ length: n }, (_, i) => { const p = base(); p.activities = p.activities.map((a, k) => (k % (i + 2) === 0 ? { ...a, dur: a.dur + i } : a)); return entryOf(scheduleOf(p, E.solveCPM(p)), { label: 'L' + i, rev: 'r' + i, sector: 'Industrial', contractor: 'Main contractor' }); });
  const c3 = collectFindings(st2, cid2, { rev: meta.rev, startDate: START, benchmark: { s: sNow, library: mk(3) } });
  ok(c3.bench.state === 'thin' && /holds 3 past schedules; at least 5/.test(narrative(cur, meta, Fc, null, c3).sections[3].lines[0].text), 'a set under 5 is named as too thin to position');
  const c6 = collectFindings(st2, cid2, { rev: meta.rev, startDate: START, benchmark: { s: sNow, library: mk(6) } });
  const nb6 = narrative(cur, meta, Fc, null, c6).sections[3];
  ok(c6.bench.state === 'run' && nb6.lines.every(l => l.cite === 'Benchmark · Update 2' && l.status === 'run') && /of 9 metrics sit in the bottom quartile|No metric sits in the bottom quartile/.test(nb6.lines[0].text) && !nb6.lines.some(l => /No benchmark set/.test(l.text)), 'a set of 6: the benchmark module\'s quartile narrative replaces the hard-coded line, cited Benchmark · Update 2 · run');
  ok(c6.status.Benchmark === 'run' && c3.status.Benchmark === 'not run' && !c6.missing.includes('Benchmark'), 'module status: run / not run');

  // milestone shifts from the history grid
  const revs = [{ key: 'a', label: 'Update 1', project: prevP, startDate: START }, { key: 'b', label: 'Update 2', project: cur, startDate: START }];
  const grid = milestoneGrid(revs, null, 0), moved = grid.rows.filter(r => r.delta);
  const cm = collectFindings(st2, cid2, { rev: meta.rev, startDate: START, revs });
  const ml = cm.found.find(f => f.module === 'Milestones');
  ok(grid.rows.length > 0 && moved.length > 0 && ml && ml.section === 'Progress and slip' && new RegExp(`^${moved.length} of ${grid.rows.length} milestones? moved since Update 1`).test(ml.lines[0].text) && moved.slice(0, 1).every(r => ml.lines[0].text.includes(r.id)) && ml.lines[0].cite === 'Milestones · Update 2', 'milestone-shift lines read the milestone history grid (' + ml.lines[0].text.slice(0, 80) + '…)');
  ok(collectFindings(st2, cid2, { rev: meta.rev, startDate: START, revs: [revs[0]] }).missing.includes('Milestones') && !collectFindings(st2, cid2, { rev: meta.rev, startDate: START, revs: [revs[0], { ...revs[0], key: 'c', label: 'Update 2' }] }).found.find(f => f.module === 'Milestones').lines[0].text.includes('moved since') === false, 'one revision: no milestone line; two identical revisions: "None of the n milestones moved"');

  // baseline deviation
  const noBl = baselineLines(cur, Fc, meta.rev);
  ok(noBl.length === 1 && noBl[0].cite === 'Baseline · not run' && /not measured/.test(noBl[0].text), 'no baseline dates → said, status not run');
  const withBl = grown(); const bcpm = E.solveCPM(base());
  withBl.activities = withBl.activities.map(a => ({ ...a, blStart: bcpm.ES[a.id], blFinish: bcpm.EF[a.id] }));
  const Fb = facts(E, withBl, START, { project: prevP, label: 'Update 1' });
  const bl = baselineLines(withBl, Fb, meta.rev);
  ok(bl.length === 2 && /wd later than the baseline finish/.test(bl[0].text) && /forecast to finish after their baseline/.test(bl[1].text) && bl.every(l => l.cite === 'Baseline · Update 2'), 'baseline deviation lines: finish variance and slipped activities');
  ok(narrative(withBl, meta, Fb, null, null).sections[1].lines.some(l => /^Baseline/.test(l.cite)) && /slip is not measured/.test(narrative(withBl, meta, facts(E, withBl, START, null), null, null).sections[1].lines.at(-1).text), 'baseline lines are part of Progress and slip; the "slip is not measured" line stays last');

  // cleanse
  st2.saveRecord(cid2, 'cleanse.proposal', { id: 'p1', status: 'accepted', source: { rev: 'Update 2' }, at: '2026-09-29T08:00:00Z' });
  st2.saveRecord(cid2, 'cleanse.proposal', { id: 'p2', status: 'rejected', source: { rev: 'Update 2' }, at: '2026-09-29T08:05:00Z' });
  st2.saveRecord(cid2, 'cleanse.proposal', { id: 'p3', status: 'pending', source: { rev: 'Update 2' } });
  const cc = collectFindings(st2, cid2, { rev: meta.rev, startDate: START }), cl = cc.found.find(f => f.module === 'Cleanse');
  ok(cl && cl.section === 'Quality' && /proposed 3 repairs: 1 accepted, 1 rejected, 1 still open/.test(cl.lines[0].text) && cl.status === 'run' && cc.ranAt.Cleanse === '2026-09-29T08:05:00Z', 'cleanse findings: counts by decision, dated, in Quality');
  ok(collectFindings(st2, cid2, { rev: 'Update 3', startDate: START }).found.find(f => f.module === 'Cleanse').status === 'stale', 'a cleanse run on another revision is stale');

  // EoT and LD
  const reg = { governing: 'MS1', milestones: [{ id: 'MS1', name: 'Handover', act: '', contract: '2024-12-02', ld: 'LD', claims: [{ ev: 'E1', claimed: 5, awarded: 3 }, { ev: 'E2', claimed: 2, awarded: null }] }] };
  const ld = { milestone: { id: 'MS1' }, rate: 5000, placeholder: true, text: 'x' };
  const ce = collectFindings(st2, cid2, { rev: meta.rev, startDate: START, eot: reg, ld }), eo = ce.found.find(f => f.module === 'EoT register');
  ok(eo && /1 milestone: 3 wd awarded of 7 wd claimed, 1 claim pending and 0 excluded/.test(eo.lines[0].text) && /MS1 Handover has contract date 02\/12\/2024 and LD date 05\/12\/2024/.test(eo.lines[1].text) && /LD rate for MS1 is 5000 per day \(placeholder rate, not confirmed\)/.test(eo.lines[2].text), 'EoT / LD findings: awards, contract and LD dates, and a placeholder rate said to be one');

  // stale modules and the status on every cited line
  st2.saveRecord(cid2, 'risk-result', { id: 'pre', at: '2026-09-29T09:00:00Z', stamp: { rev: 'Update 1' }, confidence: { iterations: 1000, seed: 7, rows: [{ p: { 10: 90, 50: 100, 80: 110, 90: 120 } }] } });
  const cs = collectFindings(st2, cid2, { rev: meta.rev, startDate: START }), mcF = cs.found.find(f => f.module === 'Monte Carlo');
  ok(mcF.status === 'stale' && cs.status['Monte Carlo'] === 'stale' && /P10 \d\d\/\d\d\/2024, P50/.test(mcF.lines[0].text) && mcF.lines[0].cite === 'Monte Carlo · Update 2' && mcF.lines[0].status === 'stale', 'a saved run made on another revision is stale: P10 included, cite unchanged, status stale');
  const nn = narrative(cur, meta, Fc, null, collectFindings(st2, cid2, { rev: meta.rev, startDate: START, eot: reg, ld, benchmark: { s: sNow, library: mk(6) }, revs }));
  const all = nn.sections.flatMap(x => x.lines);
  ok(all.every(l => l.cite && / · /.test(l.cite) && ['run', 'stale', 'not run'].includes(l.status)), `every one of ${all.length} lines carries module · revision and a status: ` + [...new Set(all.map(l => l.status))].join(' / '));
  const html = execHtml(nn, traced(cur, Fc, null), stamp(meta, { state: 'passed' }), null, null, {});
  ok(/<span class="cite">Quality · Update 2 · run<\/span>/.test(html) && /<span class="cite">Monte Carlo · Update 2 · stale<\/span>/.test(html) && /<span class="cite">Baseline · not run<\/span>/.test(html) && !/not run · not run/.test(html), 'the printed chip is module · revision · status (run, stale or not run)');
  // wording-only rewrite keeps the status and refuses a changed figure
  const nr = applyRewrite(nn, JSON.stringify(all.map((l, i) => ({ id: 'f' + (i + 1), text: i === 0 ? 'Reworded. ' + l.text : l.text }))));
  ok(nr.nar.sections.flatMap(x => x.lines).every((l, i) => l.status === all[i].status && l.cite === all[i].cite) && nr.changed.length === 1, 'rewrite.js: wording only, status and cite untouched');
  const rec = narrativeRecord(nn, { cid: cid2, rev: meta.rev });
  ok(rec.findings.every(f => ['run', 'stale', 'not run'].includes(f.citation.status)) && toNarrative(rec).sections.flatMap(x => x.lines).every((l, i) => l.status === all[i].status), 'the narrative record stores each citation\'s status and reads it back');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
