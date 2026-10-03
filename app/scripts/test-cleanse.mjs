// US-CL01 / US-DG01 schedule cleanse rules (WP9): contract milestones, candidate lists, lag limit, LOE tag, split edits,
// redundant and reverse proposals, identity + ISO change log, revision label, batched gains. Companion to the F19 section
// of test-analysis-quality.mjs (npm run test:cleanse); run with `npm run test:cleanse-rules`.
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import * as E from '../src/engine/engine.js';
import { RULES, LAG_WD, GAIN_CAP, proposeCleanse, applyProposals, resolveAll, resolveProposal, contractIdsOf, logCsv, identityOf, stamp, fmtStamp, revisionLabel, gainsOf, gainsBatch, gainKey, cleanseRecords, LOCAL_USER, sourceKey } from '../src/analysis/quality/cleanse.js';
import { runGuards } from '../src/analysis/quality/integrity.js';
import { presetScheme } from '../src/analysis/quality/metrics.js';
import { makeAnalysisContext } from '../src/analysis/context.js';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync, readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const cal = makeCalendar('wd5', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 800);
function mk(rows, extra = {}) {
  const P = s => (s ? s.split(',').map(t => { const m = /^(\w+)(?::(FS|SS|FF|SF))?([+-]\d+)?$/.exec(t.trim()); return { id: m[1], type: m[2] || 'FS', lag: m[3] ? +m[3] : 0 }; }) : []);
  return { key: 'custom', name: 't', calendars: { wd5: cal }, defaultCal: 'wd5', resources: [], horizon: 800, dataDate: 0,
    activities: rows.map(([id, dur, preds, x]) => ({ id, name: 'Act ' + id, dur, preds: P(preds), req: {}, cal: 'wd5', ...(x || {}) })), ...extra };
}
const run = (p, o = {}) => proposeCleanse(p, solveCPM(p), { startDate: '2024-06-03', ...o });
const of = (r, k) => r.props.filter(x => x.rule === k);

console.log('rules list and defaults');
ok(RULES.map(r => r.key).join() === 'open,leads,lags,hard,float,dur,redundant,reverse,neg' && LAG_WD === 5, 'seven PRD rules plus redundant and reverse logic; lag limit defaults to 5 wd');

console.log('rule 4 · contract milestones keep their constraints');
{
  // M1 contract (flag) · M2 contract (register) · M3 plain · M4 SO (option only) · Z finish
  const p = mk([['S', 0, ''], ['A', 5, 'S'], ['M1', 0, 'A', { cstr: { type: 'MSO', day: 20 }, contract: true }], ['M2', 0, 'A', { cstr: { type: 'MFO', day: 22 } }], ['M3', 0, 'A', { cstr: { type: 'MSO', day: 18 } }],
    ['M4', 2, 'A', { cstr: { type: 'SO', day: 19 } }], ['Z', 0, 'M1,M2,M3,M4']]);
  const reg = { milestones: [{ id: 'KM2', name: 'Key 2', act: 'M2', contract: '2024-07-10' }] };
  const ids = contractIdsOf(reg, p);
  ok(ids.has('M1') && ids.has('M2') && !ids.has('M3'), 'contract ids = register-linked activities plus the contract flag');
  const r = run(p, { contractIds: ids });
  ok(of(r, 'hard').map(x => x.change.id).join() === 'M3' && of(r, 'hard')[0].change.type === 'SNET', 'only the plain milestone gets MSO → SNET');
  const kept = r.excluded.filter(x => x.contract).map(x => x.id).sort().join();
  ok(kept === 'M1,M2' && r.excluded.every(x => x.why), 'both contract milestones are listed as excluded with a visible reason (' + r.excluded.map(x => x.id + ': ' + x.why).join(' | ') + ')');
  const r0 = run(p); // no ids passed: the flag alone still protects M1
  ok(!of(r0, 'hard').some(x => x.change.id === 'M1') && r0.excluded.some(x => x.id === 'M1' && x.contract), 'a contract-flagged activity is excluded even when the caller passes no ids');
  const all = applyProposals(p, r.props).project, m = new Map(all.activities.map(a => [a.id, a]));
  ok(m.get('M1').cstr.type === 'MSO' && m.get('M2').cstr.type === 'MFO' && m.get('M3').cstr.type === 'SNET', 'applying every proposal never removes a contract milestone constraint');
  ok(of(r, 'hard').every(x => x.change.type === 'SNET' || x.change.type === 'FNET'), 'default rule converts only MSO → SNET and MFO → FNET');
  ok(!of(r, 'hard').some(x => x.change.id === 'M4'), 'SO is not converted by default');
  const ro = run(p, { contractIds: ids, hardAll: true });
  ok(of(ro, 'hard').some(x => x.change.id === 'M4' && x.change.type === 'SNET') && !of(ro, 'hard').some(x => x.change.id === 'M1' || x.change.id === 'M2'), 'option hardAll also converts SO · FO · SOB · FOB, contract milestones still kept');
  const pf = mk([['S', 0, ''], ['A', 3, 'S'], ['Z', 0, 'A', { cstr: { type: 'FNLT', day: 2 } }]]);
  ok(run(pf, { hardAll: true }).excluded.some(x => x.id === 'Z' && /project finish/.test(x.why)) && of(run(pf, { hardAll: true }), 'hard').length === 0, 'the project finish target stays under the option too');
}

