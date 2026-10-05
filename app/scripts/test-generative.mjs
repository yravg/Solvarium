// Generative what-if scheduling (GEN-010..GEN-014, PlanLab / ALICE parity): applyIntent per kind on the construction demo and on a synthetic
// offshore T&I project (3 platforms, HLV / PLB / DSV, SIMOPS exclusion), cycle refusal, clarify cases, the EN + ID parser, scenarios from chat
// (fake app and the headless harness), and generateStrategies (Pareto front, deterministic for a seed, budget and exclusion respected,
// 2,000 activities go off the page). Pure node, no DOM, no client data. Usage: npm run test:generative
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { applyIntent, whatIfRows, whatIfTable } from '../src/agent/generative.js';
import { resolveGenerativeIntent, resolveEditIntent } from '../src/agent/agent.js';
import { GENERATIVE_KINDS, CLARIFY_KIND } from '../src/agent/intents.js';
import * as W from '../src/workspace/logic/chatWire.js';
import { promptScenarios } from '../src/workspace/logic/optRun.js';
import { generateStrategies, enumerateStrategySpace } from '../src/workspace/logic/generate.js';
import { generateAsync } from '../src/workspace/logic/generateAsync.js';
import { JOBS } from '../src/workspace/logic/offPageJobs.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { normalizeExclusion, exclusionViolations } from '../src/workspace/logic/optSoft.js';
import { loadKit } from './agent-harness.mjs';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  -> ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)));
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const clone = (p) => ({ ...p, activities: p.activities.map(a => ({ ...a, preds: a.preds.map(l => ({ ...l })), req: { ...a.req } })), resources: p.resources.map(r => ({ ...r })) });
const cpmOf = (p) => E.solveCPM(p);
const links = (p) => p.activities.flatMap(a => a.preds.map(l => l.id + '>' + a.id + (l.soft ? '~' : '') + ':' + (l.type || 'FS')));
const hard = (p) => p.activities.flatMap(a => a.preds.filter(l => !l.soft).map(l => l.id + '>' + a.id + ':' + (l.type || 'FS')));

// ---- synthetic offshore T&I project: 3 wellhead platforms, HLV (jackets / topsides), PLB (pipelay), DSV (diving), HUC crew; SIMOPS: one vessel at a platform at a time
export function buildOffshore() {
  const H = 400, acts = [], A = (id, name, dur, preds, req, wbs) => acts.push({ id, name, dur, preds, req, wbs, cal: 'all7' });
  A('M0', 'Sail-away', 0, [], {}, 'Campaign');
  for (const pf of ['GOWF', 'SUWF', 'WPWD']) {
    A(pf + '-JKT', pf + ' jacket installation', 6, [{ id: 'M0', type: 'FS', lag: 0 }], { HLV: 1 }, pf);
    A(pf + '-TOP', pf + ' topside installation', 4, [{ id: pf + '-JKT', type: 'FS', lag: 0 }], { HLV: 1 }, pf);
    A(pf + '-PL', pf + ' pipelay', 8, [{ id: 'M0', type: 'FS', lag: 0 }], { PLB: 1 }, pf);
    A(pf + '-DIV', pf + ' riser tie-in diving', 5, [{ id: pf + '-PL', type: 'FS', lag: 0 }, { id: pf + '-TOP', type: 'FS', lag: 0 }], { DSV: 1 }, pf);
    A(pf + '-HUC', pf + ' hook-up and commissioning', 10, [{ id: pf + '-TOP', type: 'FS', lag: 0 }], { HUC: 5 }, pf);
  }
  A('M9', 'First gas', 0, ['GOWF', 'SUWF', 'WPWD'].flatMap(pf => [{ id: pf + '-DIV', type: 'FS', lag: 0 }, { id: pf + '-HUC', type: 'FS', lag: 0 }]), {}, 'Campaign');
  return {
    key: 'offshore', name: 'BUN4 T&I campaign (synthetic)', unit: 'd', horizon: H, defaultCal: 'all7',
    calendars: { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, H), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, H) },
    resources: [
      { id: 'HLV', name: 'Heavy lift vessel', cap: 1, rate: 250000, color: '#B04A5A' },
      { id: 'PLB', name: 'Pipelay barge', cap: 1, rate: 150000, color: '#3E7CB1' },
      { id: 'DSV', name: 'Diving support vessel', cap: 1, rate: 80000, color: '#2F6B4F' },
      { id: 'HUC', name: 'Hook-up crew', cap: 10, rate: 2000, color: '#C88A2D' },
    ],
    activities: acts, dayCost: 100000, currency: 'US$',
    ext: { OPT: {
      levers: { scaleResources: ['HLV', 'PLB'], modeChange: ['GOWF-PL', 'SUWF-PL', 'WPWD-PL'], softLinks: [] },
      cfg: { modes: { 'GOWF-PL': [{ name: 'fast-track', dur: 5, req: { PLB: 1 }, cost: 300000 }], 'SUWF-PL': [{ name: 'fast-track', dur: 5, req: { PLB: 1 }, cost: 300000 }], 'WPWD-PL': [{ name: 'fast-track', dur: 5, req: { PLB: 1 }, cost: 300000 }] },
        scale: { HLV: { max: 1, perUnitDay: 250000 }, PLB: { max: 1, perUnitDay: 150000 } } },
      exclusion: ['GOWF', 'SUWF', 'WPWD'].map(pf => ({ name: 'SIMOPS ' + pf, ids: [pf + '-JKT', pf + '-TOP', pf + '-PL', pf + '-DIV'] })),
    } },
  };
}

