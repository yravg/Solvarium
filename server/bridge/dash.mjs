// DSH-033 (docs/requirements/dashboard.prd.md): the dashboard tools on the bridge, solv.dashboard.<tool> for MCP and the CLI. Each runs the core
// the in-app chat and WebMCP run (app/src/dashboard/tools.js runDashTool) after the same trust boundary (agent/dashChat.js normalizeDashArgs),
// on a shipped dataset or a staged project, so every door gives the same dashHash. Nothing is written: a proposal tool returns the board it
// would make (before / after); only the app applies it, on Accept, as one named undo step.
import { DASH_TOOLS } from '../../app/src/agent/intents.js';
import { runDashTool } from '../../app/src/dashboard/tools.js';
import { normalizeDashArgs } from '../../app/src/agent/dashChat.js';
import { ganttViewHelpers } from '../../app/src/state/ganttViewHelpers.js';
import { baseOf } from '../../app/src/analysis/timecost/model.js';
import { E, obj, out, PROJECT, DATASETS, DEFAULT_START, load, ann } from './tools.mjs';
import { fail } from './core.mjs';

/** add_widget -> solv.dashboard.addwidget (core.mjs names are solv.<noun>.<verb>, letters only) */
export const dashToolName = (t) => 'solv.dashboard.' + t.replace(/_/g, '');

/** the board context the tools read: the CPM and the app's cost plan (App gtCostPlan; the construction dataset prices as the App's demo) */
export function dashEnv(project, startIso, demo = false) {
  const schedule = E.solveCPM(project);
  const priced = ganttViewHelpers.gtCostPlan.call({ _tcBase: demo ? baseOf({ isDemo: true }) : undefined, state: { startDate: startIso } }, project, schedule);
  return { project, schedule, ctx: { startIso, priced } };
}

const SOURCE = { dataset: { type: 'string', enum: Object.keys(DATASETS), description: 'A dataset the bridge ships (solv.datasets.list); it has no dashboard yet' }, project: PROJECT,
  args: { type: 'object', description: 'The tool arguments, as the in-app agent gives them (page, widget, catalogue, template, form, period, owner, x, y, w, h, format ...); checked by normalizeDashArgs, unknown keys dropped' } };
const TITLES = { create_from_template: 'Propose a dashboard page from a template', add_widget: 'Propose adding a widget', remove_widget: 'Propose removing a widget',
  move_widget: 'Propose moving a widget', resize_widget: 'Propose resizing a widget', set_query: 'Propose changing what a widget shows',
  set_filters: 'Propose new page filters', explain_widget: 'Explain a widget (why it is red, its values and thresholds)',
  format_widget: 'Propose a format change on a widget (series colours, legend, axes, labels, sort and top N, tile look; a null value removes that key)',
  paint_format: 'Propose painting one widget\'s look onto the other widgets of a page (args.widget = the source, args.to = the target page; the format painter)',
  set_page_style: 'Propose a page style (args.style = { name: a style id A1-B6, Classic or a style name such as Ledger, skin, mode: light | dark })' };

function run(t, a, ws) {
  if ((a.dataset == null) === (a.project == null)) fail('invalid_input', 'give exactly one of dataset or project');
  let p, env;
  if (a.dataset) { const d = DATASETS[a.dataset]; p = d.build(); env = dashEnv(p, d.startDate || DEFAULT_START, a.dataset === 'construction'); }
  else { const { rec, p: q } = load(ws, a.project); p = q; env = dashEnv(p, rec.startDate); }
  return runDashTool(t, (p.ext && p.ext.DASH) || null, normalizeDashArgs(p, t, a.args).args, env);
}

export const dashTools = DASH_TOOLS.map(t => ({
  name: dashToolName(t), since: '1.2.0', title: TITLES[t],
  description: TITLES[t] + ' on the project\'s dashboard (ext.DASH). ' + (t === 'explain_widget' ? 'Returns { ok, text, widget, page, colour }.'
    : 'Returns { ok, proposal: { tool, title, label, page, diff, before, after } }: nothing is written; the app applies after on Accept as one undo step.') + ' { ok: false, error } when it cannot.',
  annotations: ann.RO, input: obj(SOURCE), output: out({}), run: (a, { ws }) => run(t, a, ws),
}));