console.log('rule 1 · open ends offer a list of candidates');
{
  // S start · A,B chain · O open-ended middle task · C,D later work (D on O\'s WBS) · Z finish
  const w = (wbs, x = {}) => ({ wbs, ...x });
  const p = mk([['S', 0, ''], ['A', 4, 'S', w('X')], ['B', 4, 'A', w('X')], ['O', 3, 'A', w('X')], ['C', 3, 'B', w('Y')], ['D', 3, 'B', w('X')], ['E', 2, 'C,D', w('Y')], ['Z', 0, 'E']]);
  const r = run(p), o = of(r, 'open');
  ok(o.length === 1 && o[0].change.from === 'O' && o[0].candidates.length >= 3 && o[0].candidates.length <= 5, 'O gets one choose-one proposal with 3 to 5 candidates (' + (o[0] && o[0].candidates.map(c => c.id).join()) + ')');
  ok(o[0].candidates.some(c => c.id === 'Z') && o[0].candidates.every(c => c.change.op === 'link' && c.change.from === 'O'), 'the project finish is always among them');
  ok(!o[0].candidates.some(c => ['S', 'A', 'O'].includes(c.id)), 'never the activity itself or an ancestor (loop-safe)');
  const ids = o[0].candidates.map(c => c.id);
  ok(ids.indexOf('D') >= 0 && ids.indexOf('D') < ids.indexOf('C') || ids.indexOf('C') < 0, 'a candidate on the same WBS ranks ahead of one on another branch at the same date');
  // choose-one: every candidate applies cleanly and leaves the network loop-free
  for (const c of o[0].candidates) {
    const q = resolveProposal(o[0], { pick: c.id }), res = applyProposals(p, [q]);
    if (!(res.log.length === 1 && !runGuards(res.project).blocked && solveCPM(res.project).ok !== false)) { ok(false, 'candidate ' + c.id + ' applies without a loop'); }
  }
  ok(true, 'every candidate applies without a loop');
  const pk = resolveProposal(o[0], { pick: 'Z' });
  ok(pk.change.to === 'Z' && /link to Z/.test(pk.detail) && pk.id === o[0].id && pk.pick === 'Z', 'a pick swaps the change and detail but keeps the proposal id');
  const pin = mk([['S', 0, ''], ['A', 4, 'S'], ['B', 4, 'A'], ['N', 3, 'B'], ['Z', 0, 'B,N']]), sc = mk([['S', 0, ''], ['A', 4, 'S'], ['U', 3, ''], ['B', 4, 'A'], ['Z', 0, 'B']]);
  const rs = of(run(sc), 'open')[0];
  ok(rs && rs.change.to === 'U' && rs.candidates.every(c => c.change.to === 'U' && c.id !== 'Z') && rs.candidates.some(c => c.id === 'S'), 'no predecessor: candidate predecessors, the project start among them');
  ok(of(run(pin), 'open').length === 0, 'a clean network proposes nothing');
}

