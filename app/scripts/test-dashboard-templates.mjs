// DSH step 4: built-in templates, applyTemplate, Spider Mode templates (templates.js), data-driven suggestions (suggest.js) and template
// files (saveAsTemplate / export / import). Node, no browser. Runs on the construction demo the way test-dashboard.mjs builds it.
// Usage: node scripts/test-dashboard-templates.mjs
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import { normalizeDescription, GRID_COLS } from '../src/dashboard/describe.js';
import { CATALOGUE } from '../src/dashboard/catalogue.js';
import { evaluateQuery } from '../src/dashboard/query.js';
import { TEMPLATES, applyTemplate, templatesFromModes, saveAsTemplate, exportTemplateFile, importTemplateFile } from '../src/dashboard/templates.js';
import { suggestWidgets, suggestTemplates } from '../src/dashboard/suggest.js';
import { priceProject, emptyInputs } from '../src/analysis/timecost/costs.js';
import { emptyFunding, addTranche } from '../src/workspace/logic/finance.js';
import { runHealth } from '../src/agent/dcma.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const START = '2024-07-15', DAY0 = Date.UTC(2024, 6, 15);

// ---------------------------------------------------------------- the construction demo with materials, funding and a cost plan (as test-dashboard.mjs)
const base = E.buildConstruction();
const F59 = { v: 1, materials: [{ id: 'M1', code: 'CON', name: 'Concrete', unit: 'm3', type: 'consumable', opening: 50 }, { id: 'M2', code: 'STL', name: 'Steel', unit: 't', type: 'consumable', opening: 10 }],
  entries: [{ id: 'N1', kind: 'activity', obj: 'A5', mat: 'M1', mode: 'fixed', qty: 40, timing: 'even' }, { id: 'N2', kind: 'activity', obj: 'A9', mat: 'M1', mode: 'fixed', qty: 60, timing: 'start' },
    { id: 'N3', kind: 'activity', obj: 'A11', mat: 'M2', mode: 'fixed', qty: 25, timing: 'finish' }],
  deliveries: [{ id: 'D1', mat: 'M1', date: '2024-08-20', qty: 80 }, { id: 'D2', mat: 'M2', date: '2024-09-10', qty: 30 }] };
let fund = emptyFunding();
for (const [date, amount] of [['2024-07-15', 200], ['2024-09-02', 300], ['2024-10-15', 250]]) fund = addTranche(fund, { date, amount }).model;
const P = { ...base, ext: { F59 } };                                   // no financing: D02 "Needs data" case
const PF = { ...base, ext: { F59, F64: { ...fund, limit: { amount: 0, period: 'month' } } } };
const cpm = E.solveCPM(P);
const rate = Object.fromEntries(P.resources.map(r => [r.id, r.rate || 0]));
const lumpSums = P.activities.map(a => ({ act: a.id, amount: Object.entries(a.req || {}).reduce((s, [k, u]) => s + u * (rate[k] || 0) * a.dur, 0) / 1000 })).filter(l => l.amount > 0);
const priced = priceProject(P, cpm, { ...emptyInputs(), lumpSums }, null).per;
// a baseline: the same network with every duration a fifth shorter, so the forecast runs late against it
const blProject = { ...P, activities: P.activities.map(a => ({ ...a, dur: Math.floor(a.dur * 0.8) })) }, baseline = E.solveCPM(blProject);
const ctx = { priced, startIso: START, day0: DAY0, baseline, baselineName: 'BL1' };
const plain = { ...base, ext: {} }, noCost = { startIso: START, day0: DAY0 };

console.log('templates: the D02 gallery, in its order, without the company sample');
const D02 = ['Executive project summary', 'Portfolio / PMO status', 'Milestone tracker', 'Delay / constraint analysis', 'Cost: budget vs actual', 'Cash flow and funding',
  'Daily / weekly site board', 'Progress grid by WBS', 'Look-ahead and actions', 'Resource and risk performance', 'KPI scorecard', 'DCMA health', 'EVA pack', 'Monte Carlo risk',
  'Cost Modes 035 · 037 · 550-570', 'Resources Modes 050-060', 'Materials Modes 045-110'];
