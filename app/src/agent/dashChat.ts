// DSH-030..032: the chat side of the dashboard tools (dashboard/tools.js). Pure: wording -> { tool, args } -> a reply with a proposal card,
// an explanation, or a refusal. state/agentChat.js tests WANTS_DASH, gates the tool (tiers.js 'dash' T1 / 'dash:explain' T0) and Accepts.
//   parseDashIntent(project, msg)                    the rule parser: { tool, args, words, show? } | null (not a dashboard request);
//                                                    words = the phrase of the request behind each argument (D11 "From your words")
//   normalizeDashArgs(project, tool, args, msg?)      the trust boundary for every door: unknown tool -> null, enums / numbers / names checked
//                                                    against the catalogue, the templates and the project; with msg, the wording wins (-> words)
//   resolveDash(env, parsed)                         page and widget words -> ids on the board; "show X" changes an X that is already there
//   dashTurn(env, msg)                               -> { tool, reply } | null; env = { project, schedule, shown?, ctx?, dash }
// The agent writes widget descriptions only, never code (DSH-032).
import { DASH_TOOLS, DASH_REFUSE } from './intents.ts';
import { runDashTool, findPage, findWidget, dashHash } from '../dashboard/tools.js';
import { boardsOf, filterOptions, evaluateWidget } from '../dashboard/board.ts';
import { CATALOGUE } from '../dashboard/catalogue.ts';
import { TEMPLATES } from '../dashboard/templates.ts';
import { FORM_KEYS, PERIODS, GRID_COLS } from '../dashboard/describe.js';
import { normalizeFormatPatch } from '../dashboard/format.ts';
import { STYLES, STYLE_IDS, SKINS } from '../dashboard/styles.ts';

export interface ParsedDashIntent {
  tool: string;
  args: Record<string, any>;
  words?: Record<string, string | undefined>;
  show?: boolean;
}

export interface DashTurnResult {
  tool: string;
  reply: Record<string, any>;
}

// DFS-010: format wording ("make the late curve red", "hide the legend", "top 5 only", "start the axis at zero") reads as a dashboard request too
const COLOURS: Record<string, string> = { red: '#DC2626', amber: '#D97706', orange: '#EA580C', yellow: '#CA8A04', green: '#15803D', teal: '#0A7473', blue: '#1E3A8A', purple: '#7C3AED', grey: '#737373', gray: '#737373', black: '#171717' };
const COLOUR_RE = /\b(red|amber|orange|yellow|green|teal|blue|purple|gr[ae]y|black)\b/i;
const FORMAT_WORDS = /\blegend\b|\bgrid\s*lines?\b|\b(?:data|value)\s+labels?\b|\baxis\b|\b(?:top|bottom)\s+\d+\s+only\b|\b(?:show|keep)\s+(?:the\s+|only\s+the\s+)?(?:top|bottom)\s+\d+\b/i;
// DFS-009 / DFS-020: the painter ("paint this tile onto the cost page") and the page style ("use the Ledger style", "make this page dark")
const PAINT_WORDS = /\b(?:paint|copy|apply)\b[^.?!]*\b(?:on(?:to)?|to|over)\b[^.?!]*\b(?:page|tiles?|widgets?)\b/;
const STYLE_WORDS = /\b(?:classic|own|ledger|editorial|console|tactile|poster|affect\s*ui|[ab][1-6])\s+(?:style|look)\b|\b(?:sol|solvarium|buds|tide|neutral|blu)\s+skin\b|\b(?:make|turn|switch|set|go|use)\b[^.?!]*\b(?:page|dashboard|board)\b[^.?!]*\b(?:dark|light)\b|\b(?:dark|light)\s+(?:mode|style)\b[^.?!]*\b(?:page|dashboard|board)\b/;
export const WANTS_DASH = new RegExp(/\b(?:dashboards?|tiles?|widgets?|banana|s-?curves?|pie|doughnut|donut|kpis?|cash\s*flow|spi|cpi|histogram|tornado|milestone\s+tracker|full[- ]width|half[- ]width|heat[- ]?maps?|small\s+multiples?|sparklines?|bullet\s+(?:charts?|graphs?)|scatter|gantt\s+strip|materials?\s+gantt|network\s+diagram|waterfall|horizontal\s+bars?|distribution\s+of\s+(?:activity\s+)?durations?)\b|\b(?:code|javascript|typescript|python|html)\b[^.?!]*\b(?:charts?|graphs?|visuals?)\b/.source
  + '|' + PAINT_WORDS.source + '|' + STYLE_WORDS.source + '|' + FORMAT_WORDS.source + '|\\b(?:make|colou?r|turn|paint)\\s+(?:the\\s+)?[a-z ]{1,30}?\\s+(?:curve|line|series|bars?|columns?)\\s+(?:to\\s+|in\\s+)?' + COLOUR_RE.source.slice(2), 'i');
