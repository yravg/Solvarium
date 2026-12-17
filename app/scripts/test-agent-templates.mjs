// Template pack + synthetic sample projects (stream B, docs/references/planlab-templates.md).
//  1. samples: the seven catalog demos open through the Projects store, solve CPM, level with AIRL; the Spider ones also run Spider RSC.
//  2. pack: every template has a title, a prompt, a route and a description; ids unique; ten job categories; it extends QUERY_TEMPLATES (one catalog).
//  3. routes: every template, filled on every sample (+ Riverside + a Spider demo road), lands on its expected route. The router below is the order of
//     state/agentChat.js agentSend (generative gate, matchQuery, parseStructural, analysis intent, edit rules).
//  4. execution: every query / edit / generative template is sent through the real agentSend (headless app) on an AIRL-levelled sample and on a Spider
//     RSC sample, and answers on that route. Analysis answers need the whole App (analysisCtx) and are covered by their route only.
// Usage: node scripts/test-agent-templates.mjs
import fs from 'node:fs';
import * as E from '../src/engine/engine.js';
import * as A from '../src/agent/agent.js';
import * as T from '../src/agent/templates.js';
import { PACK_TEMPLATES, PACK_CATEGORIES, fillTemplate, packStarters } from '../src/agent/templatePack.js';
import { createStore, isDemoGalleryProject } from '../src/projects/store.js';
import { SAMPLE_BUILDERS, SPIDER_SAMPLES, buildSample } from '../src/projects/samples.js';
import { spiderToProject } from '../src/io/spider.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { WANTS_GENERATIVE } from '../src/workspace/logic/generativeGate.js';
import { detectAnalysisIntent } from '../src/agent/analysisTools.js';
import { loadKit } from './agent-harness.mjs';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  \u2713 ' : '  \u2717 ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const KEYS = Object.keys(SAMPLE_BUILDERS);
const api = createStore({ E, storage: mem(), fetchText: async (n) => fs.readFileSync('public/uploads/' + n, 'utf8') });

console.log('samples: seven synthetic project types in the Projects catalog');
ok(KEYS.length === 8, 'eight sample builders: ' + KEYS.join(', '));
ok(SPIDER_SAMPLES.length >= 2 && SPIDER_SAMPLES.every(k => KEYS.includes(k)), 'at least two carry a Spider source: ' + SPIDER_SAMPLES.join(', '));
const sampleSrc = fs.readFileSync(new URL('../src/projects/samples.js', import.meta.url), 'utf8');
ok(!/OneDrive|AIRL_SPIDER_DIR|AIRL_P6_DIR|fixtures\.local|readFileSync/.test(sampleSrc), 'samples.js never reads a file or an owner folder');
const linkTypes = new Set(); let lagged = 0;
const sampleProjects = {};
for (const k of KEYS) {
  const row = await api.createProject({ from_template: 'sample-' + k });
  const p = (await api.loadVersion(row.cutoffs[0].id)).project;
  sampleProjects[k] = p;
  const acts = p.activities, ids = new Set(acts.map(a => a.id));
  ok(row.kind === 'demo' && isDemoGalleryProject(row), k + ': lands on the Demos shelf, read-only clone source');
  ok(acts.length >= 40 && acts.length <= (k === 'harbour' ? 258 : 150), k + ': ' + acts.length + ' activities (40 to 150, Harbour Viaduct 258 like the canvas)');
  ok(ids.size === acts.length && acts.every(a => (a.preds || []).every(q => ids.has(q.id))), k + ': unique ids, every predecessor exists');
  ok(new Set(acts.map(a => a.wbs)).size >= 5, k + ': WBS phases ' + new Set(acts.map(a => a.wbs)).size);
  ok(p.resources.length >= 4 && p.resources.every(r => r.cap >= 1) && acts.some(a => Object.keys(a.req || {}).length), k + ': ' + p.resources.length + ' resources with capacity, loaded on activities');
  for (const a of acts) for (const q of a.preds || []) { linkTypes.add(q.type); if (q.lag) lagged++; }
  const cpm = E.solveCPM(p);
  ok(cpm.ok && cpm.makespan > 0, k + ': CPM solves (' + cpm.makespan + ' grid days)');
  const lv = E.airl(p, E.makeOrder(p, 'LST'));
  ok(lv && lv.makespan >= cpm.makespan, k + ': AIRL levels (' + lv.makespan + ' vs CPM ' + cpm.makespan + ')');
  ok(JSON.stringify(E.airl(p, E.makeOrder(p, 'LST')).S) === JSON.stringify(lv.S), k + ': AIRL replays to the same dates');
  ok(JSON.stringify(buildSample(k).activities) === JSON.stringify(buildSample(k).activities), k + ': the build is deterministic');
  ok(/^Synthetic\./.test(p.note || '') || /^Synthetic\./.test(buildSample(k).note || ''), k + ': marked synthetic');
  if (SPIDER_SAMPLES.includes(k)) {
    const an = spiderAnalysis(p), run = runSpiderLevel(p);
    ok(!!p.spiderSource && an && an.ok && !an.stale, k + ': Spider source kept, minute CPM fresh');
    ok(run && run.rows && run.rows.size === acts.length && run.rows.get(acts[acts.length - 1].id).F >= an.finish - 1, k + ': Spider RSC runs on all ' + acts.length + ' activities');
  } else ok(!p.spiderSource, k + ': engine project, no Spider source');
}
ok(['FS', 'SS', 'FF'].every(t => linkTypes.has(t)) && lagged > 0, 'links use FS, SS, FF and lags: ' + [...linkTypes].join('/') + ', ' + lagged + ' lagged');
ok(new Set(KEYS.flatMap(k => Object.keys(sampleProjects[k].calendars))).size >= 3, 'several working calendars across the samples');