eq(TEMPLATES.map(t => t.name), D02, '17 built-ins with the D02 names in the D02 order');
ok(!TEMPLATES.some(t => /client report/i.test(t.name)), 'the "By your company" sample is not built in');
eq(TEMPLATES.filter(t => t.source === 'By Solvarium').length, 14, '14 By Solvarium (D02 source filter)');
eq(TEMPLATES.filter(t => t.source === 'By Spider Mode').map(t => t.name), D02.slice(14), '3 By Spider Mode');
eq(new Set(TEMPLATES.map(t => t.id)).size, 17, 'template ids are unique');
eq(TEMPLATES.find(t => t.name === 'Executive project summary').description, 'KPI strip, banana, % gauge, milestones, DCMA, notes', 'D02 card description');
const catIds = new Set(CATALOGUE.map(c => c.id));
for (const t of TEMPLATES) {
  ok(t.widgets.length > 0 && typeof t.purpose === 'string' && t.purpose, t.name + ': widgets and a purpose');
  ok(t.widgets.every(w => { const r = normalizeDescription(w); return r.ok && JSON.stringify(r.value) === JSON.stringify(w); }), t.name + ': every widget is a normalized description');
  ok(t.widgets.every(w => w.form === 'notes' || catIds.has(w.catalogue)), t.name + ': every widget is a catalogue row (or a notes box)');
  ok(t.widgets.every(w => w.layout.x + w.layout.w <= GRID_COLS), t.name + ': fits the 12 columns');
  // no two widgets overlap on the grid
  const cells = new Set(); let clash = false;
  for (const w of t.widgets) for (let x = w.layout.x; x < w.layout.x + w.layout.w; x++) for (let y = w.layout.y; y < w.layout.y + w.layout.h; y++) { const k = x + ',' + y; if (cells.has(k)) clash = true; cells.add(k); }
  ok(!clash, t.name + ': no overlapping tiles');
  ok(t.widgets.filter(w => w.form === 'pie').every(w => w.query.source === 'activities' || w.query.source === 'dcma'), t.name + ': a doughnut is only a gauge (a share)');
}
// study grid: a KPI strip (kpi tiles filling the top row) leads wherever a template has one, the detail table comes last
for (const t of TEMPLATES) {
  const kpis = t.widgets.filter(w => w.form === 'kpi' && w.layout.h <= 2);
  if (kpis.length && kpis[0].layout.y === 0) ok(t.widgets.filter(w => w.layout.y === 0).every(w => w.form === 'kpi') && kpis.filter(w => w.layout.y === 0).reduce((s, w) => s + w.layout.w, 0) === GRID_COLS, t.name + ': KPI strip on top, full width');
  const tables = t.widgets.filter(w => w.form === 'table'), maxY = Math.max(...t.widgets.map(w => w.layout.y));
  if (tables.length) ok(tables.some(w => w.layout.y === maxY), t.name + ': detail table in the last row');
}

console.log('applyTemplate: every built-in applies on the demo; a widget without data says why and where');
for (const t of TEMPLATES) for (const [label, proj, c] of [['demo', P, ctx], ['funded', PF, ctx], ['no costs', plain, noCost]]) {
  const { page, missing } = applyTemplate(t, proj, cpm, c);
  ok(page.title === t.name && page.widgets.length === t.widgets.length, t.name + ' / ' + label + ': a page with every widget');
  eq(page.filters, { wbs: 'All', phase: 'All', responsible: 'All', period: 'week' }, t.name + ' / ' + label + ': the page shape filters');
  for (const w of page.widgets) {
    const r = evaluateQuery(proj, cpm, w.query, c), has = r.series.length > 0 || r.text != null, m = missing.find(x => x.widget === w.id);
    ok(has ? !m : !!(m && m.why && m.title), t.name + ' / ' + label + ' / ' + w.title + ': ' + (has ? 'has data' : 'missing with a reason (' + (m && m.why) + ')'));
  }
}
{
  const cash = TEMPLATES.find(t => t.name === 'Cash flow and funding'), r = applyTemplate(cash, P, cpm, ctx);
  eq(cash.widgets.length, 5, 'Cash flow and funding has 5 widgets (D02 "Needs data")');
  eq(r.missing.map(m => m.title).sort(), ['Cash flow', 'Financing flow'], 'without financing: 560 and 570 are missing (D02: 2 of 5)');
  ok(r.missing.every(m => m.why === 'No financing entered (F64)' && m.where === 'Resources · Finance (F64)'), 'they say what is missing and where to enter it');
  eq(applyTemplate(cash, PF, cpm, ctx).missing, [], 'with financing tranches nothing is missing');
  const a = applyTemplate(cash, P, cpm, ctx), b = applyTemplate(cash, P, cpm, ctx);
  ok(a.page !== b.page && a.page.widgets[0] !== b.page.widgets[0] && a.page.widgets[0] !== cash.widgets[0], 'each apply gives a fresh page (no shared objects with the template)');
  const costs = applyTemplate(TEMPLATES.find(t => t.name === 'Cost: budget vs actual'), plain, cpm, noCost);
  ok(costs.missing.length && costs.missing.every(m => m.where === 'Costs (F42)'), 'no costs: the cost widgets point at Costs (F42)');
}

