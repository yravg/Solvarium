// Scenario tools (BRG-5): many what-if scenarios from an option matrix, run, ranked and written as the planner's Excel scenario book.
// A scenario set (s-xxxxxxxx in the workspace) = factors x options; each scenario picks one option per factor and is staged as a project of its own
// (parent = the base project), so every other tool (cpm, export, chart, health) works on it. A weather option adds a "<scenario> <weather>" variant
// per scenario; the book pairs them (scenarioOps.weatherPairs) for the standby and LD comparison columns.
// The book reuses the app's writer: an Options sheet (the matrix with √ / X per scenario and the results), the scenarioOps tables (Impact summary,
// Scope and key dates, Summary, Changes), then one vessel-Gantt sheet per scenario; with a template (a Gantt workbook from the inbox) each
// scenario sheet is a copy of the template's schedule sheet in its own styles and row layout (io/xlsxGantt.js scenariosToGanttWorkbook).
import { readFileSync } from 'node:fs';
import { scenariosToGanttWorkbook, addDays } from '../../app/src/io/xlsxGantt.js';
import { scenarioBook, keyDates } from '../../app/src/workspace/logic/scenarioOps.js';
import { rankScenarios } from '../../app/src/workspace/logic/scenarioRank.js';
import { fail } from './core.mjs';
import { obj, out, str, int, num, bool, arr, PROJECT, ann, CHANGE, PLAN, MAX_INLINE, load, stage, plan, planOut, finishOf, applyChanges } from './tools.mjs';

export const MAX_SCENARIOS = 64;
const SET = str('Scenario set id (from solv.scenario.generate), like s-1a2b3c4d', { pattern: '^s-[0-9a-f]{8}$' });
const SCEN_ENGINE = { type: 'string', enum: ['airl', 'cpm'], default: 'airl', description: 'airl = resource-levelled dates (vessels and crews can do one job at a time); cpm = logic only' };
const OPTION = obj({ name: str('Option name, as in the scenario matrix', { minLength: 1, maxLength: 60 }), note: str('Why / assumption', { maxLength: 300 }), changes: arr(CHANGE, 'Changes this option makes (none = the reference option)', { maxItems: 100, default: [] }) }, ['name']);
const FACTOR = obj({ name: str('Factor name (material, route, vessel, spread, window ...)', { minLength: 1, maxLength: 60 }), options: arr(OPTION, 'Options; the first is the reference', { minItems: 1, maxItems: 12 }) }, ['name', 'options']);
const WEATHER = obj({ name: str('Variant suffix, e.g. WOW or with monsoon', { minLength: 1, maxLength: 20, default: 'WOW' }), note: str('Assumption', { maxLength: 300 }), changes: arr(CHANGE, 'Weather changes applied on top of each scenario', { minItems: 1, maxItems: 100 }) }, ['changes']);
const MONEY = { ldRate: num('Liquidated damages per day late on a key date', { minimum: 0, default: 0 }), standbyRate: num('Standby cost per day', { minimum: 0, default: 0 }), currency: str('Currency label', { maxLength: 8, default: 'USD' }) };
const GENERATE_IN = { project: PROJECT, name: str('Name of the scenario set', { maxLength: 80 }), factors: arr(FACTOR, 'The option matrix', { minItems: 1, maxItems: 8 }), combos: arr(arr({ type: 'integer', minimum: 0 }, 'One option index per factor'), 'Scenarios to build (default: every combination, the all-reference one first)', { maxItems: MAX_SCENARIOS }), weather: WEATHER };
const SCEN_ROW = out({ n: int('scenario number'), name: str('name'), project: str('staged project id'), options: { type: 'object', description: 'factor -> option' }, variantOf: { type: ['string', 'null'] }, edits: int('edit count') }, ['n', 'name', 'project']);

function combosOf(factors, combos) {
  if (combos && combos.length) {
    for (const c of combos) if (c.length !== factors.length || c.some((k, i) => k >= factors[i].options.length)) fail('invalid_input', 'combo ' + JSON.stringify(c) + ' needs one option index per factor, inside its options');
    return combos;
  }
  let all = [[]];
  for (const f of factors) all = all.flatMap(c => f.options.map((o, k) => [...c, k]));
  return all; // the all-reference combination comes first
}