const p0 = E.buildConstruction(), off = buildOffshore();
ok(cpmOf(off).ok && cpmOf(off).makespanWd > 0, 'the synthetic offshore project solves (CPM ' + cpmOf(off).makespanWd + ' d)');

console.log('GEN-010 applyIntent: add_resource / scale_resource');
{
  const r = applyIntent(p0, { kind: 'add_resource', name: 'Piling rig 2', cap: 1, like: 'PIL' });
  ok(r.ok && r.project.resources.length === p0.resources.length + 1, 'add_resource adds one resource row');
  const nr = r.project.resources.at(-1);
  ok(nr.id !== 'PIL' && nr.name === 'Piling rig 2' && nr.cap === 1 && nr.rate === p0.resources.find(x => x.id === 'PIL').rate, 'the new row has its own id, the asked name and cap, and copies the rate of the `like` resource (' + nr.id + ')');
  ok(r.changeSet.some(c => c.key === 'res:' + nr.id + '|add') && r.caveats.some(c => /no activity/i.test(c)), 'change set lists the row; a caveat says no activity uses it yet');
  eq(r.project.activities.map(a => a.req), p0.activities.map(a => a.req), 'without assignTo no demand moves');
  const s = applyIntent(p0, { kind: 'add_resource', name: 'Piling rig 2', cap: 1, like: 'PIL', assignTo: ['A8'] });
  ok(s.ok && s.project.activities.find(a => a.id === 'A8').req[nr.id] === 1 && !s.project.activities.find(a => a.id === 'A8').req.PIL && s.project.activities.find(a => a.id === 'A7').req.PIL === 1, 'assignTo moves the demand of the listed activities from the like-resource to the new one');
  const w = applyIntent(p0, { kind: 'add_resource', name: 'Piling rig 2', cap: 1, like: 'PIL', assignTo: 'Groundworks & foundations' });
  ok(w.ok && w.project.activities.filter(a => a.wbs === 'Groundworks & foundations' && a.req[nr.id]).length === 2, 'assignTo may be a WBS: every activity of it that used the like-resource moves');
  ok(E.solveCPM(s.project).makespanWd === E.solveCPM(p0).makespanWd && E.airl(s.project, E.makeOrder(s.project, 'LST')).makespanWd <= E.airl(p0, E.makeOrder(p0, 'LST')).makespanWd, 'CPM unchanged, levelled finish never later with a second rig');
  const c = applyIntent(p0, { kind: 'add_resource', name: 'Crane', like: 'NOPE' });
  ok(!c.ok && /NOPE/.test(c.clarify) && /Laborers/.test(c.clarify), 'unknown like-resource: a question naming the resources, no guess');
  const c2 = applyIntent(p0, { kind: 'add_resource', name: 'Crane' });
  ok(!c2.ok && /capacity|how many/i.test(c2.clarify), 'no cap and no like-resource: asks for the capacity');
  const sc = applyIntent(p0, { kind: 'scale_resource', res: 'STL', cap: 6 });
  ok(sc.ok && sc.project.resources.find(x => x.id === 'STL').cap === 6 && sc.changeSet.some(x => x.key === 'res:STL|cap' && x.before === 3 && x.after === 6), 'scale_resource sets the capacity and records before / after');
  ok(!applyIntent(p0, { kind: 'scale_resource', res: 'STL', cap: 0 }).ok && !applyIntent(p0, { kind: 'scale_resource', res: 'ZZ', cap: 2 }).ok, 'a zero capacity or an unknown resource is a question');
  const o = applyIntent(off, { kind: 'add_resource', name: 'Pipelay barge 2', cap: 1, like: 'PLB', assignTo: 'WPWD' });
  ok(o.ok && o.project.activities.find(a => a.id === 'WPWD-PL').req[o.project.resources.at(-1).id] === 1, 'offshore: a second PLB takes the WPWD pipelay');
  const lev0 = E.airl(off, E.makeOrder(off, 'LST')).makespanWd, lev1 = E.airl(o.project, E.makeOrder(o.project, 'LST')).makespanWd;
  ok(lev1 <= lev0, 'levelled campaign never later with the second barge (' + lev0 + ' -> ' + lev1 + ' d)');
}