console.log('rule 3 · lag limit');
{
  const p = mk([['S', 0, ''], ['A', 3, 'S'], ['B', 3, 'A+5'], ['C', 3, 'B+6'], ['Z', 0, 'C']]);
  ok(of(run(p), 'lags').length === 1 && of(run(p), 'lags')[0].change.lag === 6, 'default: lag +5 stays, lag +6 (> 5 wd) becomes an explicit activity');
  ok(of(run(p, { lagWd: 4 }), 'lags').length === 2 && of(run(p, { lagWd: 9 }), 'lags').length === 0, 'lagWd option moves the limit');
}

console.log('rule 5 · high float and LOE candidates');
{
  // Long critical chain + supervision task with no resources and a lot of float; plain high-float task with resources
  const p = mk([['S', 0, ''], ['A', 60, 'S'], ['B', 60, 'A'], ['Z', 0, 'B'], ['SUP', 5, 'S', { name: 'Site supervision' }], ['T', 5, 'S', { name: 'Fit panels', req: { R1: 1 } }]], { resources: [{ id: 'R1', cap: 5 }] });
  const r = run(p, { floatWd: 20 }), f = of(r, 'float');
  const sup = f.find(x => x.change.from === 'SUP'), t = f.find(x => x.change.from === 'T');
  ok(sup && sup.loe && sup.tag === 'LOE candidate' && /LOE/.test(sup.detail), 'a supervision-type task with no resources is tagged an LOE candidate');
  ok(t && !t.loe && t.tag === 'high float', 'a resourced task stays a plain high-float flag');
  ok(sup.candidates.length >= 1 && sup.candidates[0].change.to === sup.change.to, 'high-float proposals carry their candidate successors');
}

console.log('rule 6 · split point and part names');
{
  const p = mk([['S', 0, ''], ['A', 3, 'S'], ['G', 60, 'A', { name: 'Skid' }], ['Z', 0, 'G']]);
  const pr = of(run(p), 'dur')[0];
  ok(pr.change.first === 30 && pr.change.nameA === 'Skid · fab' && pr.change.nameB === 'Skid · install' && /fab/.test(pr.detail), 'default: midpoint with fab / install part names');
  const e = resolveProposal(pr, { first: '20', nameA: ' Fabricate ', nameB: 'Install on site' });
  ok(e.change.first === 20 && e.change.nameA === 'Fabricate' && e.change.nameB === 'Install on site' && /20 wd/.test(e.detail) && /40 wd/.test(e.detail) && e.id === pr.id, 'edited split point and names reach the proposal');
  ok(resolveProposal(pr, { first: '0' }).change.first === 1 && resolveProposal(pr, { first: '999' }).change.first === 59 && resolveProposal(pr, { first: 'x' }).change.first === 30 && resolveProposal(pr, { nameA: '  ' }).change.nameA === 'Skid · fab', 'point clamped to 1…dur−1, blank or junk falls back to the default');
  const ap = applyProposals(p, [e]), m = new Map(ap.project.activities.map(a => [a.id, a]));
  ok(m.get('G').dur === 20 && m.get('G').name === 'Fabricate' && m.get('G-2').dur === 40 && m.get('G-2').name === 'Install on site' && m.get('Z').preds.some(x => x.id === 'G-2'), 'apply: two parts with the typed durations and names, successors follow the second part');
  ok(p.activities.find(a => a.id === 'G').dur === 60 && p.activities.find(a => a.id === 'G').name === 'Skid', 'source untouched');
}