export function generate(a, ws, onProgress) {
  const { rec, p } = load(ws, a.project), list = combosOf(a.factors, a.combos);
  const total = list.length * (a.weather ? 2 : 1);
  if (total > MAX_SCENARIOS) fail('invalid_input', total + ' scenarios; at most ' + MAX_SCENARIOS + ' (list the combos to build, or drop an option)');
  const setId = ws.newId('s'), scenarios = [];
  const make = (name, changes, extra) => {
    const { edits, after } = changes.length ? applyChanges(p, rec, changes) : { edits: [], after: p };
    const id = stage(ws, after, { name, format: rec.format, startDate: rec.startDate, dataDate: rec.dataDate, parent: a.project, note: 'scenario of ' + setId + (extra.note ? ': ' + extra.note : ''), order: rec.order }).id;
    scenarios.push({ n: scenarios.length + 1, name, project: id, edits: edits.length, ...extra });
    return id;
  };
  list.forEach((c, i) => {
    const opts = c.map((k, f) => a.factors[f].options[k]), changes = opts.flatMap(o => o.changes || []);
    const note = opts.map(o => o.note).filter(Boolean).join('; ');
    const name = 'Scenario ' + (i + 1), options = Object.fromEntries(c.map((k, f) => [a.factors[f].name, a.factors[f].options[k].name]));
    const base = make(name, changes, { options, combo: c, variantOf: null, note });
    if (onProgress) onProgress(scenarios.length, total, 'built ' + scenarios.length + ' of ' + total);
    if (a.weather) {
      make(name + ' ' + a.weather.name, [...changes, ...a.weather.changes], { options, combo: c, variantOf: base, note: a.weather.note || a.weather.name });
      if (onProgress) onProgress(scenarios.length, total, 'built ' + scenarios.length + ' of ' + total);
    }
  });
  const set = { name: a.name || rec.name + ' scenarios', base: a.project, created: new Date().toISOString(), factors: a.factors.map(f => ({ name: f.name, options: f.options.map(o => ({ name: o.name, note: o.note || null, changes: (o.changes || []).length })) })), weather: a.weather ? { name: a.weather.name, note: a.weather.note || null } : null, scenarios };
  ws.save(setId, set);
  return { setId, set };
}

const costOf = (p, res) => { // direct spread cost: working days x demand x day rate of each resource
  const rate = new Map((p.resources || []).map(r => [r.id, +r.rate || 0])); let c = 0;
  for (const x of p.activities) for (const [r, q] of Object.entries(x.req || {})) c += (x.dur || 0) * q * (rate.get(r) || 0);
  return Math.round(c);
};

export function run(a, ws, onProgress) {
  const set = ws.load(a.set), { rec: baseRec, p: baseP } = load(ws, set.base);
  const keys = keyDates(baseP, null, baseRec.startDate, addDays);
  const entries = set.scenarios.map((s, i) => {
    const { rec, p } = load(ws, s.project), res = plan(p, a.engine, rec);
    if (onProgress) onProgress(i + 1, set.scenarios.length, 'planned ' + (i + 1) + ' of ' + set.scenarios.length);
    return { ...s, rec, p, res };
  });
  const done = (e, id) => { const F = e.res.F[id], S = e.res.S[id]; return F == null ? null : addDays(e.rec.startDate, Math.max(S, F - 1)); };
  const days = (x, y) => Math.round((Date.parse(x) - Date.parse(y)) / 864e5);
  const ref = entries[0];
  const rows = entries.map(e => {
    const kd = keys.map(k => { const d = done(e, k.act), fl = d && k.contract ? days(k.contract, d) : null; return { key: k.name, activity: k.act, contract: k.contract, completion: d, floatDays: fl, ld: fl == null ? 0 : Math.max(0, -fl) * a.ldRate }; });
    const ld = kd.reduce((s, k) => s + k.ld, 0), cost = costOf(e.p, e.res);
    return { n: e.n, name: e.name, project: e.project, options: e.options || {}, variantOf: e.variantOf || null, plan: planOut(e.rec, e.res, a.engine), deltaDays: e.res.makespan - ref.res.makespan, keyDates: kd, ldExposure: ld, spreadCost: cost, totalCost: cost + ld };
  });
  return { entries, rows, keys };
}