console.log('GEN-011 applyIntent: resequence / swap_order / parallelise respect hard logic');
{
  const r = applyIntent(p0, { kind: 'resequence', ids: ['A19', 'A18', 'A20'], mode: 'chain' });
  ok(r.ok && cpmOf(r.project).ok, 'chain resequence of three activities solves');
  const soft = links(r.project).filter(l => l.includes('~'));
  eq(soft, ['A19>A18~:FS'], 'A19 -> A18 becomes a soft FS link; A18 -> A20 already holds through hard logic, so no link is added');
  eq(hard(r.project), hard(p0), 'hard logic is untouched');
  const bad = applyIntent(p0, { kind: 'resequence', ids: ['A12', 'A9'], mode: 'chain' });
  ok(bad.ok && cpmOf(bad.project).ok && !links(bad.project).some(l => l.startsWith('A12>A9')), 'an order against hard FS logic adds no link (no cycle)');
  ok(bad.caveats.some(c => /A9.*A12|hard logic/i.test(c)) && JSON.stringify(bad.order) === JSON.stringify(['A9', 'A12']), 'and reports the nearest feasible order with a caveat');
  const grp = applyIntent(off, { kind: 'resequence', ids: ['GOWF', 'WPWD', 'SUWF'], mode: 'chain' });
  ok(grp.ok && cpmOf(grp.project).ok, 'offshore: a sequence of platforms (WBS groups) solves');
  const lev = E.airl(grp.project, E.makeOrder(grp.project, 'LST'));
  const fin = (pf) => Math.max(...grp.project.activities.filter(a => a.wbs === pf && a.id.endsWith('-TOP')).map(a => lev.F[a.id]));
  ok(fin('GOWF') <= lev.S['WPWD-JKT'] && fin('WPWD') <= lev.S['SUWF-JKT'], 'the HLV work runs GOWF, then WPWD, then SUWF');
  const pr = applyIntent(p0, { kind: 'resequence', ids: ['A8', 'A7'], mode: 'priority' });
  ok(pr.ok && JSON.stringify(pr.project.activities) === JSON.stringify(p0.activities) && pr.order[0] === 'A8' && pr.order[1] === 'A7' && pr.order.length === p0.activities.length, 'priority mode changes no link: it returns the AIRL priority order with the ids first');
  ok(!applyIntent(p0, { kind: 'resequence', ids: ['A7', 'ZZ'] }).ok && /ZZ/.test(applyIntent(p0, { kind: 'resequence', ids: ['A7', 'ZZ'] }).clarify), 'an unknown id is a question');
  // swap_order { a, b }: b runs before a
  const sw = applyIntent(p0, { kind: 'swap_order', a: 'A14', b: 'A15' });
  ok(sw.ok && cpmOf(sw.project).ok && links(sw.project).includes('A15>A14~:FS'), 'two unrelated activities: a soft FS link b -> a');
  const rev = applyIntent(p0, { kind: 'swap_order', a: 'A7', b: 'A9' });
  ok(rev.ok && cpmOf(rev.project).ok && !hard(rev.project).includes('A7>A9:FS') && hard(rev.project).includes('A9>A7:FS'), 'a direct hard FS link a -> b is reversed');
  ok(rev.caveats.some(c => /revers/i.test(c)), 'and the reversal is a caveat for review');
  const cyc = applyIntent(p0, { kind: 'swap_order', a: 'A4', b: 'A12' });
  ok(cyc.ok && JSON.stringify(cyc.project.activities) === JSON.stringify(p0.activities) && cyc.caveats.some(c => /hard logic/i.test(c)), 'a swap that hard logic forbids (A4 reaches A12 through A7, A9) changes nothing and says why');
  const par = applyIntent(p0, { kind: 'parallelise', ids: ['A18', 'A19'] });
  ok(par.ok && cpmOf(par.project).ok && par.notes.some(x => /peak/i.test(x)), 'parallelise two unlinked activities: solves and reports the resource peak');
  const par2 = applyIntent(p0, { kind: 'parallelise', ids: ['A23', 'A24'] });
  ok(par2.ok && cpmOf(par2.project).ok && !hard(par2.project).includes('A23>A24:FS') && hard(par2.project).includes('A23>A24:SS'), 'a direct hard FS link between the ids becomes SS+0 so the two may overlap');
  ok(par2.caveats.some(c => /A23.*A24/.test(c)), 'the converted link is a caveat');
  const seq = applyIntent(sw.project, { kind: 'parallelise', ids: ['A14', 'A15'] });
  ok(seq.ok && !links(seq.project).some(l => l.includes('~')), 'soft sequence links among the ids are removed');
  ok(!applyIntent(p0, { kind: 'parallelise', ids: ['A18'] }).ok, 'one id cannot be parallelised: a question');
}

console.log('GEN-012 applyIntent: change_method / weather_downtime');
{
  const r = applyIntent(off, { kind: 'change_method', ids: ['GOWF-PL'], mode: 'fast-track' });
  ok(r.ok && r.project.activities.find(a => a.id === 'GOWF-PL').dur === 5 && r.changeSet.some(c => c.key === 'GOWF-PL|dur' && c.before === 8 && c.after === 5), 'a mode of ext.OPT.cfg.modes applies its duration (8 -> 5)');
  ok(r.notes.some(x => /300000|300,000/.test(x)), 'and its cost is in the notes');
  const c = applyIntent(off, { kind: 'change_method', ids: ['GOWF-PL'], mode: 'precast' });
  ok(!c.ok && /precast/.test(c.clarify) && /fast-track/.test(c.clarify), 'an unknown method is a question that names the defined ones');
  const f = applyIntent(p0, { kind: 'change_method', ids: ['A7', 'A8'], mode: 'precast', factor: { dur: 0.5, req: 2 } });
  ok(f.ok && f.project.activities.find(a => a.id === 'A7').dur === 5 && f.project.activities.find(a => a.id === 'A7').req.PIL === 2, 'explicit multipliers: duration x0.5 rounded up (9 -> 5), demand x2');
  ok(f.caveats.some(x => /capacity/i.test(x)), 'demand above the capacity is a caveat');
  const w = applyIntent(off, { kind: 'weather_downtime', pct: 30, res: 'HLV' });
  const d = (p, id) => p.activities.find(a => a.id === id).dur;
  ok(w.ok && d(w.project, 'GOWF-JKT') === Math.ceil(6 / 0.7) && d(w.project, 'GOWF-TOP') === Math.ceil(4 / 0.7) && d(w.project, 'GOWF-PL') === 8, '30% downtime on the HLV: its activities 6 -> 9 and 4 -> 6 (ceil of d / (1 - pct)), pipelay untouched');
  ok(w.changeSet.filter(c => c.field === 'dur').length === 6 && w.notes.some(x => /duration/i.test(x) && /calendar/i.test(x)), 'six before / after rows; the note says why durations and not calendar exceptions');
  const wc = applyIntent(p0, { kind: 'weather_downtime', pct: 20, cal: 'wd5' });
  ok(wc.ok && wc.project.activities.filter(a => a.dur > 0).every(a => a.dur === Math.ceil(p0.activities.find(x => x.id === a.id).dur / 0.8)), 'downtime on a calendar inflates every activity on it');
  ok(!applyIntent(p0, { kind: 'weather_downtime', pct: 100, cal: 'wd5' }).ok && !applyIntent(p0, { kind: 'weather_downtime', pct: 30, res: 'ZZ' }).ok, '100 % or an unknown vessel is a question');
  ok(!applyIntent(p0, { kind: 'nonsense' }).ok, 'an unknown kind is refused');
  ok(GENERATIVE_KINDS.every(k => k === 'compare' || applyIntent(p0, { kind: k }).clarify), 'every generative kind without its fields answers with a question (shared contract src/agent/intents.js)');
}

