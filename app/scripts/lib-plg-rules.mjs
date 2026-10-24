// PLG-030..033: sample engine rules (one per point) and an extension that ships them, shared by test:plg-engine and the UI walk
// (scripts/test-plg-engine-ui.mjs). Synthetic: "Acme Planning" is the demo author; no client data.
export const RULES = {
  // priority.rule as keys: most work content (duration x units) first; the host breaks ties by latest start
  workFirst: `const keys = {};
for (const a of input.activities) { let u = 0; for (const k in a.req) u += a.req[k]; keys[a.id] = -(a.dur * u); }
return { keys };`,
  // priority.rule as an order: latest start, then earliest start, then id (what the built-in LST gives)
  lstOrder: `const acts = input.activities.slice();
acts.sort((x, y) => x.LS - y.LS || x.ES - y.ES || (x.id > y.id ? 1 : -1));
return { order: acts.map(a => a.id) };`,
  // priority.rule from the host's seeded generator only
  seeded: `const keys = {}; for (const a of input.activities) keys[a.id] = ctx.rng(); return { keys };`,
  // check.pack: long activities and open starts, with drill-down ids
  checks: `const long = input.activities.filter(a => a.dur > 20).map(a => a.id);
const open = input.activities.filter(a => !a.preds.length && a.dur > 0).map(a => a.id);
return { checks: [
  { id: 'long', name: 'No activity longer than 20 days', status: long.length ? 'fail' : 'pass', metric: long.length, threshold: 0, ids: long, message: long.length + ' longer than 20 days' },
  { id: 'open-start', name: 'Work activities have a predecessor', status: open.length ? 'warn' : 'pass', metric: open.length, threshold: 0, ids: open, message: open.length + ' without a predecessor' },
] };`,
  // field.calc: work content = duration x units demanded
  work: `const values = {};
for (const a of input.activities) { let u = 0; for (const k in a.req) u += a.req[k]; values[a.id] = a.dur * u; }
return { name: 'Work content', type: 'number', values };`,
  // calendar.pack: a 5-day site week with two holidays
  holidays: `return { calendars: [{ id: 'site5', name: 'Site 5-day', week: [1, 1, 1, 1, 1, 0, 0], holidays: ['2024-07-17', '2024-07-24'] }] };`,
  // duration.model: a 20 % weather allowance, rounded up to whole working days
  weather: `const durations = {};
for (const a of input.activities) if (a.dur > 0) durations[a.id] = Math.ceil(a.dur * 1.2);
return { durations };`,
  // risk.model: -10 % / +50 % ranges on every work activity (o = ml = p gives a fixed one)
  ranges: `const inputs = {}, fixed = !!input.fixed;
for (const a of input.activities) if (a.dur > 0) inputs[a.id] = fixed ? { o: a.dur, ml: a.dur, p: a.dur } : { o: a.dur * 0.9, ml: a.dur, p: a.dur * 1.5, dist: 'tri' };
return { inputs };`,
  // cost.rule: duration x units x the resource rate
  cost: `const rate = {}; for (const r of input.resources) rate[r.id] = r.rate || 0;
const costs = {};
for (const a of input.activities) { let c = 0; for (const k in a.req) c += a.req[k] * (rate[k] || 0); costs[a.id] = a.dur * c; }
return { costs };`,
  // objective: ten per day of finish plus a tenth of the cost
  objective: `const scores = {}; for (const s of input.strategies) scores[s.id] = s.finish * 10 + s.cost / 10; return { scores };`,
  // import.format: "id;name;dur;preds" lines, preds as A1+A2 (finish to start)
  importCsv: `const lines = input.text.split('\\n').map(l => l.trim()).filter(l => l && l[0] !== '#');
const activities = lines.slice(1).map(l => { const [id, name, dur, preds] = l.split(';');
  return { id, name, dur: Number(dur), preds: preds ? preds.split('+').map(p => ({ id: p, type: 'FS', lag: 0 })) : [] }; });
return { project: { name: input.name.replace(/\\.[^.]*$/, ''), activities } };`,
  // export.format: the same "id;name;dur;preds" text
  exportCsv: `const rows = input.activities.map(a => [a.id, a.name, a.dur, a.preds.map(p => p.id).join('+')].join(';'));
return { name: 'plan.acme.txt', mime: 'text/plain', text: ['id;name;dur;preds', ...rows].join('\\n') + '\\n' };`,
};

// the bad ones: each must be refused and fall back to the built-in behaviour
export const BAD = {
  random: 'const keys = {}; for (const a of input.activities) keys[a.id] = Math.random(); return { keys };',
  date: 'const t = Date.now(); return { order: input.activities.map(a => a.id) };',
  newDate: 'return { order: input.activities.map(a => a.id), at: new Date().toISOString() };',
  timer: 'return new Promise(r => setTimeout(() => r({ order: input.activities.map(a => a.id) }), 1));',
  fetch: 'fetch("https://example.invalid/"); return { order: input.activities.map(a => a.id) };',
  hiddenRandom: 'const M = Math, k = "ran" + "dom", keys = {}; for (const a of input.activities) keys[a.id] = M[k](); return { keys };',
  hiddenCtor: 'const F = Reflect.get(Object.getPrototypeOf(() => 0), "constr" + "uctor"); const g = F("return this")(); return { order: input.activities.map(a => a.id), t: typeof g["set" + "Time" + "out"] };',
  loop: 'while (true) { } ',
  throws: 'throw new Error("rule broke");',
  schema: 'return { order: [input.activities[0].id] };',
  notObject: 'return 42;',
};

const enc = (s) => new TextEncoder().encode(s);
/** An extension package (manifest + files) shipping the given rules: [{ id, point, name, code }]. */
export function rulePackage(rules, { key = 'acme.rules', version = '1.0.0', name = 'Acme engine rules' } = {}) {
  return {
    manifest: { key, name, version, apps: ['solvarium'], author: { name: 'Acme Planning', verified: false }, scopes: [],
      engine: rules.map(r => ({ id: r.id, name: r.name, point: r.point, file: 'rules/' + r.id + '.js' })) },
    files: Object.fromEntries(rules.map(r => ['rules/' + r.id + '.js', enc(r.code)])),
  };
}
export const ALL_POINT_RULES = [
  { id: 'work-first', name: 'Work content first', point: 'priority.rule', code: RULES.workFirst },
  { id: 'lst-order', name: 'Latest start (as an order)', point: 'priority.rule', code: RULES.lstOrder },
  { id: 'checks', name: 'Acme check pack', point: 'check.pack', code: RULES.checks },
  { id: 'work', name: 'Work content', point: 'field.calc', code: RULES.work },
  { id: 'holidays', name: 'Site holidays', point: 'calendar.pack', code: RULES.holidays },
  { id: 'weather', name: 'Weather allowance', point: 'duration.model', code: RULES.weather },
  { id: 'ranges', name: 'Three-point ranges', point: 'risk.model', code: RULES.ranges },
  { id: 'cost', name: 'Crew cost', point: 'cost.rule', code: RULES.cost },
  { id: 'objective', name: 'Finish and cost score', point: 'objective', code: RULES.objective },
  { id: 'import-csv', name: 'Acme plan text', point: 'import.format', code: RULES.importCsv },
  { id: 'export-csv', name: 'Acme plan text', point: 'export.format', code: RULES.exportCsv },
];