export function rank(a, ws, ran = run(a, ws)) {
  const by = new Map(ran.entries.map((e, i) => [e.p, ran.rows[i]]));
  const r = rankScenarios(ran.entries.map(e => ({ name: e.name, project: e.p })), p => ({ makespan: by.get(p).plan.makespan }), p => by.get(p).totalCost, a.weights || {});
  return r.map(x => ({ rank: x.rank, name: x.name, makespan: x.finish, deltaDays: x.delta, totalCost: x.cost, costDelta: x.costDelta, score: Math.round(x.score * 1000) / 1000, best: x.best }));
}

function optionsTable(set, ran, ranked) {
  const tick = (s, f, k) => (s.combo && s.combo[f] === k ? '√' : 'X'), rk = new Map(ranked.map(r => [r.name, r.rank]));
  const S = set.scenarios, head = [{ b: 'Factor' }, { b: 'Option' }, ...S.map(s => ({ b: s.name }))], rows = [[{ b: 'Scenario options · ' + set.name }], ['√ = the scenario takes this option, X = it does not. The first option of each factor is the reference.' + (set.weather ? ' Weather variants (' + set.weather.name + ') carry the options of their scenario.' : '')], [], head];
  set.factors.forEach((f, i) => f.options.forEach((o, k) => rows.push([k ? '' : { b: f.name }, o.name + (o.note ? ' (' + o.note + ')' : ''), ...S.map(s => tick(s, i, k))])));
  if (set.weather) rows.push([{ b: 'Weather' }, set.weather.name + (set.weather.note ? ' (' + set.weather.note + ')' : ''), ...S.map(s => (s.variantOf ? '√' : 'X'))]);
  rows.push([], [{ b: 'Result' }, { b: 'Engine' }, ...S.map(s => ({ b: s.name }))]);
  const R = ran.rows, eng = R[0].plan.engine.toUpperCase();
  rows.push(['Finish', eng, ...R.map(r => ({ d: r.plan.finish }))], ['Duration (d)', eng, ...R.map(r => r.plan.makespan)], ['Change vs ' + R[0].name + ' (d)', eng, ...R.map(r => r.deltaDays)],
    ['Spread cost', '', ...R.map(r => r.spreadCost)], ['LD exposure', '', ...R.map(r => r.ldExposure)], ['Total cost', '', ...R.map(r => r.totalCost)], ['Rank (finish and cost)', '', ...R.map(r => rk.get(r.name) ?? '')]);
  for (const [j, k] of (R[0].keyDates || []).entries()) rows.push([j ? '' : { b: 'Key dates' }, k.key + (k.contract ? ' (contract ' + k.contract + ')' : ''), ...R.map(r => (r.keyDates[j].completion ? { d: r.keyDates[j].completion } : 'removed'))]);
  return { name: 'Options', rows, widths: [26, 46, ...S.map(() => 16)] };
}

