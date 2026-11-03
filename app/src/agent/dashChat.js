// DSH-030..032: the chat side of the dashboard tools (dashboard/tools.js). Pure: wording -> { tool, args } -> a reply with a proposal card,
// an explanation, or a refusal. state/agentChat.js tests WANTS_DASH, gates the tool (tiers.js 'dash' T1 / 'dash:explain' T0) and Accepts.
//   parseDashIntent(project, msg)                    the rule parser: { tool, args, show? } | null (not a dashboard request)
//   normalizeDashArgs(project, tool, args, msg?)      the trust boundary for every door: unknown tool -> null, enums / numbers / names checked
//                                                    against the catalogue, the templates and the project; with msg, the wording wins
//   resolveDash(env, parsed)                         page and widget words -> ids on the board; "show X" changes an X that is already there
//   dashTurn(env, msg)                               -> { tool, reply } | null; env = { project, schedule, shown?, ctx?, dash }
// The agent writes widget descriptions only, never code (DSH-032).
import { DASH_TOOLS, DASH_REFUSE } from './intents.js';
import { runDashTool, findPage, findWidget, dashHash } from '../dashboard/tools.js';
import { boardsOf, filterOptions } from '../dashboard/board.js';
import { CATALOGUE } from '../dashboard/catalogue.js';
import { TEMPLATES } from '../dashboard/templates.js';
import { FORM_KEYS, PERIODS, GRID_COLS } from '../dashboard/describe.js';

export const WANTS_DASH = /\b(?:dashboards?|tiles?|widgets?|banana|s-?curves?|pie|doughnut|donut|kpis?|cash\s*flow|spi|cpi|histogram|tornado|milestone\s+tracker|full[- ]width|half[- ]width)\b|\b(?:code|javascript|typescript|python|html)\b[^.?!]*\b(?:charts?|graphs?|visuals?)\b/i;
const CODE = /\b(?:code|coded|javascript|java\s*script|js|typescript|python|html|css|script|programm?(?:e|ing))\b/i;
const VISUAL = /\b(?:charts?|tiles?|widgets?|dashboards?|graphs?|visuals?|plots?|panes?)\b/i;

// catalogue rows by wording, most specific first ('cost' last: banana and cash flow are costs too)
const CAT_WORDS = [[/\bbanana/, 'C08'], [/cash\s*flow/, 'C17'], [/\bfinanc/, 'C16'], [/\bdisburse/, 'C15'], [/\bs-?curve/, 'C26'], [/earned\s+value|\beva\b/, 'C20'], // not SPI / CPI: "show SPI(t) this month" is the monthly analysis
  [/milestone/, 'C38'], [/\bdcma\b|\bhealth\s+checks?/, 'C36'], [/\bfloat\b|\bcritical\b/, 'C37'], [/\bpie\b|\bstatus\b|%\s*complete|percent\s+complete/, 'C25'], [/overload/, 'C23'],
  [/labou?r|manpower/, 'C06'], [/resource/, 'C05'], [/material/, 'C13'], [/tornado/, 'C32'], [/distribution|monte\s*carlo/, 'C29'], [/look-?ahead/, 'C40'],
  [/time[- ]location/, 'C18'], [/scenario/, 'C42'], [/\bprogress\b/, 'C41'], [/\bdelay/, 'C43'], [/\bcost/, 'C01']];
const TPL_WORDS = [[/\bexecutive|\bexec\b|\bsummary\b|\bmanagement\b/, 'tpl-exec'], [/\bportfolio|\bpmo\b/, 'tpl-pmo'], [/milestone/, 'tpl-milestones'], [/\bdelay|\bconstraint/, 'tpl-delay'],
  [/\bcash|\bfunding|\bfinanc/, 'tpl-cash'], [/\bcost|\bbudget/, 'tpl-cost'], [/\bsite\b|\bdaily\b|\bweekly\b/, 'tpl-site'], [/\bprogress/, 'tpl-progress'], [/look-?ahead/, 'tpl-lookahead'],
  [/\bkpi|scorecard/, 'tpl-kpi'], [/\bdcma\b|\bhealth\b/, 'tpl-dcma'], [/\beva\b|earned\s+value/, 'tpl-eva'], [/\bresource/, 'tpl-resource-risk'], [/monte\s*carlo|\brisk\b/, 'tpl-monte-carlo']];