console.log('US-DG01 · redundant relationships and reverse logic');
{
  const p = mk([['S', 0, ''], ['A', 3, 'S'], ['B', 3, 'A'], ['C', 3, 'B'], ['D', 3, 'C,A'], ['Z', 0, 'D']]);
  const r = run(p), rd = of(r, 'redundant');
  ok(rd.length === 1 && rd[0].change.op === 'unlink' && rd[0].change.from === 'A' && rd[0].change.to === 'D', 'A → D, implied by A → B → C → D, is proposed for removal');
  const b0 = solveCPM(p).makespan, ap = applyProposals(p, rd);
  ok(ap.project.activities.find(a => a.id === 'D').preds.map(x => x.id).join() === 'C' && solveCPM(ap.project).makespan === b0 && JSON.stringify(p.activities).includes('"A"'), 'removing it changes no date and leaves the source alone');
  ok(applyProposals(p, [...rd, ...rd]).skipped.length === 1, 'a proposal that no longer applies is skipped and named');
  // reverse: FS A → B, but B finished before A started (as built)
  const q = mk([['S', 0, '', { status: 'Complete', actStart: 0, actFinish: 0 }], ['A', 5, 'S', { status: 'Complete', actStart: 10, actFinish: 15 }], ['B', 5, 'S,A', { status: 'Complete', actStart: 2, actFinish: 8 }], ['Z', 0, 'B']], { dataDate: 20 });
  const rr = run(q), rv = of(rr, 'reverse');
  ok(rv.length === 1 && rv[0].candidates.length === 2 && rv[0].candidates.map(c => c.id).sort().join() === 'flip,ss' && rv[0].candidates[0].id === 'flip', 'reverse logic: choose between flipping the link (as-built order) and SS, flip first when B ended before A began');
  const fl = applyProposals(q, [rv[0]]), mm = new Map(fl.project.activities.map(a => [a.id, a]));
  ok(!mm.get('B').preds.some(x => x.id === 'A') && mm.get('A').preds.some(x => x.id === 'B') && !runGuards(fl.project).blocked, 'flip: link reversed, no loop');
  const ss = applyProposals(q, [resolveProposal(rv[0], { pick: 'ss' })]);
  ok(ss.project.activities.find(a => a.id === 'B').preds.find(x => x.id === 'A').type === 'SS', 'SS option keeps the direction with an overlap type');
  ok(JSON.stringify(q.activities.find(a => a.id === 'B').preds) === JSON.stringify([{ id: 'S', type: 'FS', lag: 0 }, { id: 'A', type: 'FS', lag: 0 }]), 'source untouched');
  // a flip that would close a loop through another predecessor is not offered
  const lp = mk([['S', 0, ''], ['A', 5, 'S', { status: 'Complete', actStart: 10, actFinish: 15 }], ['M', 2, 'A', { status: 'Complete', actStart: 15, actFinish: 16 }], ['B', 5, 'A,M', { status: 'Complete', actStart: 2, actFinish: 8 }], ['Z', 0, 'B']], { dataDate: 20 });
  ok(!of(run(lp), 'reverse').some(x => x.candidates.some(c => c.id === 'flip' && c.change.from === 'A' && c.change.to === 'B')), 'no flip candidate when it would close a loop');
  ok(of(run(p, { rules: new Set(['open']) }), 'redundant').length === 0, 'unticked rules do not run');
}

console.log('rule 7 · proposal-only, nothing is applied without a decision');
{
  const p = mk([['S', 0, ''], ['A', 3, 'S'], ['B', 3, 'A'], ['C', 3, 'B'], ['D', 3, 'C,A'], ['O', 2, 'S'], ['Z', 0, 'D']]);
  const before = JSON.stringify(p);
  const r = run(p);
  ok(r.props.length > 0 && JSON.stringify(p) === before, 'proposeCleanse never touches the project');
  ok(r.props.every(x => x.id && x.rule && x.change && x.detail), 'every proposal is a stable-id, per-row decision');
  const t = resolveAll(r.props, {});
  ok(t.length === r.props.length && t.every((x, i) => x === r.props[i]), 'no tweak → the proposals as proposed');
}

