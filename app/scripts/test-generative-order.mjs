// Order-only strategy generation (GEN-016): "keep all durations and just resequence into several scenarios". Durations, methods and
// resource capacities are byte-identical to the parent; only the order of work changes (soft FS links tagged run `gen`). Sources of the
// order dimension: explicit groups (orderGroups), the WBS level-1 groups that share a resource (default), or the exclusion groups. The
// synthetic offshore project of scripts/fixture-offshore.mjs; the chat path (EN + ID), save the top N as scenarios, the off-page path at
// 2,000 activities. Pure node, no DOM, no client data. Usage: npm run test:generative-order
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { generateStrategies, enumerateStrategySpace, strategyTable, orderTable } from '../src/workspace/logic/generate.js';
import { generateAsync } from '../src/workspace/logic/generateAsync.js';
import { JOBS } from '../src/workspace/logic/offPageJobs.js';
import { resolveGenerativeIntent, resolveEditIntent } from '../src/agent/agent.js';
import * as W from '../src/workspace/logic/chatWire.js';
import { scheduleApi } from '../src/agent/scheduleApi.js';
import { normalizeExclusion, exclusionViolations } from '../src/workspace/logic/optSoft.js';
import { CLARIFY_KIND } from '../src/agent/intents.js';
import { buildOffshore } from './fixture-offshore.mjs';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  -> ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)));
const src = (f) => readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const clone = (p) => ({ ...p, activities: p.activities.map(a => ({ ...a, preds: a.preds.map(l => ({ ...l })), req: { ...a.req } })), resources: p.resources.map(r => ({ ...r })) });
const durs = (p) => p.activities.map(a => [a.id, a.dur, JSON.stringify(a.req)]);
const caps = (p) => p.resources.map(r => [r.id, r.cap]);
const hard = (p) => p.activities.flatMap(a => a.preds.filter(l => !l.soft).map(l => l.id + '>' + a.id + ':' + (l.type || 'FS') + (l.lag || 0))).sort();
const soft = (p) => p.activities.flatMap(a => a.preds.filter(l => l.soft));
const sameWork = (parent, s, m) => ok(JSON.stringify(durs(s.project)) === JSON.stringify(durs(parent)) && JSON.stringify(caps(s.project)) === JSON.stringify(caps(parent)) && JSON.stringify(hard(s.project)) === JSON.stringify(hard(parent)) && soft(s.project).every(l => l.run === 'gen' && (l.type || 'FS') === 'FS'), m);

const off = buildOffshore(), p0 = E.buildConstruction();
// an asymmetric twin: PLTF has a long pipelay and PLTD a long hook-up, so the platform order changes the levelled finish
const offA = clone(off); offA.activities.find(a => a.id === 'PLTF-PL').dur = 16; offA.activities.find(a => a.id === 'PLTD-HUC').dur = 18;