const CODE = /\b(?:code|coded|javascript|java\s*script|js|typescript|python|html|css|script|programm?(?:e|ing))\b/i;
const VISUAL = /\b(?:charts?|tiles?|widgets?|dashboards?|graphs?|visuals?|plots?|panes?)\b/i;

// catalogue rows by wording, most specific first ('cost' last: banana and cash flow are costs too)
const CAT_WORDS: ReadonlyArray<readonly [RegExp, string]> = [[/heat[- ]?map/, 'C44'], [/small\s+multiples?/, 'C45'], [/spark\s*lines?(?:\s+table)?|spark\s+table/, 'C46'], [/\bbullet/, 'C47'], [/\bkpi\s+(?:card\s+)?with\s+(?:a\s+)?(?:trend|sparkline)|\btrend\s+kpi/, 'C48'], // DFS-031 dense forms
  [/materials?\s+gantt|material\s+arrival/, 'C11'], [/possible\s+(?:x|vs\.?|versus|and)\s+feasible/, 'C12'], [/\bscatter/, 'C31'], [/\bnetwork|logic\s+diagram/, 'C33'], [/gantt\s+strip|\bwbs\s+gantt/, 'C34'],
  [/distribution\s+of\s+(?:activity\s+)?durations?|durations?\s+distribution/, 'C30'], [/\bbanana/, 'C08'], [/cash\s*flow/, 'C17'], [/\bfinanc/, 'C16'], [/\bdisburse/, 'C15'], [/\bs-?curve/, 'C26'], [/earned\s+value|\beva\b/, 'C20'], // not SPI / CPI: "show SPI(t) this month" is the monthly analysis
  [/milestone/, 'C38'], [/\bdcma\b|\bhealth\s+checks?/, 'C36'], [/\bfloat\b|\bcritical\b/, 'C37'], [/\bpie\b|\bstatus\b|%\s*complete|percent\s+complete/, 'C25'], [/overload/, 'C23'],
  [/labou?r|manpower/, 'C06'], [/resource/, 'C05'], [/material/, 'C13'], [/tornado/, 'C32'], [/distribution|monte\s*carlo/, 'C29'], [/look-?ahead/, 'C40'],
  [/time[- ]location/, 'C18'], [/scenario/, 'C42'], [/\bprogress\b/, 'C41'], [/\bdelay/, 'C43'], [/\bcost/, 'C01']];
const TPL_WORDS: ReadonlyArray<readonly [RegExp, string]> = [[/\bexecutive|\bexec\b|\bsummary\b|\bmanagement\b/, 'tpl-exec'], [/\bportfolio|\bpmo\b/, 'tpl-pmo'], [/milestone/, 'tpl-milestones'], [/\bdelay|\bconstraint/, 'tpl-delay'],
  [/\bcash|\bfunding|\bfinanc/, 'tpl-cash'], [/\bcost|\bbudget/, 'tpl-cost'], [/\bsite\b|\bdaily\b|\bweekly\b/, 'tpl-site'], [/\bprogress/, 'tpl-progress'], [/look-?ahead/, 'tpl-lookahead'],
  [/\bkpi|scorecard/, 'tpl-kpi'], [/\bdcma\b|\bhealth\b/, 'tpl-dcma'], [/\beva\b|earned\s+value/, 'tpl-eva'], [/\bresource/, 'tpl-resource-risk'], [/monte\s*carlo|\brisk\b/, 'tpl-monte-carlo']];