const FORM_ALIAS = { doughnut: 'pie', donut: 'pie', bar: 'histogram', bars: 'histogram', column: 'histogram', columns: 'histogram', 's-curve': 'scurve', 'scurve': 'scurve', 'stacked bar': 'stacked' };
const PERIOD_ALIAS = { daily: 'day', weekly: 'week', monthly: 'month', overall: 'project', days: 'day', weeks: 'week', months: 'month' };
const SPLITS = ['costCentre', 'component', 'member'], RAG = ['red', 'amber', 'green'];
const FORM_RE = /\b(pie|doughnut|donut|bars?|columns?|histogram|line|table|kpi|s-?curve|stacked|ranked|waterfall|banana)\b/i;

const first = (table, s) => (table.find(([re]) => re.test(s)) || [])[1] || null;
const lc = (s) => String(s || '').toLowerCase();
const clean = (s) => String(s || '').replace(/[?.!,]+$/g, '').trim();

/** a WBS (or top WBS level) the words name: "phase 2" = the second one in schedule order, else the first whose name holds every word */
function scopeOf(project, s) {
  const o = filterOptions(project), useP = o.phase.length > 0, list = useP ? o.phase : o.wbs, type = useP ? 'phase' : 'wbs';
  const n = /\b(?:phase|stage)\s+(\d+)\b/i.exec(s);
  if (n) return list[+n[1] - 1] ? { type, id: list[+n[1] - 1] } : null;
  const m = /\bfor\s+(?:the\s+)?([a-z0-9&' -]+?)(?=\s+(?:to|on|in|from|at|by|as|monthly|weekly|daily|cumulative|per)\b|[,.?!]|$)/i.exec(s);
  if (!m) return null;
  const ws = lc(m[1]).split(/\s+/).filter(w => w.length > 2 && !['wbs', 'phase', 'the', 'and'].includes(w));
  const hit = ws.length && [...o.wbs, ...o.phase].find(x => ws.every(w => lc(x).includes(w)));
  return hit ? { type: o.wbs.includes(hit) ? 'wbs' : 'phase', id: hit } : null;
}
const periodOf = (s) => { const m = /\b(daily|weekly|monthly|overall)\b|\bper\s+(day|week|month)\b|\bby\s+(day|week|month)\b/i.exec(s); return m ? PERIOD_ALIAS[lc(m[1])] || lc(m[2] || m[3]) : undefined; };
const cumOf = (s) => (/\bnon-?cumulative|\bnot\s+cumulative|\bper\s+period\b/i.test(s) ? false : /\bcumulative|\brunning\s+total|\bcumulated\b/i.test(s) ? true : undefined);
const pageRef = (s) => { const m = /\b(?:to|on|in|from)\s+(?:the\s+)?([a-z0-9&' -]+?)\s+page\b/i.exec(s); return m ? m[1] : undefined; };
const stripPage = (s) => s.replace(/\s+(?:to|on|in|from)\s+(?:the\s+)?[a-z0-9&' -]+?\s+page\b/i, '');
const refOf = (s) => clean(stripPage(s).replace(/^\s*(?:the|a|an)\s+/i, '').replace(/\s+(?:tile|widget|chart|graph)$/i, ''));

/** the rule parser: wording -> { tool, args, show? } | null */
export function parseDashIntent(project, msg) {
  const s = String(msg || '').trim(), l = lc(s);
  if (!s || !(WANTS_DASH.test(s) || (CODE.test(s) && VISUAL.test(s)))) return null;
  if (CODE.test(s) && VISUAL.test(s) && /\b(?:write|make|create|build|code|generate|give|custom|need|want)\b/i.test(s)) return { tool: DASH_REFUSE, args: { subject: clean((/\bfor\s+(.+)$/i.exec(s) || [])[1] || '') } };
  let m;
  if ((m = /^\s*(?:why|explain|how\s+come|what\s+makes)\b\s*(.*)$/i.exec(s)) && /\b(?:red|amber|yellow|green|spi|cpi|tiles?|widgets?|kpis?)\b/i.test(s)) {
    const colour = (/\b(red|amber|yellow|green)\b/i.exec(s) || [])[1], measure = (/\b(spi|cpi)\b/i.exec(s) || [])[1];
    const ref = clean(stripPage(m[1]).replace(/\b(?:is|are|it|the|so|showing|shown|turned|turning|turn|tile|widget|chart|colou?red|colou?r|red|amber|yellow|green|now|on|this|that|why|why's)\b/gi, ' ').replace(/\s+/g, ' '));
    return { tool: 'explain_widget', args: { widget: ref || (measure ? measure.toUpperCase() : ''), page: pageRef(s), colour: colour ? (lc(colour) === 'yellow' ? 'amber' : lc(colour)) : undefined, measure: measure ? lc(measure) : undefined } };
  }
  if ((m = /^\s*(?:please\s+)?(?:remove|delete|drop|hide|take\s+(?:away|off|out)|get\s+rid\s+of)\s+(.+)$/i.exec(s))) return { tool: 'remove_widget', args: { widget: refOf(m[1]), page: pageRef(s) } };
  if ((m = /^\s*(?:please\s+)?move\s+(.+?)\s+to\s+(.+)$/i.exec(s))) {
    const to = lc(m[2]), row = /\brow\s+(\d+)/.exec(to), col = /\bcolumn\s+(\d+)/.exec(to);
    const args = { widget: refOf(m[1]), page: pageRef(s), y: row ? +row[1] - 1 : /\btop\b/.test(to) ? 0 : /\bbottom\b/.test(to) ? 9999 : undefined, x: col ? +col[1] - 1 : /\bleft\b/.test(to) ? 0 : /\bright\b/.test(to) ? GRID_COLS - 1 : undefined };
    return args.x == null && args.y == null ? null : { tool: 'move_widget', args };
  }
  if ((m = /^\s*(?:please\s+)?(?:resize|make)\s+(.+?)\s+(full[- ]width|half[- ]width|wider|narrower|bigger|larger|smaller|taller|shorter|(\d+)\s+columns?(?:\s+wide)?|(\d+)\s+rows?(?:\s+(?:high|tall))?)\b/i.exec(s))) {
    const k = lc(m[2]), STEP = { wider: [2, 0], narrower: [-2, 0], bigger: [2, 1], larger: [2, 1], smaller: [-2, -1], taller: [0, 1], shorter: [0, -1] };
    const args = { widget: refOf(m[1]), page: pageRef(s) };
    if (/^full/.test(k)) args.w = GRID_COLS; else if (/^half/.test(k)) args.w = GRID_COLS / 2; else if (m[3]) args.w = +m[3]; else if (m[4]) args.h = +m[4]; else [args.dw, args.dh] = STEP[k];
    return { tool: 'resize_widget', args };
  }
  if (/^\s*(?:filter|show\s+only|only\s+show|limit)\b/i.test(s)) {
    const to = (/\b(?:to|on)\s+(?:the\s+)?(.+)$/i.exec(stripPage(s)) || [])[1], sc = to ? scopeOf(project, 'for ' + to) : null, per = periodOf(s);
    return sc || per ? { tool: 'set_filters', args: { page: pageRef(s), ...(sc ? { [sc.type]: sc.id } : {}), period: per } } : null;
  }
  if ((m = /\b(?:change|switch|turn|make|show|display|draw)\s+(?:the\s+)?(.+?)\s+(?:to|into|as)\s+(?:an?\s+)?(pie|doughnut|donut|bars?|columns?|histogram|line|table|kpi|s-?curve|stacked|ranked|waterfall)\b/i.exec(s)))
    return { tool: 'set_query', args: { widget: refOf(m[1]), page: pageRef(s), form: lc(m[2]) } };
  if (/\b(?:make|create|build|set\s+up|give|start|generate|prepare|new)\b/i.test(s) && /\b(?:dashboard|board)\b/i.test(s) && !/^\s*(?:add|put|insert|show)\b/i.test(s)) {
    return { tool: 'create_from_template', args: { template: first(TPL_WORDS, l) || undefined } };
  }
  const cat = first(CAT_WORDS, l);
  if (cat && /\b(?:add|show|put|insert|include|plot|draw|display|give\s+me|i\s+want|chart)\b/i.test(s)) {
    return { tool: 'add_widget', show: !/\b(?:add|put|insert|include)\b/i.test(s), args: { catalogue: cat, page: pageRef(s), owner: scopeOf(project, s) || undefined, period: periodOf(s), cumulative: cumOf(s) } };
  }
  return null;
}

// ---------------------------------------------------------------- the trust boundary
const str = (x, cap) => (x == null || x === '' ? undefined : String(x).slice(0, cap));
const int = (x, lo, hi) => { const k = Math.round(Number(x)); return x == null || x === '' || !Number.isFinite(k) ? undefined : Math.min(hi, Math.max(lo, k)); };
const bool = (x) => (x === true || x === 'true' || x === 'yes' || x === 1 ? true : x === false || x === 'false' || x === 'no' || x === 0 ? false : undefined);
const formOf = (x) => { const k = lc(x); const f = FORM_ALIAS[k] || k; return FORM_KEYS.includes(f) ? f : undefined; };
const periodArg = (x) => { const k = lc(x); const p = PERIOD_ALIAS[k] || k; return PERIODS.includes(p) ? p : undefined; };
const pickName = (list, x) => (x == null ? undefined : list.find(v => lc(v) === lc(x)));

/** model / door / parser args -> { tool, args } with every field checked, unknown keys dropped; null for an unknown tool */
export function normalizeDashArgs(project, tool, args, msg) {
  if (!DASH_TOOLS.includes(tool)) return null;
  let a = args && typeof args === 'object' ? args : {};
  const said = msg ? parseDashIntent(project, msg) : null;
  if (said && said.tool === tool) a = { ...a, ...Object.fromEntries(Object.entries(said.args).filter(([, v]) => v !== undefined)) }; // the wording wins
  const o = filterOptions(project), out = {};
  const set = (k, v) => { if (v !== undefined) out[k] = v; };
  set('page', str(a.page, 120)); set('widget', str(a.widget, 120)); set('title', str(a.title, 120));
  if (a.template != null) set('template', TEMPLATES.some(t => t.id === a.template) ? a.template : first(TPL_WORDS, lc(a.template)) || undefined);
  if (a.catalogue != null) set('catalogue', CATALOGUE.some(c => c.id === String(a.catalogue).toUpperCase()) ? String(a.catalogue).toUpperCase() : undefined);
  if (a.description && typeof a.description === 'object') set('description', a.description); // checked by describe.js normalizeDescription in the tool
  set('form', a.form != null ? formOf(a.form) : undefined); set('period', a.period != null ? periodArg(a.period) : undefined); set('cumulative', bool(a.cumulative));
  set('measure', str(a.measure, 64)); set('split', SPLITS.includes(a.split) ? a.split : undefined); set('colour', RAG.includes(lc(a.colour)) ? lc(a.colour) : undefined);
  if (a.owner === null) out.owner = null;
  else if (a.owner && typeof a.owner === 'object') { const list = a.owner.type === 'phase' ? o.phase : a.owner.type === 'wbs' ? o.wbs : []; const id = pickName(list, a.owner.id); if (id) out.owner = { type: a.owner.type, id }; }
  set('wbs', lc(a.wbs) === 'all' ? 'All' : pickName(o.wbs, a.wbs)); set('phase', lc(a.phase) === 'all' ? 'All' : pickName(o.phase, a.phase));
  set('responsible', lc(a.responsible) === 'all' ? 'All' : (o.responsible.find(r => lc(r.value) === lc(a.responsible) || lc(r.label) === lc(a.responsible)) || {}).value);
  set('x', int(a.x, 0, GRID_COLS - 1)); set('y', int(a.y, 0, 9999)); set('w', int(a.w, 1, GRID_COLS)); set('h', int(a.h, 1, 48)); set('dw', int(a.dw, -GRID_COLS, GRID_COLS)); set('dh', int(a.dh, -48, 48));
  return { tool, args: out };
}

/** parsed wording -> the tool call on this board: normalised, page / widget words -> ids, "show X" -> change the X already there */
export function resolveDash(env, parsed) {
  if (!parsed) return null;
  if (parsed.tool === DASH_REFUSE) return parsed;
  const n = normalizeDashArgs(env.project, parsed.tool, parsed.args); if (!n) return null;
  let { tool, args } = n;
  if (args.page) { const pg = findPage(env.dash, args.page); if (pg) args = { ...args, page: pg.id }; }
  if (tool === 'add_widget' && parsed.show) {
    const there = boardsOf(env.dash).pages.filter(p => !args.page || p.id === args.page).flatMap(p => p.widgets.filter(w => w.catalogue === args.catalogue).map(w => ({ p, w })));
    if (there.length === 1) { args = { ...args, widget: there[0].w.id, page: there[0].p.id }; delete args.catalogue; tool = 'set_query'; }
  }
  if (args.widget) { const f = findWidget(env.dash, args.widget, args.page); if (f.ok) args = { ...args, widget: f.widget.id, page: f.page.id }; }
  return { tool, args };
}

const NO_CODE = (subject, cat) => ['I write dashboard descriptions only, never code.',
  'A ' + (subject ? subject + ' ' : '') + 'chart needs either a catalogue chart' + (cat ? ' (the nearest is "' + cat.title + '", which I can add)' : ' from the Add widget catalogue') + ', or an add-in code tile written by a developer and installed from the Store (Add-ins · Dashboards).'].join('\n');

/** one chat turn: -> { tool, reply } | null (not a dashboard request: the chat goes on) */
export function dashTurn(env, msg) {
  const parsed = parseDashIntent(env.project, msg); if (!parsed) return null;
  if (parsed.tool === DASH_REFUSE) {
    const cat = CATALOGUE.find(c => c.id === first(CAT_WORDS, lc(msg)));
    return { tool: 'help', reply: { role: 'agent', mode: 'rules', chips: [], text: NO_CODE(parsed.args.subject, cat), opens: [{ feature: 'F171' }] } };
  }
  const call = resolveDash(env, parsed), r = runDashTool(call.tool, env.dash, call.args, env);
  if (call.tool === 'explain_widget') return { tool: 'dash:explain', reply: r.ok ? { role: 'agent', mode: 'rules', chips: [], text: r.text, refs: [{ kind: 'screen', label: 'Open Dashboard', to: ['dash'] }] } : { role: 'agent', mode: 'rules', chips: [], warn: true, text: r.error } };
  if (!r.ok) return { tool: 'dash', reply: { role: 'agent', mode: 'rules', chips: [], warn: true, text: r.error } };
  const p = r.proposal;
  return { tool: 'dash', reply: { role: 'agent', mode: 'rules', chips: [], text: p.title + '. Nothing changes before Accept.',
    proposal: { status: 'pending', summary: p.title, scenarioName: 'Dashboard', editCount: 0, dash: { ...p, call, hash: dashHash(p.after) } } } };
}