console.log('GEN-013 parser: EN + ID wording -> intents (resolveGenerativeIntent)');
{
  const g = (q, p = p0) => resolveGenerativeIntent(p, q);
  const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o && o[k]]));
  eq(pick(g('What if we add another piling rig?'), ['kind', 'name', 'cap', 'like']), { kind: 'add_resource', name: 'Piling rig 2', cap: 1, like: 'PIL' }, 'EN: another piling rig');
  eq(pick(g('Add a second MEP crew (new resource)'), ['kind', 'name', 'cap', 'like']), { kind: 'add_resource', name: 'MEP crew 2', cap: 3, like: 'MEP' }, 'EN: a second MEP crew');
  eq(pick(g('What if we bring in another excavator crew as a separate resource?'), ['kind', 'like']), { kind: 'add_resource', like: 'EXC' }, 'EN: another excavator crew');
  eq(pick(g('add a second pipelay vessel like PLB', off), ['kind', 'like', 'cap']), { kind: 'add_resource', like: 'PLB', cap: 1 }, 'EN offshore: a second pipelay vessel like PLB');
  eq(pick(g('add another PLV like the PLB', off), ['kind', 'like']), { kind: 'add_resource', like: 'PLB' }, 'EN offshore: another PLV like the PLB');
  eq(pick(g('tambah satu kapal PLB lagi', off), ['kind', 'like', 'name']), { kind: 'add_resource', like: 'PLB', name: 'Pipelay barge 2' }, 'ID: tambah satu kapal PLB lagi');
  eq(pick(g('What if we run two steel crews in parallel?'), ['kind', 'res', 'cap']), { kind: 'scale_resource', res: 'STL', cap: 6 }, 'EN: two steel crews in parallel = twice the capacity');
  eq(pick(g('Double the carpenters'), ['kind', 'res', 'cap']), { kind: 'scale_resource', res: 'CRP', cap: 8 }, 'EN: double the carpenters');
  eq(pick(g('What if we only had one excavator?'), ['kind', 'res', 'cap']), { kind: 'scale_resource', res: 'EXC', cap: 1 }, 'EN: only one excavator');
  eq(pick(g('Set the laborer pool to 12'), ['kind', 'res', 'cap']), { kind: 'scale_resource', res: 'LAB', cap: 12 }, 'EN: set the pool to 12');
  eq(pick(g('What if the piling rig capacity is 2?'), ['kind', 'res', 'cap']), { kind: 'scale_resource', res: 'PIL', cap: 2 }, 'EN: capacity is 2');
  eq(pick(g('gandakan HLV', off), ['kind', 'res', 'cap']), { kind: 'scale_resource', res: 'HLV', cap: 2 }, 'ID: gandakan HLV');
  eq(pick(g('kapasitas Hook-up crew menjadi 15', off), ['kind', 'res', 'cap']), { kind: 'scale_resource', res: 'HUC', cap: 15 }, 'ID: kapasitas ... menjadi 15');
  eq(g('Double the duration of #A5'), null, 'a duration edit is not a resource scale (core parser keeps it)');
  eq(pick(g('Change the installation sequence to #A19 → #A18 → #A20'), ['kind', 'ids', 'scope']), { kind: 'resequence', ids: ['A19', 'A18', 'A20'], scope: '' }, 'EN: change the installation sequence to ...');
  eq(pick(g('Run the piling as zone B then zone A'), ['kind', 'ids', 'scope']), { kind: 'resequence', ids: ['A8', 'A7'], scope: 'piling' }, 'EN: run the piling as zone B then zone A');
  eq(pick(g('Sequence #Superstructure as #A15, #A14, #A16, #A17'), ['kind', 'ids', 'scope']), { kind: 'resequence', ids: ['A15', 'A14', 'A16', 'A17'], scope: 'Superstructure' }, 'EN: sequence #WBS as ...');
  const seqOff = g('change the installation sequence to GOWF, WPWD, SUWF', off);
  ok(seqOff && seqOff.kind === 'resequence' && JSON.stringify(seqOff.groups.map(x => x.label)) === JSON.stringify(['GOWF', 'WPWD', 'SUWF']) && seqOff.ids.length === 15, 'EN offshore: platforms are WBS groups, ids = their activities in group order');
  eq(pick(g('ubah urutan instalasi menjadi WPWD, GOWF, SUWF', off), ['kind']).kind, 'resequence', 'ID: ubah urutan instalasi menjadi ...');
  eq(pick(g('What if steel frame B goes before steel frame A?'), ['kind', 'a', 'b']), { kind: 'swap_order', a: 'A14', b: 'A15' }, 'EN: X goes before Y -> b = X runs before a = Y');
  eq(pick(g('What if we do #A19 before #A18?'), ['kind', 'a', 'b']), { kind: 'swap_order', a: 'A18', b: 'A19' }, 'EN: do X before Y');
  eq(pick(g('Swap #A4 and #A5'), ['kind', 'a', 'b']), { kind: 'swap_order', a: 'A4', b: 'A5' }, 'EN: swap X and Y');
  eq(pick(g('do WPWD before GOWF', off), ['kind']).kind, 'swap_order', 'EN offshore: do WPWD before GOWF (groups)');
  eq(pick(g('kerjakan #A19 sebelum #A18'), ['kind', 'a', 'b']), { kind: 'swap_order', a: 'A18', b: 'A19' }, 'ID: kerjakan X sebelum Y');
  eq(pick(g('tukar #A4 dan #A5'), ['kind', 'a', 'b']), { kind: 'swap_order', a: 'A4', b: 'A5' }, 'ID: tukar X dan Y');
  eq(g('Add 3 days lag before every #Piling activity'), null, 'a lag edit is not a swap (core parser keeps it)');
  eq(pick(g('What if we run #A9 and #A12 in parallel?'), ['kind', 'ids']), { kind: 'parallelise', ids: ['A9', 'A12'] }, 'EN: run X and Y in parallel');
  eq(pick(g('Overlap #A23 and #A24'), ['kind', 'ids']), { kind: 'parallelise', ids: ['A23', 'A24'] }, 'EN: overlap X and Y');
  eq(pick(g('Run both envelope elevations at the same time'), ['kind', 'ids']), { kind: 'parallelise', ids: ['A18', 'A19'] }, 'EN: both <plural> at the same time');
  eq(pick(g('run #Piling and #Earthworks in parallel'), ['kind']).kind, CLARIFY_KIND, 'EN: an unknown mention asks instead of guessing');
  eq(pick(g('kerjakan #A9 dan #A12 secara paralel'), ['kind', 'ids']), { kind: 'parallelise', ids: ['A9', 'A12'] }, 'ID: kerjakan X dan Y secara paralel');
  eq(pick(g('What if #A7 uses precast piles?'), ['kind', 'ids', 'mode']), { kind: 'change_method', ids: ['A7'], mode: 'precast' }, 'EN: X uses <method>');
  eq(pick(g('Switch #Envelope to prefabricated panels'), ['kind', 'ids', 'mode']), { kind: 'change_method', ids: ['A18', 'A19', 'A20'], mode: 'prefabricated' }, 'EN: switch #WBS to <method>');
  eq(pick(g('use the fast-track method on #Superstructure'), ['kind', 'mode']), { kind: 'change_method', mode: 'fast-track' }, 'EN: use the <method> method on X');
  eq(pick(g('gunakan metode fast-track pada #GOWF', off), ['kind', 'ids', 'mode']), { kind: 'change_method', ids: off.activities.filter(a => a.wbs === 'GOWF').map(a => a.id), mode: 'fast-track' }, 'ID: gunakan metode ... pada ...');
  eq(pick(g('What if monsoon downtime is 30%?'), ['kind', 'pct', 'res', 'cal']), { kind: 'weather_downtime', pct: 30, res: null, cal: 'wd5' }, 'EN: monsoon downtime is 30% -> the default calendar');
  eq(pick(g('30% weather downtime on the piling rig'), ['kind', 'pct', 'res', 'cal']), { kind: 'weather_downtime', pct: 30, res: 'PIL', cal: null }, 'EN: N% weather downtime on <resource>');
  eq(pick(g('Assume 15% weather downtime on all excavator work'), ['kind', 'pct', 'res']), { kind: 'weather_downtime', pct: 15, res: 'EXC' }, 'EN: assume N% ... on all <resource> work');
  eq(pick(g('assume 30% monsoon downtime for the HLV', off), ['kind', 'pct', 'res']), { kind: 'weather_downtime', pct: 30, res: 'HLV' }, 'EN offshore: 30% monsoon downtime for the HLV');
  eq(pick(g('asumsikan downtime musim hujan 30% untuk HLV', off), ['kind', 'pct', 'res']), { kind: 'weather_downtime', pct: 30, res: 'HLV' }, 'ID: asumsikan downtime musim hujan 30% untuk HLV');
  eq(g('Add 5 days of weather downtime to #A7'), null, 'a weather delay in days stays with the core parser');
  eq(pick(g('generate 5 strategies'), ['kind', 'n']), { kind: 'generate', n: 5 }, 'EN: generate N strategies');
  eq(pick(g('explore options for the T&I campaign', off), ['kind']), { kind: 'generate' }, 'EN: explore options');
  eq(pick(g('buat 5 strategi'), ['kind', 'n']), { kind: 'generate', n: 5 }, 'ID: buat N strategi');
  eq(pick(g('save the top 3'), ['kind', 'n']), { kind: 'save_top', n: 3 }, 'EN: save the top N');
  eq(pick(g('simpan 3 teratas'), ['kind', 'n']), { kind: 'save_top', n: 3 }, 'ID: simpan N teratas');
  ok(g('Compare: tidy the site vs paint it blue') === null && g('What is the float of #A14?') === null && g('Level the schedule') === null, 'questions and commands are not generative intents');
  // the core edit parser is untouched: the 37 evalset cases resolve as before
  const { EVAL_CASES: EVALSET } = await import('../src/agent/evalset.js');
  ok(EVALSET.every(c => { const r = resolveEditIntent(p0, c.q); return r.kind === c.kind && Math.abs(r.value - c.value) < 1e-9; }), 'every evalset case still resolves to the same edit (' + EVALSET.length + ')');
  ok(EVALSET.every(c => { const r = g(c.q); return r == null || r.kind === CLARIFY_KIND ? r == null : false; }), 'no evalset case is taken by the generative parser');
}