// every render form by the words people use for it (the form key itself also counts); the longest wording wins ("kpi with trend" before "kpi")
const FORM_ALIAS: Record<string, string> = {
  doughnut: 'pie', donut: 'pie', 'pie chart': 'pie', gauge: 'pie', bar: 'histogram', bars: 'histogram', column: 'histogram', columns: 'histogram', 'bar chart': 'histogram', 'column chart': 'histogram',
  'stacked bar': 'stacked', 'stacked bars': 'stacked', 'stacked column': 'stacked', 'stacked columns': 'stacked', 'line chart': 'line', 'line graph': 'line',
  's-curve': 'scurve', 's curve': 'scurve', 'cumulative curve': 'scurve', 'banana curve': 'banana', envelope: 'banana', 'cash flow chart': 'flow', 'income and expense': 'flow', flows: 'flow',
  'capacity line': 'availability', 'availability line': 'availability', 'probability trend': 'probtrend', 'probability distribution': 'distribution', histogram: 'histogram',
  'scatter plot': 'scatter', 'scatter chart': 'scatter', 'tornado chart': 'tornado', 'trigger graph': 'trigger', 'trigger chart': 'trigger',
  'time-location': 'timeloc', 'time location': 'timeloc', 'time-location chart': 'timeloc', 'time x location': 'timeloc', 'linear schedule': 'timeloc', flowline: 'timeloc',
  'network diagram': 'network', 'logic diagram': 'network', 'gantt strip': 'ganttstrip', gantt: 'ganttstrip', 'gantt chart': 'ganttstrip',
  'kpi tile': 'kpi', 'kpi strip': 'kpi', 'big number': 'kpi', 'progress bar': 'progress', 'progress bars': 'progress', 'ranked bars': 'ranked', 'ranked bar': 'ranked', 'horizontal bars': 'ranked', 'horizontal bar chart': 'ranked',
  'milestone stepper': 'stepper', 'status table': 'table', 'status chips': 'chips', 'count chips': 'chips', 'notes box': 'notes', 'text box': 'notes', note: 'notes',
  'waterfall chart': 'waterfall', 'bridge chart': 'waterfall', bridge: 'waterfall', 'finish bridge': 'waterfall', 'cost bridge': 'waterfall', 'cash bridge': 'waterfall', 'stage bar': 'stagebar', 'stage bars': 'stagebar', 'status strip': 'statusstrip', 'status strips': 'statusstrip', 'milestone trend': 'mta', 'milestone trend analysis': 'mta', mta: 'mta', image: 'picture', photo: 'picture', 'heat map': 'heatmap', 'heat-map': 'heatmap',
  'small multiples': 'smallmultiples', 'small multiple': 'smallmultiples', trellis: 'smallmultiples', 'sparkline table': 'sparktable', 'spark table': 'sparktable', sparklines: 'sparktable', sparkline: 'sparktable',
  'bullet chart': 'bullet', 'bullet graph': 'bullet', 'kpi with trend': 'kpispark', 'kpi with a trend': 'kpispark', 'kpi with sparkline': 'kpispark', 'kpi with a sparkline': 'kpispark', 'kpi card with trend': 'kpispark', 'trend kpi': 'kpispark',
};
const PERIOD_ALIAS: Record<string, string> = { daily: 'day', weekly: 'week', monthly: 'month', overall: 'project', days: 'day', weeks: 'week', months: 'month' };
const SPLITS = ['costCentre', 'component', 'member'], RAG = ['red', 'amber', 'green'];
const FORM_WORDS = [...new Set([...Object.keys(FORM_ALIAS), ...FORM_KEYS])].sort((a, b) => b.length - a.length).map((w) => w.replace(/[- ]/g, '[- ]?')).join('|');
const FORM_RE = new RegExp('\\b(' + FORM_WORDS + ')\\b', 'i');
const SET_FORM = new RegExp('\\b(?:change|switch|turn|make|show|display|draw)\\s+(?:the\\s+)?(.+?)\\s+(?:to|into|as)\\s+(?:an?\\s+)?(' + FORM_WORDS + ')\\b', 'i');

const first = (table: ReadonlyArray<readonly [RegExp, string]>, s: string): string | null => (table.find(([re]) => re.test(s)) || [])[1] || null;
const lc = (s: unknown): string => String(s || '').toLowerCase();
const clean = (s: unknown): string => String(s || '').replace(/[?.!,]+$/g, '').trim();