console.log('demo pack: every demo shows every feature unless its description states a limit');
{
  const { CATALOG } = await import('../src/projects/store.js');
  const { baselineOf } = await import('../src/workspace/logic/versions.js');
  const { tagProject } = await import('../src/workspace/logic/schedulePage.js');
  const { validateRisk } = await import('../src/analysis/risk/register.js');
  const { scenarioKeyOf } = await import('../src/projects/demoPack.js');
  const kv = mem(), packApi = createStore({ E, storage: kv, fetchText: async (n) => fs.readFileSync('public/uploads/' + n, 'utf8') });
  for (const e of CATALOG.filter(c => c.shelf === 'demos')) {
    if (e.key === 'demo-spider-5') continue; // the 9 MB file, checked in the UI run
    const row = await packApi.createProject({ from_template: e.key }), c = row.cutoffs[0], p = (await packApi.loadVersion(c.id)).project;
    if (e.scope) { ok(/limit|only/i.test(e.desc) && !(p.ext && p.ext.F76), e.key + ': states its limit, no pack'); continue; }
    const b = baselineOf(p), tag = b && tagProject(packApi, E, c.id, b.tag), f76 = (p.ext || {}).F76 || { alerts: [] }, ids = new Set(p.activities.map(a => a.id));
    const risks = packApi.loadRecords(c.id, 'risk'), sc = JSON.parse(kv.getItem(scenarioKeyOf(row, c, p)) || '[]');
    ok(tag && tag.project.activities.length === p.activities.length && tag.project.activities.some(a => a.dur !== p.activities.find(x => x.id === a.id).dur), e.key + ': baseline tag resolves and differs from the plan');
    ok(f76.alerts.some(a => a.status === 'open' && a.vsBaseline && a.spec) && f76.alerts.some(a => a.status === 'needs_input') && f76.snapshot, e.key + ': alerts open, scored and asking, ' + f76.alerts.length);
    ok(risks.length >= 5 && risks.every(r => !validateRisk(r, ids)), e.key + ': ' + risks.length + ' valid risks on real activities');
    ok(packApi.loadRecords(c.id, 'risk-inputs').length === 1, e.key + ': O/ML/P ranges ready for a run');
    ok(sc.length >= 2 && sc.every(s => s.order.length === p.activities.length && s.project.activities.length === p.activities.length), e.key + ': two scenarios with an order');
    ok(E.solveCPM(p).ok, e.key + ': still solves');
  }
}