console.log('GEN-014 chat: a what-if lands as a scenario with the comparison table');
{
  const fakeApp = (project) => {
    const app = { project, E, state: { startDate: '2024-07-15', anim: { phase: 'idle' } }, scenarios: [], saved: 0, order: E.makeOrder(project, 'LST'), orderRule: 'LST', activeScenarioId: null,
      span: (r) => r.makespanWd, unit: () => 'wd', cloneProject: clone, saveScenarios() { this.saved++; }, setState() {}, curSchedule: () => E.solveCPM(app.project), schedule: () => scheduleApi(app) };
    return app;
  };
  const gate = new RegExp(/if \(\/(.+)\/i\.test\(msg\)\) \{\s+const w = await import\('\.\.\/workspace\/logic\/chatWire\.js'\)/.exec(src('state/agentChat.js'))[1], 'i');
  for (const q of ['What if we add another piling rig?', 'tambah satu kapal PLB lagi', 'do WPWD before GOWF', 'run #A9 and #A12 in parallel', 'use the fast-track method on #Superstructure', 'assume 30% monsoon downtime for the HLV', 'Compare: another piling rig vs two steel crews', 'generate 5 strategies', 'buat 5 strategi', 'save the top 3', 'What if we delay #Roof by 5 days'])
    ok(gate.test(q) && W.WANTS_GENERATIVE.test(q), 'agentSend routes to chatWire: ' + q);
  for (const q of ['Add 20% to the duration of all #Piling activities', 'Compare critical path', 'Double the duration of #A5', '#"Steel frame A" needs 3 Steel crew', 'When does #A14 finish?', 'Level the schedule'])
    ok(!gate.test(q), 'the normal chat path keeps: ' + q);
  const app = fakeApp(p0), before = JSON.stringify(p0);
  const r = W.chatWire(app, 'What if we add another piling rig?');
  ok(r && app.scenarios.length === 1 && app.saved === 1, 'one scenario saved');
  const s = app.scenarios[0];
  ok(s.creator === 'agent' && s.parent === null && s.dataDate === '2024-07-15' && s.note === 'What if we add another piling rig?' && s.base.length === p0.activities.length && s.id, 'creator agent, parent = open schedule, data date, note = the what-if sentence, parent copy for Review edits');
  ok(s.project.resources.length === 7 && JSON.stringify(app.project) === before, 'the scenario holds the second rig; the open schedule is unchanged');
  const rows = r.text.split('\n').filter(l => l.startsWith('|'));
  ok(rows.length === 4 && /\| Scenario \| Finish \| Change \(days\) \| Cost \| Peak use \|/.test(rows[0]) && rows[2].startsWith('| Open schedule |'), 'the reply carries the comparison table with the resource peak column');
  ok(/no activity/i.test(r.text), 'and the caveats of the intent');
  eq(r.scenarios, [s.name], 'the reply names the scenario');
  const q = W.chatWire(fakeApp(p0), 'What if we add another crane?');
  ok(q && q.warn && /crane/i.test(q.text) && /Laborers/.test(q.text), 'an unknown resource is a question, no scenario');
  const two = fakeApp(p0), c = W.chatWire(two, 'Compare: another piling rig vs two steel crews');
  ok(two.scenarios.length === 2 && c.text.split('\n').filter(l => l.startsWith('|')).length === 5, 'Compare with two generative what-ifs: two scenarios and a three-row table');
  ok(two.scenarios[0].project.resources.length === 7 && two.scenarios[1].project.resources.find(x => x.id === 'STL').cap === 6, 'each scenario applies its own what-if');
  const mix = fakeApp(p0), m = W.chatWire(mix, 'Compare: Add 10% to the duration of all #Piling activities vs another piling rig');
  ok(mix.scenarios.length === 2 && mix.scenarios[0].project.activities.find(a => a.id === 'A7').dur === 10 && mix.scenarios[1].project.resources.length === 7, 'a plain edit and a generative what-if mix in one Compare');
  const one = fakeApp(p0), w1 = W.chatWire(one, 'What if we delay #Roof by 5 days');
  ok(one.scenarios.length === 1 && w1.text.includes('| Open schedule |') && one.scenarios[0].note === 'What if we delay #Roof by 5 days', 'a plain-edit what-if is a scenario too, with the table');
  const off1 = fakeApp(off), w2 = W.chatWire(off1, 'do WPWD before GOWF');
  ok(off1.scenarios.length === 1 && /\| Open schedule \|/.test(w2.text) && w2.text.includes('HLV'), 'offshore: do WPWD before GOWF -> a scenario; the table names the peak vessel');
  const pr = promptScenarios(p0, 'Compare: another piling rig vs tidy the site', (p) => { const c = E.solveCPM(p); return { makespan: c.makespanWd, res: c }; });
  ok(pr.scenarios.length === 1 && pr.skipped.length === 1 && pr.scenarios[0].intent && pr.scenarios[0].intent.kind === 'add_resource', 'promptScenarios keeps the intent on the scenario and lists what it could not make');
  const t = whatIfTable(whatIfRows([{ name: 'Open schedule', project: p0 }, { name: 'x', project: p0 }], (p) => { const c = E.solveCPM(p); return { makespan: c.makespanWd, res: c }; }, null));
  ok(/\| x \| \d+ \| 0 \|  \| \w+ \d+\/\d+ \|/.test(t), 'whatIfTable: finish, 0 delta, empty cost, peak as RES n/cap');
}

console.log('GEN-014 chat: the headless app (agentSend) makes the scenario and Accept goes through the existing path');
{
  const K = await loadKit(), app = K.makeApp(E.buildConstruction());
  app.scenarios = [];
  await app.agentSend('What if we run two steel crews in parallel?');
  const last = app.state.agent.msgs.at(-1);
  ok(last.role === 'agent' && (app.scenarios || []).length === 1 && app.scenarios[0].project.resources.find(x => x.id === 'STL').cap === 6, 'agentSend: the scenario exists with STL cap 6');
  ok(last.text.includes('| Open schedule |') && app.project.resources.find(x => x.id === 'STL').cap === 3, 'the reply carries the table and the open schedule is unchanged');
  await app.agentSend('Add 20% to the duration of all #Piling activities');
  const prop = app.state.agent.msgs.at(-1);
  ok(prop.proposal && prop.proposal.status === 'pending', 'a plain edit is still a proposal (Accept flow intact)');
  app.agentDecide(prop.t, true);
  ok(app.project.activities.find(a => a.id === 'A7').dur === 11 && app.scenarios.length === 2 && app.scenarios[1].creator === 'agent', 'Accept applies through agentDecide and lands a scenario as before');
  await app.agentSend('What if we add another crane?');
  ok(app.state.agent.msgs.at(-1).warn && app.scenarios.length === 2, 'a question from the harness: no scenario');
}

console.log('GEN-015 generateStrategies: lever enumeration -> AIRL-evaluated Pareto front');
{
  const space = enumerateStrategySpace(off, {});
  ok(space.dims.length >= 3 && space.dims.some(d => d.kind === 'scale' && d.id === 'HLV' && d.values.includes(1) && d.values.includes(2)) && space.dims.some(d => d.kind === 'mode') && space.dims.some(d => d.kind === 'order'), 'dimensions: scalable resources [cap..2cap], modes from ext.OPT.cfg, orders of exclusion groups');
  const g1 = generateStrategies(off, { seed: 7, maxStrategies: 5, budgetMs: 20000 });
  ok(g1.strategies.length >= 2 && g1.strategies.length <= 5 && g1.evaluated > g1.strategies.length, 'returns at most maxStrategies from ' + g1.evaluated + ' evaluated (' + g1.strategies.length + ' on the front)');
  const dominated = (s, list) => list.some(o => o !== s && o.finish <= s.finish && o.cost <= s.cost && (o.finish < s.finish || o.cost < s.cost));
  ok(g1.strategies.every(s => !dominated(s, g1.strategies)), 'no strategy on the front is dominated (finish, cost)');
  ok(g1.strategies.every((s, i) => !i || s.finish >= g1.strategies[i - 1].finish), 'sorted by finish for objective finish');
  ok(g1.strategies.every(s => s.levers && s.project && s.order && E.airl(s.project, s.order).makespanWd === s.finish), 'each strategy carries its lever settings, project and order; the finish replays through airl');
  ok(g1.strategies.every(s => exclusionViolations(normalizeExclusion(off.ext.OPT.exclusion, off), E.airl(s.project, s.order)).length === 0), 'SIMOPS exclusion holds in every strategy');
  ok(g1.strategies.some(s => s.levers.scale.HLV === 2 || s.levers.scale.PLB === 2) && g1.strategies[0].finish < g1.baseline.finish, 'a second vessel appears on the front and beats the baseline finish (' + g1.baseline.finish + ' -> ' + g1.strategies[0].finish + ')');
  const g2 = generateStrategies(off, { seed: 7, maxStrategies: 5, budgetMs: 20000 });
  eq(g2.strategies.map(s => [s.finish, s.cost, s.levers]), g1.strategies.map(s => [s.finish, s.cost, s.levers]), 'deterministic for a seed');
  const gc = generateStrategies(off, { seed: 7, maxStrategies: 5, objective: 'cost', budgetMs: 20000 });
  ok(gc.strategies.every((s, i) => !i || s.cost >= gc.strategies[i - 1].cost), 'objective cost sorts by cost');
  const t0 = Date.now(), gb = generateStrategies(off, { seed: 7, maxStrategies: 5, budgetMs: 1 });
  ok(Date.now() - t0 < 2000 && gb.why === 'budget' && gb.strategies.length >= 1, 'a 1 ms budget stops early (why: budget) and still returns the baseline');
  const gw = generateStrategies({ ...off, domain: { timeWindows: { 'WPWD-DIV': { release: 0, due: 10 } } } }, { seed: 7, maxStrategies: 5, budgetMs: 20000 });
  ok(gw.skipped.windows > 0 && gw.strategies.every(s => E.airl(s.project, s.order).F['WPWD-DIV'] <= 10 || s.id === 'baseline'), 'time windows (project.domain.timeWindows) drop the strategies that miss them (' + gw.skipped.windows + ' skipped)');
  const gp = generateStrategies(p0, { seed: 3, maxStrategies: 3, budgetMs: 5000 });
  ok(gp.strategies.length >= 1 && gp.strategies.length <= 3, 'construction demo without ext.OPT: scalable resources from the resource list alone (' + gp.evaluated + ' evaluated)');
  // 2,000 activities: generateAsync leaves the page (one worker spawned, the answer equals the page computation)
  const big = { ...off, activities: [], horizon: 40000 };
  for (let k = 0; k < 400; k++) for (const a of off.activities) big.activities.push({ ...a, id: a.id + '_' + k, preds: a.preds.map(l => ({ ...l, id: l.id + '_' + k })) });
  big.calendars = { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, big.horizon), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, big.horizon) };
  big.ext = { OPT: { levers: { scaleResources: ['HLV'] }, cfg: { scale: { HLV: { max: 1 } } } } };
  let spawned = 0;
  const fakeSpawn = () => { spawned++; const w = { onmessage: null, onerror: null, terminate() {}, postMessage(m) { setTimeout(() => w.onmessage({ data: { res: JOBS[m.name](...m.args) } }), 0); } }; return w; };
  const small = await generateAsync(off, { seed: 7, maxStrategies: 3, budgetMs: 5000 }, fakeSpawn);
  ok(spawned === 0 && small.strategies.length >= 1, 'under 2,000 activities the page computes (no worker)');
  const far = await generateAsync(big, { seed: 7, maxStrategies: 2, budgetMs: 3000, maxCombos: 2 }, fakeSpawn);
  ok(spawned === 1 && far.strategies.length >= 1 && typeof JOBS.generate === 'function', '2,000+ activities: one worker spawned (job generate), a front comes back');
}