export function book(a, ws, remote) {
  const set = ws.load(a.set), ran = run(a, ws), ranked = rank(a, ws, ran), { rec } = load(ws, set.base);
  const entries = ran.entries.map(e => ({ id: e.project, name: e.name, project: e.p, res: e.res, base: ran.entries[0].p.activities, variantOf: e.variantOf || undefined, variant: e.variantOf ? 'weather' : undefined, note: e.note || '', parentName: e.n > 1 ? ran.entries[0].name : '', creator: 'solv bridge', dataDate: rec.dataDate || '' }));
  const byP = new Map(entries.map(e => [e.project, e]));
  const solve = p => { const e = byP.get(p); return { makespan: e.res.makespan, finish: finishOf(rec, e.res.makespan), critical: e.res.critical ? e.res.critical.size ?? 0 : 0, cost: costOf(p, e.res) }; };
  const tables = [optionsTable(set, ran, ranked), ...scenarioBook(entries, { keys: ran.keys, solve, unit: 'd', day0: rec.startDate, addDays, rate: a.ldRate, standbyRate: a.standbyRate, currency: a.currency, title: set.name, plan: a.engine === 'cpm' ? 'CPM' : 'AIRL' })];
  let template = null;
  if (a.template) { if (remote) fail('forbidden', 'a remote caller sends templateBase64; the inbox is local only'); template = new Uint8Array(readFileSync(ws.inboxFile(a.template))); }
  else if (a.templateBase64) template = new Uint8Array(Buffer.from(a.templateBase64, 'base64'));
  const warnings = [], o = scenariosToGanttWorkbook(entries, { day0: rec.startDate, title: set.name, tables, template, warnings });
  const f = ws.write(set.name, 'xlsx', Buffer.from(o.buf));
  const res = { file: f.file, path: remote ? null : f.path, bytes: f.bytes, sheets: o.sheets, template: o.template, scenarios: entries.length, best: ranked[0] ? ranked[0].name : null, warnings };
  if (a.inline || remote) { if (f.bytes > MAX_INLINE) fail('invalid_input', 'the book is ' + f.bytes + ' bytes; inline answers stop at ' + MAX_INLINE); res.base64 = Buffer.from(o.buf).toString('base64'); }
  return res;
}

const RUN_ROW = out({ n: int('number'), name: str('name'), project: str('staged project'), options: { type: 'object' }, variantOf: { type: ['string', 'null'] }, plan: PLAN, deltaDays: int('vs the first scenario'), keyDates: arr(out({ key: str('key date'), activity: str('activity'), contract: { type: ['string', 'null'] }, completion: { type: ['string', 'null'] }, floatDays: { type: ['integer', 'null'] }, ld: num('LD') })), ldExposure: num('LD exposure'), spreadCost: num('direct spread cost'), totalCost: num('spread + LD') }, ['n', 'name', 'plan']);
const RANK_ROW = out({ rank: int('1 = best'), name: str('name'), makespan: int('days'), deltaDays: int('vs first'), totalCost: { type: ['number', 'null'] }, costDelta: { type: ['number', 'null'] }, score: num('0 best'), best: { type: 'boolean' } }, ['rank', 'name']);
const BOOK_OUT = out({ file: str('file in the out folder'), path: { type: ['string', 'null'] }, bytes: int('size'), sheets: arr({ type: 'string' }), template: { type: 'boolean' }, scenarios: int('scenario sheets'), best: { type: ['string', 'null'] }, warnings: arr({ type: 'string' }), base64: str('the workbook, when inline') }, ['file', 'sheets']);
const BOOK_IN = { engine: SCEN_ENGINE, ...MONEY, template: str('A Gantt workbook in the inbox whose schedule sheet each scenario copies (local only)', { maxLength: 128 }), templateBase64: str('The same template as base64', { maxLength: 42e6 }), inline: bool('Return the workbook as base64 too', false) };
const listOut = ws => ws.list('s').map(id => { const s = ws.load(id); return { set: id, name: s.name, base: s.base, created: s.created, scenarios: s.scenarios.length, factors: s.factors.map(f => f.name) }; }).sort((x, y) => (x.created < y.created ? 1 : -1));