/** a WBS (or top WBS level) the words name: "phase 2" = the second one in schedule order, else the first whose name holds every word */
function scopeOf(project: Record<string, any>, s: string): { type: 'phase' | 'wbs'; id: string; word: string } | null {
  const o = filterOptions(project), useP = o.phase.length > 0, list: string[] = useP ? o.phase : o.wbs, type: 'phase' | 'wbs' = useP ? 'phase' : 'wbs';
  const n = /\b(?:phase|stage)\s+(\d+)\b/i.exec(s);
  if (n) return list[+n[1] - 1] ? { type, id: list[+n[1] - 1], word: lc(n[0]) } : null;
  const m = /\bfor\s+(?:the\s+)?([a-z0-9&' -]+?)(?=\s+(?:to|on|in|from|at|by|as|monthly|weekly|daily|cumulative|per)\b|[,.?!]|$)/i.exec(s);
  if (!m) return null;
  const ws = lc(m[1]).split(/\s+/).filter((w) => w.length > 2 && !['wbs', 'phase', 'the', 'and'].includes(w));
  const hit = ws.length ? [...o.wbs, ...o.phase].find((x: string) => ws.every((w) => lc(x).includes(w))) : undefined;
  return hit ? { type: o.wbs.includes(hit) ? 'wbs' : 'phase', id: hit, word: lc(m[1]).trim() } : null;
}
const PERIOD_RE = /\b(daily|weekly|monthly|overall)\b|\bper\s+(day|week|month)\b|\bby\s+(day|week|month)\b/i, NOT_CUM = /\bnon-?cumulative|\bnot\s+cumulative|\bper\s+period\b/i, CUM = /\bcumulative|\brunning\s+total|\bcumulated\b/i;
const periodOf = (s: string): string | undefined => { const m = PERIOD_RE.exec(s); return m ? PERIOD_ALIAS[lc(m[1])] || lc(m[2] || m[3]) : undefined; };
const cumOf = (s: string): boolean | undefined => (NOT_CUM.test(s) ? false : CUM.test(s) ? true : undefined);
const pageRef = (s: string): string | undefined => { const m = /\b(?:to|on|in|from)\s+(?:the\s+)?([a-z0-9&' -]+?)\s+page\b/i.exec(s); return m ? m[1] : undefined; };
const stripPage = (s: string): string => s.replace(/\s+(?:to|on|in|from)\s+(?:the\s+)?[a-z0-9&' -]+?\s+page\b/i, '');
const refOf = (s: string): string => clean(stripPage(s).replace(/^\s*(?:the|a|an)\s+/i, '').replace(/\s+(?:tile|widget|chart|graph)$/i, ''));

// D11 "From your words": the phrase a rule matched, the matched word plus the noun after it ("banana curve", "cash flow")
const phrase = (l: string, re: RegExp | undefined): string | undefined => { const m = re && re.exec(l); return m ? (/^[\w%&'-]+(?:\s+(?:curves?|charts?|graphs?|flow|tracker|histogram|dashboard|summary))?/.exec(l.slice(m.index)) || m)[0] : undefined; };
const ruleOf = (table: ReadonlyArray<readonly [RegExp, string]>, id: string | undefined): RegExp | undefined => (table.find((r) => r[1] === id) || [])[0];
function wordsOf(s: string, { tool, args: a }: ParsedDashIntent): Record<string, string | undefined> {
  const l = lc(s), w: Record<string, string | undefined> = {}, put = (k: string, v: string | undefined) => { if (a[k] !== undefined && v) w[k] = v; };
  put('catalogue', phrase(l, ruleOf(CAT_WORDS, a.catalogue))); put('template', phrase(l, ruleOf(TPL_WORDS, a.template)));
  put('owner', a.owner && a.owner.word); put('page', a.page && a.page + ' page'); put('widget', a.widget);
  put('period', (PERIOD_RE.exec(l) || [])[0]); put('cumulative', ((a.cumulative ? CUM : NOT_CUM).exec(l) || [])[0]); put('form', ((tool === 'set_query' && SET_FORM.exec(l)) || [])[2] || (FORM_RE.exec(l) || [])[0]);
  const where = tool === 'move_widget' ? /.*\bto\s+(.+)$/.exec(clean(l)) : /(full[- ]width|half[- ]width|wider|narrower|bigger|larger|smaller|taller|shorter|\d+\s+(?:columns?|rows?))/.exec(l);
  for (const k of ['x', 'y', 'w', 'h', 'dw', 'dh']) put(k, where ? where[1] : undefined);
  if (tool === 'format_widget') { put('format', clean(l)); put('series', a.series); }
  if (tool === 'paint_format') put('to', a.to && a.to + ' page');
  if (tool === 'set_page_style') put('style', ((STYLE_NAME.exec(l) || SKIN.exec(l) || MODE_RE.exec(l)) || [])[0]);
  for (const k of ['wbs', 'phase']) put(k, (/\b(?:to|on)\s+(?:the\s+)?(.+)$/.exec(clean(stripPage(l))) || [])[1]);
  return w;
}
/** the words whose argument survived normalisation (an argument dropped there drops its words) */
const keep = (words: Record<string, string | undefined> | undefined, args: Record<string, any>): Record<string, string | undefined> => Object.fromEntries(Object.entries(words || {}).filter(([k]) => args[k] !== undefined));

/** DFS-010: format wording -> { tool: 'format_widget', args: { widget?, page?, format, series?, paint? } } | null. series + paint = "make the X
 *  curve red": the resolver finds the series X on the board. A "why ... red" question is not a format request. */
function formatIntent(s: string): ParsedDashIntent | null {
  const l = lc(clean(s)), fmt: Record<string, any> = {}, hide = /\b(?:hide|remove|no|without|turn\s+off|drop|switch\s+off)\b/;
  if (/^\s*(?:why|explain|how\s+come|what)\b/.test(l)) return null;
  let m: RegExpExecArray | null, series: string | undefined, paint: string | undefined;
  if (/\blegend\b/.test(l)) { const pos = (/\b(top|bottom|right)\b/.exec(l) || [])[1]; if (hide.test(l)) fmt.legend = { position: 'hidden' }; else if (pos) fmt.legend = { position: pos }; else if (/\bshow\b/.test(l)) fmt.legend = { position: 'top' }; }
  if (/\b(?:data|value)\s+labels?\b/.test(l)) fmt.labels = { show: !hide.test(l) };
  if (/\bgrid\s*lines?\b/.test(l)) fmt.axes = { y: { grid: !hide.test(l) } };
  if (/\baxis\b/.test(l)) {
    const y: Record<string, number> = {}, lo = /\b(?:start|begin)\w*\b[^.?!]*?\b(?:at|from)\s+(zero|\d+(?:\.\d+)?)\b/.exec(l) || /\bmin(?:imum)?\s+(?:of\s+)?(zero|\d+(?:\.\d+)?)\b/.exec(l), hi = /\b(?:max(?:imum)?|up\s+to|end\w*\s+at)\s+(\d+(?:\.\d+)?)\b/.exec(l);
    if (lo) y.min = lo[1] === 'zero' ? 0 : +lo[1];
    if (hi) y.max = +hi[1];
    if (Object.keys(y).length) fmt.axes = { y: { ...((fmt.axes || {}).y || {}), ...y } };
  }
  if ((m = /\b(top|bottom)\s+(\d+)\b/.exec(l)) && !/\blegend\b/.test(l)) { fmt.top = { n: +m[2], from: m[1], other: !/\b(?:no|without)\s+other\b/.test(l) }; fmt.sort = { by: 'value', dir: m[1] === 'top' ? 'desc' : 'asc' }; }
  const c = COLOUR_RE.exec(l);
  if (c && (m = /\b(?:make|colou?r|turn|paint|set|draw|show)\s+(?:the\s+)?(.+?)\s+(?:curve|line|series|bars?|columns?)\b/.exec(l))) { series = m[1].trim(); paint = COLOURS[c[1]]; }
  if (!Object.keys(fmt).length && !series) return null;
  const on = /\b(?:on|of|in|for)\s+(?:the\s+)?([a-z0-9&%' -]+?)(?:\s+(?:tile|widget|chart|graph))?$/.exec(stripPage(l)), ref = on && !/^(?:top|bottom|right|left|zero|\d|axis|legend|page)\b/.test(on[1]) ? on[1] : undefined;
  return { tool: 'format_widget', args: { widget: ref, page: pageRef(s), format: Object.keys(fmt).length ? fmt : undefined, series, paint } };
}

/** DFS-009 format painter: "paint the banana curve onto the cost page", "copy the format of X to every tile" -> paint_format { widget (the
 *  source; none for "this tile": the tool asks which), page, to (the target page words; none = the source's own page) } | null */
function paintIntent(s: string): ParsedDashIntent | null {
  const m = /^\s*(?:please\s+)?(?:paint|copy|apply)\s+(?:the\s+)?(?:(?:format|look|style)\s+(?:of\s+)?)?(.+?)\s+(?:on(?:to)?|to|over)\s+(?:the\s+)?(.+)$/i.exec(clean(s));
  if (!m) return null;
  const src = /^(?:(?:this|that|the|my)\s+)?(?:(?:tile|widget|chart|one)(?:'s)?(?:\s+(?:format|look))?)?$/i.test(m[1].trim()) ? undefined : refOf(m[1]), t = lc(m[2]);
  const page = /^(?:all|every)\s+(?:the\s+)?(?:other\s+)?(?:tiles?|widgets?|charts?)(?:\s+(?:on|in)\s+(?:the\s+)?(.+?)\s+page)?$/.exec(t) || /^(.+?)\s+page$/.exec(t);
  if (!page) return null;
  const to = page[1] && !/^(?:this|that|same)$/.test(page[1]) ? page[1] : undefined;
  return { tool: 'paint_format', args: { widget: src, to } };
}
const MODE_RE = /\b(?:dark|light)\b/i;
const STYLE_NAME = /\b(classic|own|ledger|editorial|console|tactile|poster|affect\s*ui|[ab][1-6])\s+(?:style|look)\b/i, SKIN = /\b(sol|solvarium|buds|tide|neutral|blu)\s+skin\b/i;
/** DFS-020 page style: "use the Ledger style", "make this page dark", "switch the cost page to the tide skin" -> set_page_style { page, style } | null */
function styleIntent(s: string): ParsedDashIntent | null {
  if (/^\s*(?:why|explain|how|what|which|where)\b/i.test(s) || !STYLE_WORDS.test(lc(s))) return null;
  const n = STYLE_NAME.exec(s), k = SKIN.exec(s), mode = /\b(?:page|dashboard|board|style|mode|tiles?)\b/i.test(s) ? (/\b(dark|light)\b/i.exec(s) || [])[1] : undefined;
  if (!n && !k && !mode) return null;
  const style = { ...(n ? { name: n[1].replace(/\s+/g, '') } : {}), ...(k ? { skin: lc(k[1]) === 'solvarium' ? 'sol' : lc(k[1]) } : {}), ...(mode ? { mode: lc(mode) } : {}) };
  const own = (/\b(?:make|turn|switch|set|put)\s+(?:the\s+)?([a-z0-9&' -]+?)\s+page\b/i.exec(s) || [])[1], page = pageRef(s) || (own && !/^(?:this|that|my|current)$/i.test(own) ? own : undefined);
  return { tool: 'set_page_style', args: { page, style } };
}

/** the rule parser: wording -> { tool, args, words, show? } | null */
export function parseDashIntent(project: Record<string, any>, msg: string): ParsedDashIntent | null {
  const p = parseRules(project, msg);
  return p && p.tool !== DASH_REFUSE ? { ...p, words: wordsOf(msg, p) } : p;
}
function parseRules(project: Record<string, any>, msg: string): ParsedDashIntent | null {
  const s = String(msg || '').trim(), l = lc(s);
  if (!s || !(WANTS_DASH.test(s) || (CODE.test(s) && VISUAL.test(s)))) return null;
  if (CODE.test(s) && VISUAL.test(s) && /\b(?:write|make|create|build|code|generate|give|custom|need|want)\b/i.test(s)) return { tool: DASH_REFUSE, args: { subject: clean((/\bfor\s+(.+)$/i.exec(s) || [])[1] || '') } };
  const ps = paintIntent(s) || styleIntent(s); if (ps) return ps;
  const fm = formatIntent(s); if (fm) return fm;
  let m: RegExpExecArray | null;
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
    const k = lc(m[2]), STEP: Record<string, [number, number]> = { wider: [2, 0], narrower: [-2, 0], bigger: [2, 1], larger: [2, 1], smaller: [-2, -1], taller: [0, 1], shorter: [0, -1] };
    const args: Record<string, any> = { widget: refOf(m[1]), page: pageRef(s) };
    if (/^full/.test(k)) args.w = GRID_COLS; else if (/^half/.test(k)) args.w = GRID_COLS / 2; else if (m[3]) args.w = +m[3]; else if (m[4]) args.h = +m[4]; else [args.dw, args.dh] = STEP[k];
    return { tool: 'resize_widget', args };
  }
  if (/^\s*(?:filter|show\s+only|only\s+show|limit)\b/i.test(s)) {
    const to = (/\b(?:to|on)\s+(?:the\s+)?(.+)$/i.exec(stripPage(s)) || [])[1], sc = to ? scopeOf(project, 'for ' + to) : null, per = periodOf(s);
    return sc || per ? { tool: 'set_filters', args: { page: pageRef(s), ...(sc ? { [sc.type]: sc.id } : {}), period: per } } : null;
  }
  if ((m = SET_FORM.exec(s)))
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
const str = (x: unknown, cap: number): string | undefined => (x == null || x === '' ? undefined : String(x).slice(0, cap));
const int = (x: unknown, lo: number, hi: number): number | undefined => { const k = Math.round(Number(x)); return x == null || x === '' || !Number.isFinite(k) ? undefined : Math.min(hi, Math.max(lo, k)); };
const bool = (x: unknown): boolean | undefined => (x === true || x === 'true' || x === 'yes' || x === 1 ? true : x === false || x === 'false' || x === 'no' || x === 0 ? false : undefined);
const formOf = (x: unknown): string | undefined => { const k = lc(x).replace(/\s+/g, ' ').trim(), f = FORM_ALIAS[k] || FORM_ALIAS[k.replace(/-/g, ' ')] || FORM_ALIAS[k.replace(/ /g, '-')] || k.replace(/[- ]/g, ''); return FORM_KEYS.includes(f) ? f : undefined; };
const periodArg = (x: unknown): string | undefined => { const k = lc(x); const p = PERIOD_ALIAS[k] || k; return PERIODS.includes(p) ? p : undefined; };
const pickName = (list: readonly string[], x: unknown): string | undefined => (x == null ? undefined : list.find((v) => lc(v) === lc(x)));

/** model / door / parser args -> { tool, args } with every field checked, unknown keys dropped; null for an unknown tool */
export function normalizeDashArgs(project: Record<string, any>, tool: string, args: Record<string, any> | null | undefined, msg?: string): ParsedDashIntent | null {
  if (!DASH_TOOLS.includes(tool as any)) return null;
  let a: Record<string, any> = args && typeof args === 'object' ? args : {};
  const said = msg ? parseDashIntent(project, msg) : null;
  if (said && said.tool === tool) a = { ...a, ...Object.fromEntries(Object.entries(said.args).filter(([, v]) => v !== undefined)) }; // the wording wins
  const o = filterOptions(project), out: Record<string, any> = {};
  const set = (k: string, v: unknown) => { if (v !== undefined) out[k] = v; };
  set('page', str(a.page, 120)); set('widget', str(a.widget, 120)); set('title', str(a.title, 120));
  if (a.template != null) set('template', TEMPLATES.some((t: any) => t.id === a.template) ? a.template : first(TPL_WORDS, lc(a.template)) || undefined);
  if (a.catalogue != null) set('catalogue', CATALOGUE.some((c: any) => c.id === String(a.catalogue).toUpperCase()) ? String(a.catalogue).toUpperCase() : undefined);
  if (a.description && typeof a.description === 'object') set('description', a.description); // checked by describe.js normalizeDescription in the tool
  set('form', a.form != null ? formOf(a.form) : undefined); set('period', a.period != null ? periodArg(a.period) : undefined); set('cumulative', bool(a.cumulative));
  set('measure', str(a.measure, 64)); set('split', SPLITS.includes(a.split) ? a.split : undefined); set('colour', RAG.includes(lc(a.colour)) ? lc(a.colour) : undefined);
  if (a.owner === null) out.owner = null;
  else if (a.owner && typeof a.owner === 'object') { const list = a.owner.type === 'phase' ? o.phase : a.owner.type === 'wbs' ? o.wbs : []; const id = pickName(list, a.owner.id); if (id) out.owner = { type: a.owner.type, id }; }
  set('wbs', lc(a.wbs) === 'all' ? 'All' : pickName(o.wbs, a.wbs)); set('phase', lc(a.phase) === 'all' ? 'All' : pickName(o.phase, a.phase));
  set('responsible', lc(a.responsible) === 'all' ? 'All' : (o.responsible.find((r: any) => lc(r.value) === lc(a.responsible) || lc(r.label) === lc(a.responsible)) || {}).value);
  if (a.format && typeof a.format === 'object') { const fm = normalizeFormatPatch(a.format); if (Object.keys(fm).length) out.format = fm; } // DFS-010: format.js is the boundary (a null removes a key)
  set('to', str(a.to, 120));
  if (a.style && typeof a.style === 'object') { // DFS-020: a style id (A2) or name (Ledger; the tool picks the page's own A / B family), a skin, light / dark
    const nm = a.style.name == null ? '' : lc(String(a.style.name).replace(/\s+/g, '')), name = STYLE_IDS.find((id: string) => lc(id) === nm) || (STYLES.find((x: any) => lc(x.name).replace(/\s+/g, '') === nm) || {}).name;
    const sk = lc(a.style.skin) === 'solvarium' ? 'sol' : lc(a.style.skin), st = { ...(name ? { name } : {}), ...(SKINS.some((x: any) => x[0] === sk) ? { skin: sk } : {}), ...(['dark', 'light'].includes(lc(a.style.mode)) ? { mode: lc(a.style.mode) } : {}) };
    if (Object.keys(st).length) out.style = st;
  }
  set('series', str(a.series, 64)); set('paint', /^#[0-9a-fA-F]{6}$/.test(a.paint) ? a.paint : COLOURS[lc(a.paint)]);
  set('x', int(a.x, 0, GRID_COLS - 1)); set('y', int(a.y, 0, 9999)); set('w', int(a.w, 1, GRID_COLS)); set('h', int(a.h, 1, 48)); set('dw', int(a.dw, -GRID_COLS, GRID_COLS)); set('dh', int(a.dh, -48, 48));
  return { tool, args: out, words: said && said.tool === tool ? keep(said.words, out) : {} };
}

/** parsed wording -> the tool call on this board: normalised, page / widget words -> ids, "show X" -> change the X already there */
export function resolveDash(env: Record<string, any>, parsed: ParsedDashIntent | null | undefined): ParsedDashIntent | null {
  if (!parsed) return null;
  if (parsed.tool === DASH_REFUSE) return parsed;
  const n = normalizeDashArgs(env.project, parsed.tool, parsed.args); if (!n) return null;
  let { tool, args } = n, words = keep(parsed.words, args);
  if (args.page) { const pg = findPage(env.dash, args.page); if (pg) args = { ...args, page: pg.id }; }
  if (args.to) { const pg = findPage(env.dash, args.to); if (pg) args = { ...args, to: pg.id }; }
  if (tool === 'add_widget' && parsed.show) {
    const there = boardsOf(env.dash).pages.filter((p: any) => !args.page || p.id === args.page).flatMap((p: any) => p.widgets.filter((w: any) => w.catalogue === args.catalogue).map((w: any) => ({ p, w })));
    if (there.length === 1) { args = { ...args, widget: there[0].w.id, page: there[0].p.id }; delete args.catalogue; tool = 'set_query'; words = { widget: words.catalogue, ...keep(words, args) }; }
  }
  if (args.widget) { const f: any = findWidget(env.dash, args.widget, args.page); if (f.ok) args = { ...args, widget: f.widget.id, page: f.page.id }; }
  if (tool === 'format_widget') args = resolveFormat(env, args);
  return { tool, args, words };
}

// forms drawn as time series (legend, axes, labels) and as labelled bars / slices (sort, top N)
const SERIES_FORMS = new Set(['histogram', 'stacked', 'line', 'scurve', 'banana', 'flow', 'availability', 'probtrend', 'distribution', 'scatter', 'waterfall']);
const LABEL_FORMS = new Set(['ranked', 'pie', 'progress', 'chips', 'tornado']);
/** DFS-010: no tile named -> the one tile the format can apply to (a "Which one?" list when several); "the X curve" -> the series whose name holds X */
function resolveFormat(env: Record<string, any>, args: Record<string, any>): Record<string, any> {
  const pages = boardsOf(env.dash).pages.filter((p: any) => !args.page || p.id === args.page), all: Array<{ p: any; w: any }> = pages.flatMap((p: any) => p.widgets.map((w: any) => ({ p, w })));
  const names = (x: { p: any; w: any }): string[] => { try { return evaluateWidget(x.w, x.p.filters, env as any).series.map((s: any) => s.name); } catch { return []; } };
  const ws = args.series ? lc(args.series).split(/\s+/).filter((w) => w && w !== 'the') : [], hit = (x: { p: any; w: any }) => names(x).find((n) => ws.every((w) => lc(n).includes(w)));
  let at = args.widget ? all.filter((x) => x.w.id === args.widget) : null;
  if (!at || !at.length) {
    const f = args.format || {}, want = args.series ? hit : f.top || f.sort ? (x: { p: any; w: any }) => LABEL_FORMS.has(x.w.form) : (x: { p: any; w: any }) => SERIES_FORMS.has(x.w.form);
    at = all.filter(want);
    if (at.length !== 1) return { ...args, widget: undefined, choices: (at.length ? at : all).map((x) => x.w.title || x.w.id) };
  }
  const x = at[0], out: Record<string, any> = { ...args, widget: x.w.id, page: x.p.id };
  if (args.series && args.paint) { const nm = hit(x); if (nm) { out.format = { ...(out.format || {}), series: { [nm]: { color: args.paint } } }; delete out.series; delete out.paint; } }
  return out;
}

const NO_CODE = (subject: string, cat: Record<string, any> | undefined): string => ['I write dashboard descriptions only, never code.',
  'A ' + (subject ? subject + ' ' : '') + 'chart needs either a catalogue chart' + (cat ? ' (the nearest is "' + cat.title + '", which I can add)' : ' from the Add widget catalogue') + ', or an add-in code tile written by a developer and installed from the Store (Add-ins · Dashboards).'].join('\n');

/** one chat turn: -> { tool, reply } | null (not a dashboard request: the chat goes on) */
export function dashTurn(env: Record<string, any>, msg: string): DashTurnResult | null {
  const parsed = parseDashIntent(env.project, msg); if (!parsed) return null;
  if (parsed.tool === DASH_REFUSE) {
    const cat = CATALOGUE.find((c: any) => c.id === first(CAT_WORDS, lc(msg)));
    return { tool: 'help', reply: { role: 'agent', mode: 'rules', chips: [], text: NO_CODE(parsed.args.subject, cat), opens: [{ feature: 'F171' }] } };
  }
  const call = resolveDash(env, parsed)!, r = runDashTool(call.tool, env.dash, call.args, env);
  if (call.tool === 'explain_widget') return { tool: 'dash:explain', reply: r.ok ? { role: 'agent', mode: 'rules', chips: [], text: r.text, refs: [{ kind: 'screen', label: 'Open Dashboard', to: ['dash'] }] } : { role: 'agent', mode: 'rules', chips: [], warn: true, text: r.error } };
  if (!r.ok) return { tool: 'dash', reply: { role: 'agent', mode: 'rules', chips: [], warn: true, text: r.error } };
  const p = r.proposal, pg = p.widget && boardsOf(p.after).pages.find((x: any) => x.id === p.page), w = pg && pg.widgets.find((x: any) => x.id === p.widget);
  return { tool: 'dash', reply: { role: 'agent', mode: 'rules', chips: [], text: p.title + '. Nothing changes before Accept.',
    proposal: { status: 'pending', summary: p.title, scenarioName: 'Dashboard', editCount: 0, dash: { ...p, call, words: call.words, source: w ? w.query.source : undefined, hash: dashHash(p.after) } } } };
}