console.log('GEN-016 chat: generate strategies and save the top N');
{
  const app = { project: off, E, state: { startDate: '2024-07-15', anim: { phase: 'idle' } }, scenarios: [], saved: 0, order: E.makeOrder(off, 'LST'), orderRule: 'LST', activeScenarioId: null,
    span: (r) => r.makespanWd, unit: () => 'd', cloneProject: clone, saveScenarios() { this.saved++; }, setState() {}, curSchedule: () => E.solveCPM(app.project), schedule: () => scheduleApi(app) };
  const r = await W.chatWireAsync(app, 'generate 4 strategies');
  const rows = r.text.split('\n').filter(l => l.startsWith('|'));
  ok(rows.length >= 3 && /\| # \| Strategy \| Finish \| Change \(days\) \| Cost \| Levers \|/.test(rows[0]) && app.scenarios.length === 0, 'the reply lists the front (no scenario saved yet)');
  ok(/HLV|PLB/.test(r.text) && /Pareto|dominated/i.test(r.text), 'levers are named; the reply says these are the non-dominated strategies');
  const s = await W.chatWireAsync(app, 'save the top 2');
  ok(app.scenarios.length === 2 && app.scenarios.every(x => x.creator === 'agent' && /strategy/i.test(x.note)) && /2 scenario/.test(s.text), 'save the top 2 lands two scenarios with notes');
  const none = { ...app, scenarios: [], _genStrategies: null };
  ok(/generate/i.test((await W.chatWireAsync(none, 'save the top 3')).text), 'save before generate: asks to generate first');
  // i18n: the strings exist in both locales
  const pls = src('i18n/ws/pls.js');
  ok(/'ws\.pls\.gen_title'/.test(pls) && /'ws\.pls\.gen_save'/.test(pls), 'EN + ID strings for the strategy reply live in ws/pls.js');
}

console.log('GEN-013 model path: a generative JSON answer is validated and lands as a scenario');
{
  const { generativeFromModel, buildGrounding } = await import('../src/agent/models.js');
  eq(generativeFromModel('Sure: {"kind":"scale_resource","res":"STL","cap":6,"extra":1}'), { kind: 'scale_resource', res: 'STL', cap: 6 }, 'the JSON object is read, unknown fields dropped');
  ok(generativeFromModel('The float of A14 is 3 days.') === null && generativeFromModel('{"op":"multiply_duration"}') === null, 'plain text and a propose_edits object are not generative intents');
  ok(/GENERATIVE WHAT-IFS/.test(buildGrounding({ project: p0, message: 'what if we add another rig' }).system) && GENERATIVE_KINDS.filter(k => k !== 'compare').every(k => buildGrounding({ project: p0, message: 'x' }).system.includes('"' + k + '"')), 'the model brief lists every generative kind with its shape');
  const fakeApp = (project) => { const app = { project, E, state: { startDate: '2024-07-15', anim: { phase: 'idle' } }, scenarios: [], saved: 0, order: [], orderRule: 'LST', activeScenarioId: null, span: (r) => r.makespanWd, unit: () => 'wd', cloneProject: clone, saveScenarios() { this.saved++; }, setState() {}, curSchedule: () => E.solveCPM(app.project), schedule: () => scheduleApi(app) }; return app; };
  const app = fakeApp(p0), r = W.chatIntentScenario(app, { kind: 'resequence', ids: ['A12', 'A9'], mode: 'chain' }, 'A12 then A9');
  ok(app.scenarios.length === 1 && cpmOf(app.scenarios[0].project).ok && /nearest feasible order/.test(r.text), 'a model order against hard logic: validated, no cycle, the caveat in the reply');
  const bad = W.chatIntentScenario(fakeApp(p0), { kind: 'scale_resource', res: 'NOPE', cap: 3 }, 'x');
  ok(bad.warn && /NOPE/.test(bad.text), 'an unknown resource from the model is a question, no scenario');
  ok(/generativeFromModel\(out\.text\)/.test(src('state/agentChat.js')) && /chatIntentScenario\(this, gi, msg\)/.test(src('state/agentChat.js')), 'agentSend runs the model text through generativeFromModel -> chatIntentScenario');
}

console.log('docs');
{
  const doc = readFileSync(new URL('../../docs/references/generative-scheduling.md', import.meta.url), 'utf8');
  ok(/precedence/i.test(doc) && /exclusion/i.test(doc) && GENERATIVE_KINDS.every(k => doc.includes(k)), 'docs/references/generative-scheduling.md maps TCM and names every intent kind');
}

console.log('\n' + (n - fails) + ' / ' + n + ' checks OK' + (fails ? ', ' + fails + ' FAILED' : ''));
if (fails) process.exit(1);