console.log('change log: identity, ISO time, before and after columns, revision label');
{
  ok(identityOf({ state: 'signed-in', me: { user: { id: 7, name: 'Ana Planner', email: 'a@x.io' } } }) === 'Ana Planner' && identityOf({ state: 'signed-in', me: { user: { email: 'a@x.io' } } }) === 'a@x.io', 'signed-in name, else email');
  ok(identityOf({ state: 'none', me: null }) === LOCAL_USER && identityOf(null) === 'local user' && identityOf({ state: 'signed-out' }) === 'local user', "no account → the labelled 'local user'");
  const s = stamp(new Date('2026-10-01T08:30:00Z'));
  ok(s === '2026-10-01T08:30:00.000Z' && /^\d{4}-\d\d-\d\dT/.test(stamp()), 'timestamps are ISO 8601 with the year');
  ok(/^\d\d\/\d\d\/2026 \d\d:\d\d$/.test(fmtStamp(s)) && fmtStamp('29/09 10:00') === '29/09 10:00' && fmtStamp('') === '', 'screen form dd/mm/yyyy hh:mm; a legacy stamp shows as stored');
  const csv = logCsv([{ rule: 'lag', ruleName: 'Lags', id: 'D-L', before: 'C → D FS+6', after: 'C → D-L (6 wd) → D', by: 'Ana "AP" Planner', at: s }, { rule: 'open', id: 'F', before: 'no link from S', after: 'S → F FS 0', at: '' }]).split('\n');
  ok(csv[0] === 'rule,activity,before,after,accepted_by,when' && csv[1] === '"Lags","D-L","C → D FS+6","C → D-L (6 wd) → D","Ana ""AP"" Planner","2026-10-01T08:30:00.000Z"', 'CSV: before and after in separate columns, accepted by, ISO when, quotes escaped');
  ok(csv[2].split('","')[4] === 'local user', 'a row with no identity says local user, never blank');
  const recs = cleanseRecords([{ id: 'p1', rule: 'lags', title: 't', detail: 'd', change: {}, pick: 'Z' }], { p1: { st: 'accepted', at: s, by: 'Ana' } }, [{ pid: 'p1', rule: 'lags', id: 'D-L', before: 'b', after: 'a' }], { rev: 'r' });
  ok(recs.log[0].by === 'Ana' && recs.log[0].at === s && recs.proposals[0].pick === 'Z' && recs.proposals[0].by === 'Ana', 'stored records keep who accepted, when and the chosen candidate');
  ok(revisionLabel('  REV08C ') === 'REV08C' && revisionLabel('') === null && revisionLabel('   ') === null && revisionLabel(null) === null && revisionLabel('a\nb\tc') === 'a b c' && revisionLabel('x'.repeat(80)).length === 40, 'revision label: trimmed, one line, 40 characters, blank → the store names it');
}

console.log('gains: first paint scored at once, the rest in batches');
{
  // 70 open-ended tasks → 70 proposals, more than GAIN_CAP
  const rows = [['S', 0, ''], ...Array.from({ length: 70 }, (_, i) => ['T' + i, 2, 'S']), ['Z', 0, 'T0']];
  const p = mk(rows), r = run(p, { rules: new Set(['open']) }), sc = presetScheme('DCMA');
  ok(r.props.length > GAIN_CAP, 'fixture has more proposals than GAIN_CAP (' + r.props.length + ')');
  const cache = new Map();
  const g = gainsOf(p, r.props, sc, {}, 50, { cache });
  ok(Object.keys(g).length === GAIN_CAP && cache.size === GAIN_CAP, 'gainsOf scores the first ' + GAIN_CAP + ' at once');
  let chunks = 0;
  const done = await gainsBatch(p, r.props, sc, {}, 50, { cache, chunk: 10, onChunk: () => chunks++ });
  ok(done && cache.size === r.props.length && chunks === Math.ceil((r.props.length - GAIN_CAP) / 10), 'gainsBatch fills in the rest in chunks (' + chunks + ' chunks), no proposal left without a gain');
  const c2 = new Map(); let stop = 0;
  const cut = await gainsBatch(p, r.props, sc, {}, 50, { cache: c2, chunk: 10, cancelled: () => stop++ >= 1 });
  ok(cut === false && c2.size > 0 && c2.size < r.props.length, 'a cancelled batch stops cleanly');
  const g2 = gainsOf(p, r.props.slice(0, 3).map(x => ({ ...x, change: { ...x.change, to: 'T9' } })), sc, {}, 50, { cache });
  ok(Object.keys(g2).length === 3 && cache.size > r.props.length, 'a changed candidate is scored again under its own key');
}