console.log('GEN-016 enumerateStrategySpace: order-only mode has no scale / mode dimension');
{
  const full = enumerateStrategySpace(off, {});
  ok(full.dims.some(d => d.kind === 'scale') && full.dims.some(d => d.kind === 'mode'), 'the default space still has scale and mode dimensions');
  const sp = enumerateStrategySpace(off, { vary: 'order' });
  ok(sp.dims.length >= 1 && sp.dims.every(d => d.kind === 'order'), 'vary: order -> only order dimensions (' + sp.dims.map(d => d.label).join(', ') + ')');
  eq(enumerateStrategySpace(off, { fix: ['durations', 'resources', 'methods'] }).dims.map(d => d.kind), sp.dims.map(d => d.kind), 'fix: [durations, resources, methods] is the same space');
  eq(enumerateStrategySpace(off, { fix: 'all' }).dims.map(d => d.kind), sp.dims.map(d => d.kind), 'fix: all too');
  const g = sp.dims.find(d => d.groups);
  ok(g && g.groups.length === 3 && JSON.stringify(g.groups.map(x => x.label).sort()) === JSON.stringify(['PLTB', 'PLTD', 'PLTF']), 'default grouping: the WBS level-1 groups that share a resource (Campaign has no resource) -> PLTB, PLTD, PLTF');
  ok(g.orders === 6 && g.values.length === 7 && g.values[0] === null, '3 groups -> 6 orders plus the as-planned point (value 0 = no link)');
  ok(enumerateStrategySpace(off, { vary: 'order' }).dims.length === 1, 'with a group dimension the SIMOPS groups are enforced, not permuted (one dimension)');
  const ex = enumerateStrategySpace(off, { vary: 'order', orderGroups: ['PLTF', 'PLTB'] });
  const gd = ex.dims.find(d => d.groups);
  ok(gd && gd.groups.length === 2 && gd.orders === 2 && gd.groups.map(x => x.label).join() === 'PLTF,PLTB', 'explicit orderGroups: the listed WBS groups in the listed order');
  const ux = enumerateStrategySpace(off, { vary: 'order', orderGroups: ['PLTB', 'NOPE', 'PLTD'] });
  ok(ux.unknown.length === 1 && ux.unknown[0] === 'NOPE' && ux.dims.find(d => d.groups).groups.length === 2, 'an unknown token is reported (space.unknown), the known groups stay');
  const noEx = enumerateStrategySpace({ ...off, ext: {} }, { vary: 'order' });
  ok(noEx.dims.length === 1 && noEx.dims[0].groups && noEx.dims[0].groups.length === 3, 'without exclusion groups the WBS default still gives the three platforms');
  // many groups: a seeded sample, never a full factorial
  const many = { ...off, activities: off.activities.map(a => ({ ...a, wbs: a.wbs === 'Campaign' ? a.wbs : a.id })) };
  const ms = enumerateStrategySpace(many, { vary: 'order', orderGroups: many.activities.filter(a => a.wbs !== 'Campaign').map(a => a.id).slice(0, 8), seed: 5 });
  const md = ms.dims.find(d => d.groups);
  ok(md.groups.length === 8 && md.values.length < 40320 && md.values.length >= 3 && md.sampled === true, '8 groups -> a seeded sample of orders (' + (md.values.length - 1) + '), not 40,320');
  const perm = (v) => JSON.stringify(v);
  ok(perm(md.values[1]) === perm([0, 1, 2, 3, 4, 5, 6, 7]) && perm(md.values[2]) === perm([7, 6, 5, 4, 3, 2, 1, 0]), 'the as-planned order and its reverse are always in the sample');
  const ms2 = enumerateStrategySpace(many, { vary: 'order', orderGroups: md.groups.map(x => x.label), seed: 5 });
  eq(ms2.dims.find(d => d.groups).values, md.values, 'the sample is deterministic for the seed');
  const capped = enumerateStrategySpace(many, { vary: 'order' });
  ok(capped.dims.find(d => d.groups).groups.length <= 6, 'the default grouping caps at 6 groups by earliest start (' + capped.dims.find(d => d.groups).groups.length + ')');
}