console.log('pack: structure');
const CATS = Object.keys(PACK_CATEGORIES);
const ROUTES = ['query', 'edit', 'generative', 'analysis'];
ok(CATS.length === 10, 'ten job categories: ' + CATS.join(', '));
ok(PACK_TEMPLATES.length >= 50, PACK_TEMPLATES.length + ' pack templates (>= 50)');
ok(new Set(PACK_TEMPLATES.map(t => t.id)).size === PACK_TEMPLATES.length, 'pack ids are unique');
ok(PACK_TEMPLATES.every(t => t.title && t.text && t.description && ROUTES.includes(t.route) && CATS.includes(t.category)), 'every template has a title, prompt, description, route and category');
ok(CATS.every(c => PACK_TEMPLATES.filter(t => t.category === c).length >= 4), 'every category holds at least four templates');
ok(ROUTES.every(r => PACK_TEMPLATES.some(t => t.route === r)), 'all four routes are used');
ok(PACK_TEMPLATES.every(t => !/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u.test(t.title + t.text + t.description)), 'no emoji in the pack text');
const rest = PACK_TEMPLATES.map(t => t.text.replace(/\{(wbs|act|actId|actName|res|pct)\}/g, ''));
ok(rest.every(s => !/[{}]/.test(s)), 'only the known placeholders: {wbs} {act} {actId} {actName} {res} {pct}');
const all = T.QUERY_TEMPLATES, ids = T.allTemplateIds();
ok(PACK_TEMPLATES.every(t => all.includes(t)) && new Set(ids).size === ids.length, 'the pack extends QUERY_TEMPLATES: one catalog, ' + ids.length + ' unique ids');
ok(T.templateGroups().some(g => g.category === CATS[0]) && CATS.every(c => T.CATEGORY_LABELS[c]), 'the Templates popover lists the ten pack categories (templateGroups, CATEGORY_LABELS)');
ok(T.templateGroups().find(g => g.category === CATS[0]).items[0].examples[0].includes('{'), 'without a project the examples keep their placeholders');
const filled = T.templateGroups(sampleProjects.road).flatMap(g => g.items).filter(t => PACK_TEMPLATES.some(x => x.id === t.id));
ok(filled.length === PACK_TEMPLATES.length && filled.every(t => !/[{}]/.test(t.examples[0])), 'templateGroups(project) hands the popover prompts already pointed at real entities');
const st = packStarters(sampleProjects.road);
ok(st.length === 10 && new Set(st.map(s => s.category)).size === 10 && st.every(s => s.text && !/[{}]/.test(s.text)), 'packStarters(project): one filled starter per category');
// classification of the 73 older templates is not disturbed by the pack (no cues of its own)
ok(T.classifyQuery('Delay #Superstructure by 10 days').templateId === 'delay-activity' && T.classifyQuery('Run DCMA checks').templateId === 'dcma-health', 'classifyQuery on older prompts is unchanged');

// the order of state/agentChat.js agentSend, reduced to what a prompt alone decides
function routeOf(p, msg) {
  if (/^\s*(compare|what\s+if)\b.*(\svs\.?\s|\sversus\s|;)|\b(tl|time[- ]location)\s+chart\b/i.test(msg) || WANTS_GENERATIVE.test(msg)) {
    const g = A.resolveGenerativeIntent(p, msg);
    if (g && g.kind !== 'clarify') return 'generative';
    if (!g && /^\s*what\s+if\b/i.test(msg)) return 'generative'; // chatGenerative hands a bare "what if" to chatScenarios, which parses the sentence itself
  }
  const q = A.matchQuery(p, msg, {});
  if (q && q.type !== 'count' && q.type !== 'fix_housekeeping') return 'query';
  if (A.parseStructural(p, msg)) return 'edit';
  const key = detectAnalysisIntent(msg);
  if (key && !msg.includes('#') && !(key === 'trace' && !/\btrace\b/i.test(msg)) && A.resolveEditIntent(p, msg).kind === 'unknown' && !(q && q.type === 'count')) return 'analysis';
  const r = A.resolveEditIntent(p, msg);
  if (r.kind !== 'unknown' && r.ok) return 'edit';
  return r.kind !== 'unknown' ? 'edit-notok' : q ? 'query' : 'none';
}