export const scenarioTools = [
  {
    name: 'solv.scenario.generate', since: '1.0.0', title: 'Build scenarios from an option matrix', annotations: ann.STAGE,
    description: 'Build many what-if scenarios of a staged project from factors and their options (material, route, vessel, spread, window ...): every combination (or the combos listed), each staged as its own project, plus an optional weather variant per scenario. Each option carries changes, structured or in plain words. At most ' + MAX_SCENARIOS + ' scenarios.',
    input: obj(GENERATE_IN, ['project', 'factors']),
    output: out({ set: str('scenario set id'), name: str('name'), base: str('base project'), scenarios: arr(SCEN_ROW) }, ['set', 'scenarios']),
    run(a, { ws }) { const { setId, set } = generate(a, ws); return { set: setId, name: set.name, base: set.base, scenarios: set.scenarios.map(({ combo, note, ...s }) => s) }; },
  },
  {
    name: 'solv.scenario.list', since: '1.0.0', title: 'Scenario sets', annotations: ann.RO,
    description: 'The scenario sets in the bridge workspace, newest first; with set, that set\'s factors, options and scenarios.',
    input: obj({ set: SET }),
    output: out({ sets: arr(out({ set: str('id'), name: str('name'), base: str('base project'), created: str('time'), scenarios: int('count'), factors: arr({ type: 'string' }) })), detail: { type: 'object' } }, ['sets']),
    run(a, { ws }) { return { sets: listOut(ws), ...(a.set ? { detail: ws.load(a.set) } : {}) }; },
  },
  {
    name: 'solv.scenario.run', since: '1.0.0', title: 'Run a scenario set', annotations: ann.RO,
    description: 'Plan every scenario of a set (AIRL levelled by default): finish, change against the first scenario, each key date (finish-constrained milestones) with its completion, float and LD exposure, the direct spread cost (days x demand x day rate) and the total.',
    input: obj({ set: SET, engine: SCEN_ENGINE, ldRate: MONEY.ldRate }, ['set']),
    output: out({ set: str('id'), engine: str('engine'), scenarios: arr(RUN_ROW) }, ['scenarios']),
    run(a, { ws }) { return { set: a.set, engine: a.engine, scenarios: run(a, ws).rows }; },
  },
  {
    name: 'solv.scenario.rank', since: '1.0.0', title: 'Rank scenarios', annotations: ann.RO,
    description: 'Rank the scenarios of a set on finish and total cost (spread cost + LD exposure), each min-max normalised and weighted; best first.',
    input: obj({ set: SET, engine: SCEN_ENGINE, ldRate: MONEY.ldRate, weights: obj({ finish: num('weight of the finish', { minimum: 0, default: 1 }), cost: num('weight of the cost', { minimum: 0, default: 1 }) }) }, ['set']),
    output: out({ ranking: arr(RANK_ROW) }, ['ranking']),
    run(a, { ws }) { return { ranking: rank(a, ws) }; },
  },
  {
    name: 'solv.scenario.book', since: '1.0.0', title: 'Excel scenario book', annotations: ann.STAGE,
    description: 'Write the scenario set as one Excel workbook: Options (the matrix with √ / X per scenario and the results), Impact summary (key dates, float, LD exposure, standby, weather comparison, live formulas), Scope and key dates, Summary, Changes, then one vessel-Gantt sheet per scenario (one row per vessel, daily columns). A template workbook makes every scenario sheet a copy of its schedule sheet.',
    input: obj({ set: SET, ...BOOK_IN }, ['set']),
    output: BOOK_OUT,
    run(a, { ws, remote }) { return book(a, ws, remote); },
  },
  {
    name: 'solv.scenario.study', since: '1.0.0', title: 'Scenario study in one call', annotations: ann.STAGE,
    description: 'generate + run + rank + book in one call: from a staged project and an option matrix to the ranked scenarios and the Excel scenario book.',
    input: obj({ ...GENERATE_IN, ...BOOK_IN, weights: obj({ finish: num('weight of the finish', { minimum: 0, default: 1 }), cost: num('weight of the cost', { minimum: 0, default: 1 }) }) }, ['project', 'factors']),
    output: out({ set: str('scenario set id'), scenarios: arr(RUN_ROW), ranking: arr(RANK_ROW), book: BOOK_OUT }, ['set', 'scenarios', 'ranking', 'book']),
    run(a, { ws, remote, onProgress }) {
      const note = typeof onProgress === 'function' ? onProgress : null;
      const { setId, set } = generate(a, ws, note ? (done, total, message) => note(done, total * 2 + 1, message) : undefined);
      const n = set.scenarios.length, span = n * 2 + 1, b = { ...a, set: setId };
      const ran = run(b, ws, note ? (done, _total, message) => note(n + done, span, message) : undefined);
      const ranking = rank(b, ws, ran);
      if (note) note(n * 2, span, 'writing the book');
      const bookOut = book(b, ws, remote);
      if (note) note(span, span, 'book');
      return { set: setId, scenarios: ran.rows, ranking, book: bookOut };
    },
  },
];