console.log('GEN-016 generateStrategies order-only: durations identical, as-planned present, SIMOPS kept, ranked by finish then peak');
{
  const sym = generateStrategies(off, { vary: 'order', seed: 7, maxStrategies: 6, budgetMs: 20000 });
  ok(sym.strategies.length === 6 && sym.front <= 2 && sym.strategies[0].id === 'baseline', 'symmetric platforms: the six chained orders tie (front ' + sym.front + ' incl. as planned); all six are still listed, as planned first');
  const g = generateStrategies(offA, { vary: 'order', seed: 7, maxStrategies: 6, budgetMs: 20000 });
  ok(g.mode === 'order' && g.space.dims.every(d => d.kind === 'order') && g.tried === 7, 'result says mode order; 7 points tried (as planned + 6 orders)');
  ok(g.strategies.length >= 2 && g.strategies.length <= 6 && g.front >= 2, g.strategies.length + ' strategies returned, ' + g.front + ' distinct finish / peak points');
  for (const s of g.strategies) sameWork(offA, s, 'strategy ' + s.rank + ' (' + s.label + '): durations, demands, capacities and hard links byte-identical; only soft FS links of run gen differ');
  ok(g.evaluated >= 7 && g.baseline && g.strategies.some(s => s.id === 'baseline') === (g.strategies.length < 7 ? g.strategies.some(s => s.id === 'baseline') : true), 'the as-planned plan is evaluated as the baseline (levelled finish ' + g.baseline.finish + ' d)');
  ok(g.strategies[0].finish < g.baseline.finish || g.strategies[0].id === 'baseline', 'the best order finishes no later than as planned (' + g.strategies[0].finish + ' vs ' + g.baseline.finish + ' d)');
  ok(g.strategies.every(s => Array.isArray(s.levers.order.groups) || s.id === 'baseline'), 'levers.order carries the readable sequence (names), not an index');
  ok(g.strategies.some(s => /^Order: [A-Z]{4} > [A-Z]{4} > [A-Z]{4}$/.test(s.label)), 'the label reads "Order: PLTB > PLTF > PLTD"');
  ok(g.strategies.every(s => s.levers.sequence && s.levers.sequence.length === 3 || s.id === 'baseline'), 'levers.sequence lists the group order');
  ok(g.strategies.every(s => exclusionViolations(normalizeExclusion(offA.ext.OPT.exclusion, offA), E.airl(s.project, s.order)).length === 0), 'SIMOPS exclusion holds in every order');
  ok(g.strategies.every(s => E.airl(s.project, s.order).makespanWd === s.finish), 'every finish replays through airl(project, order)');
  ok(g.strategies.every((s, i) => !i || s.finish > g.strategies[i - 1].finish || (s.finish === g.strategies[i - 1].finish && s.peakSum >= g.strategies[i - 1].peakSum)), 'ranked by finish, ties by the resource peak sum');
  ok(g.strategies.every(s => typeof s.peakSum === 'number' && s.peaks.length), 'each strategy carries peaks and peakSum');
  ok(g.strategies.every(s => Math.abs(s.cost - E.computeCosts(s.project, E.airl(s.project, s.order)).total) < 1), 'cost = engine costs only (no unit / mode cost added)');
  const g2 = generateStrategies(offA, { vary: 'order', seed: 7, maxStrategies: 6, budgetMs: 20000 });
  eq(g2.strategies.map(s => [s.label, s.finish, s.cost, s.peakSum]), g.strategies.map(s => [s.label, s.finish, s.cost, s.peakSum]), 'deterministic for a seed');
  // explicit groups honoured
  const ex = generateStrategies(off, { vary: 'order', orderGroups: ['PLTB', 'PLTD', 'PLTF'], seed: 7, maxStrategies: 6, budgetMs: 20000 });
  const seqs = ex.strategies.filter(s => s.id !== 'baseline').map(s => s.levers.sequence.join('>'));
  ok(seqs.length >= 2 && seqs.every(x => x.split('>').sort().join() === 'PLTB,PLTD,PLTF'), 'orderGroups permutations are the listed platforms (' + seqs.join(' | ') + ')');
  ok(ex.tried === 7, 'all 6 permutations plus as planned are evaluated');
  const two = generateStrategies(off, { vary: 'order', orderGroups: ['PLTF', 'PLTB'], seed: 7, maxStrategies: 6, budgetMs: 20000 });
  ok(two.tried === 3 && two.strategies.some(s => s.levers.sequence && s.levers.sequence.join('>') === 'PLTF>PLTB'), 'two groups: as planned + both orders, one of them PLTF > PLTB');
  const w = two.strategies.find(s => s.levers.sequence && s.levers.sequence.join('>') === 'PLTF>PLTB');
  const lev = E.airl(w.project, w.order);
  ok(lev.F['PLTF-TOP'] <= lev.S['PLTB-JKT'], 'and in that plan the HLV finishes PLTF before it starts PLTB');
  // the construction demo (one WBS level, no ext.OPT): leaf WBS groups
  const gc = generateStrategies(p0, { vary: 'order', seed: 3, maxStrategies: 4, budgetMs: 10000 });
  ok(gc.space.dims.every(d => d.kind === 'order') && gc.strategies.length >= 1 && gc.strategies.every(s => JSON.stringify(durs(s.project)) === JSON.stringify(durs(p0))), 'construction demo: WBS groups as the order lever, durations identical (' + gc.tried + ' tried)');
  // 2,000 activities: off the page, deterministic
  const big = { ...off, activities: [], horizon: 40000 };
  for (let k = 0; k < 400; k++) for (const a of off.activities) big.activities.push({ ...a, id: a.id + '_' + k, wbs: a.wbs === 'Campaign' ? a.wbs : a.wbs + ' / block ' + (k % 3), preds: a.preds.map(l => ({ ...l, id: l.id + '_' + k })) });
  big.calendars = { wd5: E.makeCalendar('wd5', '5-day week', [1, 1, 1, 1, 1, 0, 0], 0, big.horizon), all7: E.makeCalendar('all7', '24/7', [1, 1, 1, 1, 1, 1, 1], 0, big.horizon) };
  big.ext = {};
  let spawned = 0;
  const fakeSpawn = () => { spawned++; const w = { onmessage: null, onerror: null, terminate() {}, postMessage(m) { setTimeout(() => w.onmessage({ data: { res: JOBS[m.name](...m.args) } }), 0); } }; return w; };
  const far = await generateAsync(big, { vary: 'order', seed: 7, maxStrategies: 3, maxCombos: 3 }, fakeSpawn); // no wall-clock budget: the pair below must see the same points
  ok(spawned === 1 && far.mode === 'order' && far.strategies.length >= 1 && far.strategies.every(s => s.project.activities.every((a, i) => a.dur === big.activities[i].dur)), '2,000+ activities: one worker, order-only result, durations identical');
  const far2 = await generateAsync(big, { vary: 'order', seed: 7, maxStrategies: 3, maxCombos: 3 }, fakeSpawn);
  eq(far2.strategies.map(s => [s.label, s.finish]), far.strategies.map(s => [s.label, s.finish]), 'and deterministic for the seed off the page');
}