console.log('routes: every template, filled on every project, lands on its route');
const spiderRoad = spiderToProject(fs.readFileSync('public/uploads/solvarium-demo/corridor_1.json', 'utf8')).project;
const projects = { ...sampleProjects, riverside: E.buildConstruction(), 'spider road demo': spiderRoad };
const bad = [];
for (const t of PACK_TEMPLATES) {
  for (const [name, p] of Object.entries(projects)) {
    const { text } = fillTemplate(t, p);
    const got = routeOf(p, text);
    if (got !== t.route) bad.push(`${t.id} on ${name}: ${got} not ${t.route}  <- ${text}`);
  }
}
ok(!bad.length, PACK_TEMPLATES.length + ' templates x ' + Object.keys(projects).length + ' projects = ' + PACK_TEMPLATES.length * Object.keys(projects).length + ' routes' + (bad.length ? '; ' + bad.length + ' wrong' : ''));
for (const b of bad.slice(0, 40)) console.log('      ' + b);
ok(PACK_TEMPLATES.every(t => { const { refs } = fillTemplate(t, sampleProjects.road); return refs.every(r => r.kind && r.label); }), 'fillTemplate refs are entities of the project');

console.log('execution: agentSend on an AIRL-levelled sample and on a Spider RSC sample');
const { makeApp } = await loadKit();
const realSet = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => realSet(f, 0, ...a); // agentReply holds a reply 240 ms per step for the eye
const EXEC = ['query', 'edit', 'generative'];
const PAGE_TIMER = new Set(['res-optimize']); // the order search polls on the page's timer; its route is checked above, the search itself by test-engine
const runnable = PACK_TEMPLATES.filter(x => EXEC.includes(x.route) && !PAGE_TIMER.has(x.id));
const open = (k, spider) => {
  const app = makeApp(buildSample(k), { custom: true });
  if (spider) app.spiderLevelRun({}, { silent: true });
  else { const r = E.airl(app.project, app.order); app.leveled = r; app.levelEvents = r.events; app.state.display = 'airl'; }
  return app;
};
const REPLY_TOOL = { query: (m) => /^q:/.test(m.tool || ''), edit: (m) => ['edit', 'struct'].includes(m.tool) && !!m.proposal, generative: (m) => m.tool === 'scenarios' };
for (const [label, k, spider] of [['AIRL levelled offshore', 'offshore', false], ['Spider RSC refinery', 'refinery', true]]) {
  const app = open(k, spider), badRun = [];
  ok(spider ? !!app.spiderRunOf(app.leveled) : !!app.leveled && !app.spiderRunOf(app.leveled), label + ': the right plan is on screen');
  for (const t of runnable) {
    const { text } = fillTemplate(t, app.project);
    app.state.agent.msgs = []; app.scenarios = [];
    try { await app.agentSend(text); } catch (e) { badRun.push(`${t.id}: threw ${e.message}`); continue; }
    const m = app.state.agent.msgs.filter(x => x.role === 'agent').pop();
    if (!m) badRun.push(`${t.id}: no reply`);
    else if (m.warn || !REPLY_TOOL[t.route](m)) badRun.push(`${t.id}: tool ${m.tool}${m.warn ? ' (warn)' : ''} <- ${text} -> ${String(m.text).slice(0, 120).replace(/\n/g, ' ')}`);
  }
  ok(!badRun.length, label + ': ' + runnable.length + ' query / edit / generative templates answer on their route' + (badRun.length ? '; ' + badRun.length + ' did not' : ''));
  for (const b of badRun.slice(0, 40)) console.log('      ' + b);
}
{ // wiring: the Agent tab and the dock fill the template prompts from the open project (v.agProject), not with {placeholders}
  const src = (p) => fs.readFileSync(new URL('../src/' + p, import.meta.url), 'utf8'), card = '<TemplatesCard compact';
  const has = (p, a) => src(p).split('\n').some(l => l.includes(card) && l.includes(a));
  ok((src('state/agentChat.js') + src('state/agentChatTurns.js')).includes('out.agProject = this.project') && src('views/AgentTab.jsx').includes('templateGroups(project)') && has('views/AgentTab.jsx', 'project={v.agProject}') && has('views/DockAgent.jsx', 'project={v.agProject}'), 'wiring: both template cards get the open project');
}
globalThis.setTimeout = realSet;

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