console.log('templatesFromModes: imported Spider Modes become By Spider Mode templates');
{
  const pane = (id, source, extra = {}) => ({ v: 1, id, title: 'Pane ' + id, form: 'histogram', query: { source, period: 'week', cumulative: false, raw: { Diag: { Style: 64 } } }, options: { followFilters: true }, ...extra });
  const SPMODES = { modes: [{ code: '035', name: 'Project cost histogram', panes: [pane('035-1', 'cost'), pane('035-2', 'cost'), { id: 'bad', form: 'radar', query: { source: 'cost' } }] },
    { code: '010', name: 'Activity list', panes: [] }, { code: '110', name: 'IN x OUT', panes: [pane('110-1', 'material')] }, null, 'junk', { code: '', panes: 'x' },
    { code: '035', name: 'Duplicate code', panes: [pane('d-1', 'cost')] }, { code: { x: 1 }, name: 'Object code', panes: [pane('o-1', 'cost')] }] };
  const tm = templatesFromModes(SPMODES);
  eq(tm.map(t => t.name), ['Mode 035 Project cost histogram', 'Mode 110 IN x OUT'], 'one template per Mode with panes; Gantt-only Modes, junk, a repeated code and an object code skipped');
  ok(tm.every(t => t.source === 'By Spider Mode' && t.purpose === 'Spider Modes'), 'source By Spider Mode');
  eq(tm[0].widgets.map(w => w.id), ['035-1', '035-2'], 'an invalid pane is dropped, the rest kept in order');
  eq(tm[0].widgets.map(w => w.layout), [{ x: 0, y: 0, w: 12, h: 4 }, { x: 0, y: 4, w: 12, h: 4 }], 'panes stack full width, as on the Gantt');
  eq(tm[0].widgets[0].query.raw, { Diag: { Style: 64 } }, 'raw Spider data rides along');
  ok(applyTemplate(tm[0], P, cpm, ctx).page.widgets.length === 2, 'a Mode template applies like a built-in');
  for (const bad of [undefined, null, 'x', 7, { modes: 'x' }, { modes: [1, 2] }]) eq(templatesFromModes(bad), [], 'defensive read: ' + JSON.stringify(bad));
}

console.log('suggestWidgets: driven by the data, each with a why');
{
  const s = suggestWidgets(P, cpm, ctx), by = Object.fromEntries(s.suggested.map(x => [x.catalogue, x]));
  ok(s.suggested.every(x => x.title && x.why && catIds.has(x.catalogue)), 'every suggestion names a catalogue row and says why');
  // rule: DCMA failures -> the DCMA bar with the count
  const numbered = runHealth(P, cpm).filter(f => f.no != null), fails = numbered.filter(f => f.status === 'fail');
  ok(fails.length ? by.C36 && by.C36.why.startsWith(fails.length + ' of ' + numbered.length + ' check') : !by.C36, 'DCMA bar iff a numbered check fails, with the count');
  eq(by.C36 && by.C36.why, '1 of 14 checks fails (Lags 3 / 41 (7.3%))', 'fixed check on the demo: Lags is the one failing DCMA check');
  // rule: labour over availability in some weeks -> labour histogram
  const overWeeks = new Set();
  for (const r of P.resources) for (const p of evaluateQuery(P, cpm, { source: 'resource', ids: [r.id], measure: 'over', period: 'day' }, ctx).series[0].pts) if (p.v > 1e-9) overWeeks.add(Math.floor(p.t / 7));
  ok(overWeeks.size ? by.C06 && by.C06.why.includes('in ' + overWeeks.size + ' week') : !by.C06, 'labour histogram iff a resource is over availability (' + overWeeks.size + ' weeks)');
  ok(!!by.C08 && by.C08.why === 'project has costs and a baseline', 'banana: costs + baseline');
  const late = P.activities.filter(a => a.dur === 0 && cpm.S[a.id] > baseline.S[a.id]).length;
  ok(late ? by.C38 && by.C38.why === late + ' milestone' + (late === 1 ? '' : 's') + ' forecast late against BL1' : !by.C38, 'milestone tracker iff a milestone is late against the baseline (' + late + ')');
  // rule: a material below zero -> IN x OUT
  ok(by.C13 && /stock goes below zero in week \d+$/.test(by.C13.why), 'IN x OUT: a stock below zero (' + (by.C13 && by.C13.why) + ')');
  const nots = Object.fromEntries(s.notSuggested.map(x => [x.title, x.why]));
  eq(nots['Success probability trend'], 'no Monte Carlo run yet', 'not suggested: no Monte Carlo');
  eq(nots['Cash flow 570'], 'no financing entered (F64)', 'not suggested: no financing');
  eq(nots['Time x Location'], 'no locations on activities', 'not suggested: no locations');
  ok(!suggestWidgets(PF, cpm, ctx).notSuggested.some(x => x.title === 'Cash flow 570'), 'with financing the cash-flow reason goes away');
  // no costs: never a cost suggestion
  const COST = new Set(CATALOGUE.filter(c => ['cost', 'cash', 'eva'].includes(c.description.query.source)).map(c => c.id));
  const nc = suggestWidgets(plain, cpm, { ...noCost, baseline });
  ok(!nc.suggested.some(x => COST.has(x.catalogue)), 'a project without costs gets no cost suggestion');
  ok(nc.notSuggested.some(x => x.title === 'Banana curve' && /no costs/.test(x.why)), 'and is told why (no costs)');
  const zero = suggestWidgets(P, cpm, { ...ctx, priced: Object.fromEntries(Object.keys(priced).map(k => [k, { td: 0, fixed: 0 }])) });
  ok(!zero.suggested.some(x => COST.has(x.catalogue)), 'a cost plan of zeros counts as no costs');
  ok(!suggestWidgets(P, cpm, { ...ctx, baseline: null }).suggested.some(x => x.catalogue === 'C08' || x.catalogue === 'C38'), 'no baseline: no banana, no milestone slip');
  eq(JSON.stringify(suggestWidgets(P, cpm, ctx)), JSON.stringify(s), 'deterministic');
}