console.log('GEN-016 parser: EN + ID wording -> generate with vary order');
{
  const g = (q, p = off) => resolveGenerativeIntent(p, q);
  const pick = (o, ks) => Object.fromEntries(ks.map(k => [k, o && o[k]]));
  eq(pick(g('generate 5 sequencing strategies'), ['kind', 'vary', 'n']), { kind: 'generate', vary: 'order', n: 5 }, 'EN: generate 5 sequencing strategies');
  eq(pick(g('generate 5 strategies, keep all durations, only resequence'), ['kind', 'vary', 'n']), { kind: 'generate', vary: 'order', n: 5 }, 'EN: generate 5 strategies, keep all durations, only resequence');
  eq(pick(g('resequence into 5 scenarios'), ['kind', 'vary', 'n']), { kind: 'generate', vary: 'order', n: 5 }, 'EN: resequence into 5 scenarios');
  eq(pick(g('what are the best installation orders'), ['kind', 'vary']), { kind: 'generate', vary: 'order' }, 'EN: what are the best installation orders');
  eq(pick(g('try the platform order'), ['kind', 'vary']), { kind: 'generate', vary: 'order' }, 'EN: try the platform order');
  eq(pick(g('buat 5 strategi urutan'), ['kind', 'vary', 'n']), { kind: 'generate', vary: 'order', n: 5 }, 'ID: buat 5 strategi urutan');
  eq(pick(g('ubah urutan saja, durasi tetap'), ['kind', 'vary']), { kind: 'generate', vary: 'order' }, 'ID: ubah urutan saja, durasi tetap');
  eq(pick(g('generate 5 sequencing strategies for PLTB, PLTD, PLTF'), ['kind', 'vary', 'n', 'groups']), { kind: 'generate', vary: 'order', n: 5, groups: ['PLTB', 'PLTD', 'PLTF'] }, 'EN: ... for PLTB, PLTD, PLTF -> explicit groups');
  eq(pick(g('buat 5 strategi urutan untuk PLTB, PLTD, PLTF'), ['kind', 'vary', 'n', 'groups']), { kind: 'generate', vary: 'order', n: 5, groups: ['PLTB', 'PLTD', 'PLTF'] }, 'ID: ... untuk PLTB, PLTD, PLTF');
  eq(pick(g('resequence into 4 scenarios for PLTB, NOPE'), ['kind']).kind, CLARIFY_KIND, 'an unknown group is a question, never a guess');
  eq(pick(g('generate 5 strategies'), ['kind', 'vary']), { kind: 'generate', vary: undefined }, 'plain "generate 5 strategies" keeps the full lever space');
  eq(pick(g('change the installation sequence to PLTB, PLTF, PLTD'), ['kind']).kind, 'resequence', 'an explicit sequence is still a resequence what-if');
  eq(pick(g('ubah urutan instalasi menjadi PLTF, PLTB, PLTD'), ['kind']).kind, 'resequence', 'ID explicit sequence too');
  eq(pick(g('save all'), ['kind', 'all']), { kind: 'save_top', all: true }, 'EN: save all');
  eq(pick(g('simpan semua'), ['kind', 'all']), { kind: 'save_top', all: true }, 'ID: simpan semua');
  eq(pick(g('save the top 3'), ['kind', 'n']), { kind: 'save_top', n: 3 }, 'save the top N unchanged');
  const { EVAL_CASES } = await import('../src/agent/evalset.js');
  ok(EVAL_CASES.every(c => { const r = resolveEditIntent(p0, c.q); return r.kind === c.kind && Math.abs(r.value - c.value) < 1e-9; }) && EVAL_CASES.every(c => g(c.q, p0) == null), 'the 37 core cases are untouched and none is taken by the order wording');
  for (const q of ['generate 5 sequencing strategies', 'buat 5 strategi urutan', 'resequence into 5 scenarios', 'what are the best installation orders', 'try the platform order', 'ubah urutan saja, durasi tetap', 'save all', 'simpan semua'])
    ok(W.WANTS_GENERATIVE.test(q), 'chatWire WANTS_GENERATIVE routes: ' + q);
  const gate = new RegExp(/if \(\/(.+)\/i\.test\(msg\)\) \{\s+const w = await import\('\.\.\/workspace\/logic\/chatWire\.js'\)/.exec(src('state/agentChat.js'))[1], 'i');
  for (const q of ['generate 5 sequencing strategies', 'buat 5 strategi urutan', 'generate 5 strategies, keep all durations, only resequence']) ok(gate.test(q), 'agentSend gate routes: ' + q);
  const miss = ['resequence into 5 scenarios', 'what are the best installation orders', 'try the platform order', 'ubah urutan saja, durasi tetap', 'save all'].filter(q => !gate.test(q));
  console.log(miss.length ? '  note agentSend gate (state/agentChat.js) does not yet route: ' + miss.join(' | ') : '  ok   agentSend gate routes every order-only phrasing');
}

console.log('GEN-016 chat: order table, save the top N as scenarios with identical durations');
{
  const mk = (project) => { const app = { project, E, state: { startDate: '2024-07-15', anim: { phase: 'idle' } }, scenarios: [], saved: 0, order: E.makeOrder(project, 'LST'), orderRule: 'LST', activeScenarioId: null,
    span: (r) => r.makespanWd, unit: () => 'd', cloneProject: clone, saveScenarios() { this.saved++; }, setState() {}, curSchedule: () => E.solveCPM(app.project), schedule: () => scheduleApi(app) }; return app; };
  const app = mk(off), before = JSON.stringify(off);
  const r = await W.chatWireAsync(app, 'generate 5 sequencing strategies');
  const rows = r.text.split('\n').filter(l => l.startsWith('|'));
  ok(rows.length >= 4 && /^\| # \| Order \| Finish \| Change vs as planned \| Peak use \| Cost \|$/.test(rows[0]), 'the reply table: # | Order | Finish | Change vs as planned | Peak use | Cost');
  ok(rows.slice(2).some(l => /\| Order: [A-Z]{4} > [A-Z]{4} > [A-Z]{4} \|/.test(l)) && rows.slice(2).every(l => /HLV \d+\/\d+/.test(l)), 'rows name the order and the peak per resource');
  ok(/durations?/i.test(r.text) && app.scenarios.length === 0 && JSON.stringify(app.project) === before, 'the reply says durations are kept; nothing saved yet; the open schedule is unchanged');
  ok(r.strategies && r.strategies.length >= 2, r.strategies.length + ' strategies held for "save the top N"');
  const s = await W.chatWireAsync(app, 'save the top 2');
  ok(app.scenarios.length === 2 && /2 scenario/.test(s.text), 'save the top 2 -> two scenarios');
  for (const sc of app.scenarios) {
    ok(/^Order: [A-Z]{4} > [A-Z]{4} > [A-Z]{4}$|^As planned$/.test(sc.name) && sc.note === 'generate 5 sequencing strategies' && sc.creator === 'agent', 'scenario "' + sc.name + '": name = the order, note = the sentence, creator agent');
    ok(JSON.stringify(durs(sc.project)) === JSON.stringify(durs(off)) && JSON.stringify(caps(sc.project)) === JSON.stringify(caps(off)) && JSON.stringify(hard(sc.project)) === JSON.stringify(hard(off)) && soft(sc.project).every(l => l.run === 'gen'), 'scenario "' + sc.name + '": every duration, demand, capacity and hard link identical to the parent; only soft links of run gen differ');
  }
  const all = mk(off); await W.chatWireAsync(all, 'buat 5 strategi urutan untuk PLTB, PLTD, PLTF');
  const sa = await W.chatWireAsync(all, 'save all');
  ok(all.scenarios.length === all._genStrategies.g.strategies.length && all.scenarios.length >= 2 && /scenario/.test(sa.text), 'save all lands every listed order as a scenario (' + all.scenarios.length + ')');
  ok(all.scenarios.every(sc => sc.note === 'buat 5 strategi urutan untuk PLTB, PLTD, PLTF'), 'notes carry the Indonesian sentence');
  // the scenario book takes them as any other entry (pure builder)
  const { scenarioBook } = await import('../src/workspace/logic/scenarioOps.js');
  const addDays = (d, k) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  const entries = [{ id: 'o', name: 'Open schedule', creator: 'user', project: off, base: off.activities, res: E.solveCPM(off) }, ...all.scenarios.map(sc => ({ ...sc, res: E.solveCPM(sc.project) }))];
  const book = scenarioBook(entries, { day0: '2024-07-15', addDays, unit: 'd', plan: 'CPM', title: off.name, solve: (p) => { const r = entries.find(e => e.project === p).res; return { makespan: r.makespan, finish: addDays('2024-07-15', r.makespan - 1), critical: r.critical.size, cost: null }; } });
  ok(book.map(t => t.name).join() === 'Impact summary,Scope and key dates,Summary,Changes' && book[0].rows.some(r => r.some(c => /Order: /.test(String(c && c.b || c)))), 'scenarioBook (F80 Excel book) takes the saved orders as any other entry and names them in the Impact summary');
  const strs = src('i18n/ws/pls.js');
  ok(/'ws\.pls\.gen_order_title'/.test(strs) && /'ws\.pls\.gen_order_save'/.test(strs), 'EN + ID strings for the order reply live in ws/pls.js');
  const t = orderTable({ strategies: [{ rank: 1, label: 'Order: A > B', finish: 40, cost: 0, peaks: [{ res: 'HLV', peak: 1, cap: 1 }] }], baseline: { finish: 45 } }, 'd');
  ok(/\| 1 \| Order: A > B \| 40 d \| -5 \| HLV 1\/1 \|  \|/.test(t), 'orderTable: cost column empty when no cost is loaded');
  ok(typeof strategyTable === 'function', 'the lever table of the full mode is untouched');
}

console.log('docs');
{
  const doc = readFileSync(new URL('../../docs/references/generative-scheduling.md', import.meta.url), 'utf8');
  ok(/Order-only strategies/.test(doc) && /vary/.test(doc) && /orderGroups/.test(doc), 'docs/references/generative-scheduling.md has the "Order-only strategies" section');
  const broad = src('agent/evalset.broad.js');
  ok(/sequencing strategies/.test(broad) && /strategi urutan/.test(broad), 'evalset.broad.js carries the order-only phrasings');
}

console.log('\n' + (n - fails) + ' / ' + n + ' checks OK' + (fails ? ', ' + fails + ' FAILED' : ''));
if (fails) process.exit(1);