console.log('screen');
{
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.an-cleanse-'));
  const fwd = f => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Q } from ${fwd('../src/views/analysis/quality/index.js')};
export { WriteConfirm } from ${fwd('../src/views/analysis/quality/Cleanse.jsx')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  const out = join(tmp, 'bundle.mjs');
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  const M = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const render = (ctx) => { try { return M.renderToString(M.createElement(M.Q.cleanse, { ctx })).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.stack; } };
  const ctxOf = (project, extra) => makeAnalysisContext({ tab: 'assurance', subState: { assurance: 'cleanse' }, go: () => {}, v: {}, E, project, cpm: project ? solveCPM(project) : null,
    startDate: '2024-06-03', datasetKey: project ? 'custom' : 'construction', realMeta: { name: 'Test', rev: 'Update 1' }, an: {}, setAn: () => {}, toast: () => {}, ...extra });
  const p = mk([['S', 0, ''], ['A', 4, 'S', { wbs: 'X' }], ['B', 4, 'A', { wbs: 'X' }], ['O', 3, 'A', { wbs: 'X' }], ['U', 3, 'A'], ['C', 3, 'B'], ['G', 60, 'C', { name: 'Skid' }], ['K', 0, 'G', { cstr: { type: 'MSO', day: 120 }, contract: true }], ['Z', 0, 'K,O']]);
  ok(!render(ctxOf(null)).startsWith('THROW'), 'the demo artboard (proposals with no change object) still renders');
  const h = render(ctxOf(p));
  ok(!h.startsWith('THROW'), 'real project renders' + (h.startsWith('THROW') ? ' · ' + h.slice(0, 300) : ''));
  ok(h.includes('data-testid="cleanse-pick"') && /<option[^>]*>Z /.test(h) , 'open end: a choose-one list of candidates on the proposal card');
  ok(h.includes('data-testid="cleanse-split"') && h.includes('Skid · fab') && h.includes('Skid · install'), 'split: editable point and the default fab / install names on the card');
  ok(h.includes('K Act K') && h.includes('kept · contract milestone'), 'the contract milestone appears as excluded with its reason');
  ok(h.includes('data-testid="cleanse-opts"') && h.includes('data-testid="cleanse-opt-lag"') && h.includes('value="5"') && h.includes('data-testid="cleanse-rev-label"') && h.includes('placeholder="e.g. REV08C"'), 'lag limit option (5) and the optional revision label input');
  ok(h.includes('data-testid="cleanse-rule-redundant"') && h.includes('data-testid="cleanse-rule-reverse"'), 'the redundant and reverse-logic rules are listed');
  ok(/data-testid="cleanse-rule-lags"[\s\S]*?lag &gt; 5 wd/.test(h), 'lag rule describes the PRD limit');
  const dlg = (props) => M.renderToString(M.createElement(M.WriteConfirm, { draft: 'REV08C', n: 3, rev: 'Update 1', toStore: true, onCancel() {}, onWrite() {}, ...props })).replace(/<!-- -->/g, '');
  ok(dlg({ nCstr: 2, who: 'local user' }).includes('data-testid="cleanse-confirm-cstr"') && dlg({ nCstr: 2, who: 'local user' }).includes('Accepted by local user') && !dlg({}).includes('cleanse-confirm-cstr'), 'confirmation names constraint changes and who accepts; absent when there are none');
  const src = readFileSync(new URL('../src/views/analysis/quality/Cleanse.jsx', import.meta.url), 'utf8');
  ok(/saveVersion\(c\.id, \{ project, startDate: ctx\.startDate, \.\.\.\(label \? \{ label \} : \{\}\)/.test(src) && src.includes('cleanse-export-p6') && src.includes("before: x.before, after: x.after") && src.includes('logCsv(log)'), 'write passes the revision label, offers Export to P6, and the CSV rows carry before and after');
  ok(src.includes('stamp()') && src.includes('by: who') && !src.includes('nowTxt'), 'decisions are stamped with ISO time and the accepting identity');
}

if (fails) { console.log('\n' + fails + ' FAILED'); process.exit(1); }
console.log('\nall cleanse rule checks passed');