console.log('suggestTemplates: top 3 for an empty page, with reasons');
{
  const top = suggestTemplates(P, cpm, ctx);
  eq(top.length, 3, 'three templates');
  ok(top.every(x => TEMPLATES.includes(x.template) && x.why), 'each a built-in with a why');
  const share = (t) => { const r = applyTemplate(t, P, cpm, ctx); return (t.widgets.length - r.missing.length) / t.widgets.length; };
  const best = Math.max(...TEMPLATES.map(share));
  ok(share(top[0].template) === best && share(top[0].template) >= share(top[1].template) && share(top[1].template) >= share(top[2].template), 'ranked by the share of widgets with data');
  ok(suggestTemplates(plain, cpm, noCost).every(x => share(x.template) >= 0 && !/^Cost/.test(x.template.name)), 'no costs: no cost template on top');
  eq(JSON.stringify(suggestTemplates(P, cpm, ctx)), JSON.stringify(top), 'deterministic');
}

console.log('saveAsTemplate / export / import: structure kept, names and values never');
{
  const code = P.key || 'RIV', act = P.activities.find(a => a.dur > 0), wbs = act.wbs || 'Piling';
  const page = { id: 'p1', title: P.name + ' weekly', filters: { wbs, phase: 'Phase 2', responsible: 'J. Smith', period: 'month' }, widgets: [
    { v: 1, id: 'w-' + act.id, title: act.name + ' cost ' + code, catalogue: 'C01', form: 'histogram', query: { source: 'cost', period: 'week', cumulative: false, owner: { type: 'activity', id: act.id }, ids: [act.id, 'LAB'], baseline: code + ' BL1' },
      options: { followFilters: true, thresholds: [{ at: 0.95, below: 'red' }], units: 'k', colors: { main: '#123456', [act.name]: '#654321' } }, layout: { x: 0, y: 0, w: 6, h: 4 } },
    { v: 1, id: 'n1', title: 'Notes for ' + P.name, form: 'notes', query: { source: 'activities', measure: 'text', period: 'project', cumulative: false, raw: { dash: { type: 'text', text: P.name + ': {{activities}} activities, ' + act.name + ' late, {{complete}} done' } } }, options: { followFilters: true }, layout: { x: 6, y: 0, w: 6, h: 3 } },
    { v: 1, id: 'k1', title: 'SPI ' + code, catalogue: 'C39', form: 'kpi', query: { source: 'eva', measure: 'indices', period: 'project', cumulative: false, raw: { Diag: { Name: act.name } } }, options: { followFilters: false }, layout: { x: 0, y: 4, w: 3, h: 2 } }] };
  const t = saveAsTemplate(page, { name: 'Weekly report', description: 'KPI strip and notes', tags: ['weekly', 'x'.repeat(200)] });
  const text = JSON.stringify(t);
  for (const bad of [P.name, act.name, act.id, code, wbs, 'Phase 2', 'J. Smith', 'LAB', '#654321']) ok(!text.includes(bad), 'saved template carries no "' + bad + '"');
  eq(t.source, 'By your company', 'a saved template is By your company');
  eq(t.filters, { wbs: 'All', phase: 'All', responsible: 'All', period: 'month' }, 'filters kept as structure (period kept, names reset)');
  eq(t.widgets.map(w => [w.catalogue || null, w.form, w.layout]), page.widgets.map(w => [w.catalogue || null, w.form, w.layout]), 'catalogue rows, forms and layout kept');
  eq(t.widgets[0].options.thresholds, [{ at: 0.95, below: 'red' }], 'thresholds kept');
  eq(t.widgets[0].query.owner, { type: 'activity' }, 'owner type kept, its id dropped');
  ok(!('ids' in t.widgets[0].query) && t.widgets[0].query.baseline === 'baseline', 'item ids dropped, the baseline label made generic');
  eq(t.widgets[0].title, 'Project cost histogram', 'a catalogue widget gets its catalogue title back');
  eq(t.widgets[1].query.raw.dash.text, '{{activities}} {{complete}}', 'notes keep only their live tokens');
  ok(!('raw' in t.widgets[2].query), 'Spider raw data dropped');
  const el = saveAsTemplate({ widgets: [{ v: 1, id: 'e1', title: act.name, form: 'ranked', query: { source: 'activities', measure: 'wbs', period: 'project', raw: { dash: { type: 'diagram', tag: act.name, picture: 'data:x' } } }, options: {}, layout: { x: 0, y: 0, w: 3, h: 4 } }] }, { name: 'E' });
  eq(el.widgets[0].query.raw, { dash: { type: 'diagram' } }, 'a custom-page element keeps its type, not its tag or picture');
  eq(t.widgets[2].options.followFilters, false, 'options kept');
  ok(t.tags.length === 2 && t.tags[1].length <= 40, 'tags capped');
  ok(t.widgets.every(w => normalizeDescription(w).ok), 'every saved widget is still a valid description');
  // round-trip
  const file = exportTemplateFile(t), back = importTemplateFile(file);
  ok(JSON.parse(file).kind === 'solvarium.dashboard-template' && JSON.parse(file).v === 1, 'file kind and version');
  ok(back.ok, 'the exported file imports');
  eq(back.value, t, 'export / import round-trip is lossless');
  ok(applyTemplate(back.value, PF, cpm, ctx).page.filters.period === 'month', 'an imported template applies to another project with its own data and keeps its period');
  eq(exportTemplateFile(TEMPLATES[0]), exportTemplateFile(TEMPLATES[0]), 'export deterministic');
  ok(importTemplateFile(exportTemplateFile(TEMPLATES[0])).ok, 'a built-in exports and imports');
  // refusals
  const refuse = (txt, why) => { const r = importTemplateFile(txt); ok(!r.ok && r.error.includes(why), 'import refuses: ' + why + ' (got ' + r.error + ')'); };
  const good = JSON.parse(file);
  refuse(JSON.stringify({ ...good, kind: 'solvarium.gantt-layout' }), 'kind');
  refuse(JSON.stringify({ ...good, v: 2 }), 'version');
  refuse('x'.repeat(256 * 1024 + 1), '256 KB');
  refuse('{not json', 'JSON');
  refuse(42, 'text');
  refuse(JSON.stringify({ ...good, widgets: Array.from({ length: 61 }, () => good.widgets[0]) }), '60');
  refuse(JSON.stringify({ ...good, widgets: [{ ...good.widgets[0], form: 'radar' }] }), "widget 1: unknown form 'radar'");
  refuse(JSON.stringify({ ...good, widgets: [good.widgets[0], { ...good.widgets[0], query: { source: 'ledger' } }] }), "widget 2: unknown source 'ledger'");
  refuse(JSON.stringify({ ...good, widgets: [good.widgets[0], good.widgets[0]] }), "widget 2: duplicate id 'w1'");
  refuse(JSON.stringify({ ...good, widgets: 'x' }), 'widgets');
  refuse(JSON.stringify({ ...good, name: '' }), 'name');
  eq(importTemplateFile(JSON.stringify({ ...good, source: 'By Solvarium' })).value.source, 'By your company', 'a file cannot claim to be built in');
}

console.log('ok ' + n + ' checks');
