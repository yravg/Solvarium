// MCP protocol for the bridge (BRG-6): JSON-RPC 2.0 over any transport (stdio.mjs, http.mjs). Hand-rolled like app/src/plugins/mcp.js,
// no SDK dependency. Protocol versions 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05: the client's version when we speak it, else the newest.
// Tool results: structuredContent = the tool's answer, plus the same JSON as text; a BridgeError is a result with isError and text "<code>: <message>", except an unknown tool name, which is JSON-RPC -32602
// (the convention agreed with yraverageMilestone: quota_exceeded included). Prompts and resources guide an agent through the common flows.
import { APP, BRIDGE_VERSION, BridgeError } from './core.mjs';
import { PROTOCOLS } from './tools.mjs';

const STRUCTURED = '2025-06-18'; // outputSchema, structuredContent and title exist from this version on
const INSTRUCTIONS = 'Solvarium scheduling engine. From any app, the quickest call is solv.plan.solve: one JSON plan (start, tasks, links, resources, calendar) in, the CPM and the resource-constrained schedule out, nothing stored (solv.plan.stage keeps it for the tools below). Or stage a schedule with solv.project.import (P6 XER, MS Project XML, Excel, CSV, Spider, PSPLIB, or a demo dataset), '
  + 'then analyse it by its project id: solv.schedule.cpm / level / optimize / drag / health, solv.risk.montecarlo, solv.changeset.preview. '
  + 'For many what-if scenarios: solv.scenario.generate (factors x options) then run / rank / book, or solv.scenario.study in one call; the book is an Excel workbook with one vessel-Gantt sheet per scenario. '
  + 'Generative scheduling: solv.gen.generate builds a realistic project for an industry, solv.gen.enrich proposes what a sparse one is missing, solv.gen.evaluate scores realism. '
  + 'P6 CRUD & Playbooks: solv.activity.*, solv.assignment.*, solv.calendar.*, solv.step.*, solv.progress.*, solv.baseline.*, solv.globalchange.run, transactional solv.changes.apply (solvarium-changes/1 with dryRun/recalculate/meta), and solv.playbook.list / get. '
  + 'Product knowledge for other apps: solv.catalog.summary / regions / search / get / shell expose the feature registry, UI surface map, and the full workspace shell atlas (rail, menus, ribbon, left/right/bottom panels, docks). '
  + 'solv.chart.items gives items for yra.chart.create (yraverageMilestone). Nothing here changes a source file; staged copies live in the bridge workspace.';

const PROMPTS = [
  { name: 'scenario-study', title: 'Scenario study', description: 'Build, run and rank what-if scenarios of a schedule from an option matrix and write the Excel scenario book.',
    arguments: [{ name: 'project', description: 'staged project id (solv.project.import)', required: true }, { name: 'factors', description: 'the choices to compare, in words (route, vessel, spread, window ...)', required: false }],
    text: a => `Run a scenario study on Solvarium project ${a.project}.\n1. solv.project.get to see its activities, WBS (one row per vessel or crew) and resources.\n2. Turn the choices ${a.factors ? '(' + a.factors + ') ' : ''}into factors, each with options; the first option of each factor is the reference and makes no change. Each other option lists changes: structured ({ activity | activities | wbs, field: duration | lag | predecessor | resource | constraint, op: set | add | multiply, value, related }) or plain words ({ text: "add 5 days to ..." }). Check a change with solv.changeset.validate first.\n3. Add weather: { name: "WOW", changes: [...] } when waiting on weather matters.\n4. Call solv.scenario.study with the factors (ldRate and standbyRate if known). At most 64 scenarios: list combos when the full matrix is larger.\n5. Report the ranking (finish, LD exposure, total cost), what drives the best scenario, and the path of the Excel book.` },
  { name: 'schedule-review', title: 'Schedule review', description: 'Critical path, levelled finish, DCMA 14 health, drag and Monte Carlo risk of one schedule, with recommendations.',
    arguments: [{ name: 'project', description: 'staged project id', required: true }],
    text: a => `Review Solvarium project ${a.project}: solv.schedule.cpm { criticalOnly: true }, solv.schedule.level, solv.schedule.health, solv.schedule.drag { limit: 10 }, solv.risk.montecarlo. Summarise the finish (CPM and levelled), the critical path, the failing DCMA checks with the activities behind them, the activities whose drag gains the most, and the P50 / P80 finish. Recommend at most five changes and test each with solv.changeset.preview before you recommend it.` },
  { name: 'generate-realistic-schedule', title: 'Generate a realistic schedule', description: 'Generate a detailed, realistic schedule (WBS, crews, quantities, costs, calendar, logic, baseline, progress versions, risk scenarios, rules) for an industry, check it and export it; or make an existing staged schedule realistic.',
    arguments: [{ name: 'brief', description: 'the project in words: industry, size, start ("18-month hospital fit-out, 6 wards, starting 3 Feb 2027")', required: true }, { name: 'project', description: 'a staged project id to make realistic instead (solv.project.import)', required: false }],
    text: a => a.project
      ? `Make Solvarium project ${a.project} realistic. 1. solv.gen.enrich { project: "${a.project}" } and read the summary, the rows with their reasons and the flags (missing logic is only suggested). 2. Show the planner the proposal; only with their go-ahead call it again with apply: true (and links: the activity ids whose suggested predecessor they accept). 3. solv.gen.evaluate on the enriched copy and report the score and its weakest metrics.`
      : `Generate a realistic schedule for: ${a.brief}.\n1. solv.gen.industries: pick the industry and read its size driver.\n2. solv.gen.generate with industry, size (or budget), start, region, calendar if stated, detail "detailed", seed 1.\n3. Report the finish, the P50 / P80, the realism score with its weakest metrics, and the DCMA result; list the staged plan, version and scenario ids.\n4. solv.schedule.cpm { criticalOnly: true } on the plan for the critical path.\n5. Export when asked: solv.gen.export { format: "spider" | "xer" | "xlsx" }. To keep training: solv.gen.learn on a real staged project, then solv.gen.train (the gate decides; apply only with the owner's go-ahead).` },
  { name: 'milestone-chart', title: 'Milestone chart in yraverageMilestone', description: 'Send a Solvarium schedule to yraverageMilestone as a milestone chart.',
    arguments: [{ name: 'project', description: 'staged project id', required: true }, { name: 'engine', description: 'cpm or airl', required: false }],
    text: a => `Call solv.chart.items { project: "${a.project}", engine: "${a.engine || 'cpm'}" }. Pass its items and today to yra.chart.create (yraverageMilestone MCP server), then call yra.chart.render { project: <the new chart project>, style: "auto" } and give the user the result.` },
  { name: 'product-catalog', title: 'Solvarium UI and feature catalog', description: 'Map Solvarium features and shell UI (menu, ribbon, panels, rail, docks) for another app or a monitoring agent.',
    arguments: [{ name: 'q', description: 'optional search text (feature id, title, control testid)', required: false }, { name: 'region', description: 'optional UI region: menu_ribbon | left_panel | right_panel | bottom_panel | screen | window | context_menu | switcher | other', required: false }],
    text: a => `Use the Solvarium product catalog to copy or monitor Solvarium UI.\n1. solv.catalog.summary for counts.\n2. solv.catalog.regions for shell layout and region control counts.\n3. solv.catalog.shell { section: "ux" } for left/top/right/bottom behaviours; "navigation" for act flows; "features" for every feature how-to-open; "style" for CSS tokens; "panels"|"menu"|"ribbon"|"full" for structure.\n4. solv.catalog.search${a.q || a.region ? ' with ' + [a.q && ('q: "' + a.q + '"'), a.region && ('region: "' + a.region + '"')].filter(Boolean).join(', ') : ''} for matching features and controls.\n5. solv.catalog.get { id } for one feature or control.\nFollow docs/reference/solvarium-latest/COPY-PLAYBOOK.md when rebuilding chrome in another app.` },
];

const GUIDE = `# Solvarium bridge (solv.*)\n\nBridge ${BRIDGE_VERSION}. Every tool takes ids, inline text or an inbox file name, never a path.\n\n` +
  '0. One call from any app: `solv.plan.solve { plan: { start: "2027-01-04", resources: [{ id: "CRANE", capacity: 1 }], tasks: [{ id: "A", duration: 2, resources: { CRANE: 1 } }, { id: "B", duration: 1, depends: ["A:SS+1"] }] } }`.\n' +
  '1. Stage: `solv.project.import { dataset: "offshore" }` or `{ text: "<XER>" }` or `{ base64: "<xlsx>", name: "plan.xlsx" }`.\n2. Analyse: `solv.schedule.cpm`, `solv.schedule.level`, `solv.schedule.health`, `solv.risk.montecarlo`.\n' +
  '3. What-if: `solv.changeset.preview { changes: [{ text: "add 5 days to A12" }] }`.\n4. Scenarios: `solv.scenario.study { project, factors: [{ name, options: [{ name, changes }] }], weather }`: ranking + Excel book.\n5. Export: `solv.project.export { format: xer | mspdi | csv | xlsx | json }`.\n';

function progressToken(params) {
  const meta = params && params._meta;
  if (meta && Object.prototype.hasOwnProperty.call(meta, 'progressToken')) return meta.progressToken;
  const args = params && params.arguments;
  if (args && args._meta && Object.prototype.hasOwnProperty.call(args._meta, 'progressToken')) {
    const token = args._meta.progressToken;
    delete args._meta;
    return token;
  }
  return null;
}

export function createMcpHandler(bridge, ctx = {}, hooks = {}) {
  let version = PROTOCOLS[0];
  const ok = (id, result) => ({ jsonrpc: '2.0', id, result }), err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  const listTools = () => bridge.list(ctx).map(t => (version >= STRUCTURED ? t : { name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }));
  const resources = () => [
    { uri: 'solv://guide', name: 'guide', title: 'How to use the Solvarium bridge', mimeType: 'text/markdown' },
    { uri: 'solv://manifest', name: 'manifest', title: 'Tool manifest (names, versions, schema hashes)', mimeType: 'application/json' },
    { uri: 'solv://projects', name: 'projects', title: 'Staged projects', mimeType: 'application/json' },
    { uri: 'solv://catalog/summary', name: 'catalog-summary', title: 'Feature and UI catalog summary', mimeType: 'application/json' },
    { uri: 'solv://catalog/regions', name: 'catalog-regions', title: 'UI regions and shell layout', mimeType: 'application/json' },
    { uri: 'solv://catalog/shell', name: 'catalog-shell', title: 'Workspace shell atlas (rail, menus, ribbon, panels, docks)', mimeType: 'application/json' },
  ];
  async function read(uri) {
    if (uri === 'solv://guide') return { uri, mimeType: 'text/markdown', text: GUIDE };
    if (uri === 'solv://manifest') return { uri, mimeType: 'application/json', text: JSON.stringify(bridge.manifest(), null, 2) };
    if (uri === 'solv://projects') return { uri, mimeType: 'application/json', text: JSON.stringify(await bridge.call('solv.project.list', {}, ctx)) };
    if (uri === 'solv://catalog/summary') return { uri, mimeType: 'application/json', text: JSON.stringify(await bridge.call('solv.catalog.summary', {}, ctx)) };
    if (uri === 'solv://catalog/regions') return { uri, mimeType: 'application/json', text: JSON.stringify(await bridge.call('solv.catalog.regions', {}, ctx)) };
    if (uri === 'solv://catalog/shell') return { uri, mimeType: 'application/json', text: JSON.stringify(await bridge.call('solv.catalog.shell', { section: 'summary' }, ctx)) };
    const m = /^solv:\/\/project\/(p-[0-9a-f]{8})$/.exec(uri);
    if (m) return { uri, mimeType: 'application/json', text: JSON.stringify(await bridge.call('solv.project.get', { project: m[1], limit: 50 }, ctx)) };
    throw new BridgeError('not_found', 'no resource ' + uri);
  }
  async function callTool(params) {
    const { name, arguments: args = {} } = params || {};
    if (typeof name !== 'string') return { error: [-32602, 'params.name is the tool name'] };
    const token = progressToken(params);
    const onProgress = token != null && hooks.notify
      ? (progress, total, message) => {
        const note = { progressToken: token, progress, total };
        if (message) note.message = message;
        try { hooks.notify({ jsonrpc: '2.0', method: 'notifications/progress', params: note }); } catch { /* a closed pipe must not fail the tool */ }
      }
      : null;
    try {
      const data = await bridge.call(name, args, onProgress ? { ...ctx, onProgress } : ctx);
      const r = { content: [{ type: 'text', text: JSON.stringify(data) }], isError: false };
      if (version >= STRUCTURED) r.structuredContent = data;
      return { result: r };
    } catch (e) {
      const code = e instanceof BridgeError ? e.code : 'unavailable';
      if (code === 'unknown_tool' && !bridge.tool(name)) return { error: [-32602, (e && e.message) || String(e)] };
      return { result: { content: [{ type: 'text', text: code + ': ' + ((e && e.message) || e) }], isError: true } };
    }
  }
  async function one(msg) {
    if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') return err(msg && msg.id, -32600, 'not a JSON-RPC 2.0 request');
    const { id, method, params } = msg;
    if (id === undefined || id === null) return null; // a notification (notifications/initialized, cancelled ...): no answer
    try {
      switch (method) {
        case 'initialize': {
          const want = params && params.protocolVersion;
          version = PROTOCOLS.includes(want) ? want : PROTOCOLS[0];
          return ok(id, { protocolVersion: version, capabilities: { tools: { listChanged: false }, prompts: { listChanged: false }, resources: { listChanged: false, subscribe: false } }, serverInfo: { name: APP, title: 'Solvarium scheduling engine', version: BRIDGE_VERSION }, instructions: INSTRUCTIONS });
        }
        case 'ping': return ok(id, {});
        case 'tools/list': return ok(id, { tools: listTools() });
        case 'tools/call': { const r = await callTool(params); return r.error ? err(id, r.error[0], r.error[1]) : ok(id, r.result); }
        case 'prompts/list': return ok(id, { prompts: PROMPTS.map(({ text, ...p }) => p) });
        case 'prompts/get': {
          const p = PROMPTS.find(x => x.name === (params && params.name)); if (!p) return err(id, -32602, 'no prompt ' + (params && params.name));
          const args = (params && params.arguments) || {}, miss = p.arguments.filter(x => x.required && !args[x.name]).map(x => x.name);
          if (miss.length) return err(id, -32602, 'prompt ' + p.name + ' needs ' + miss.join(', '));
          return ok(id, { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.text(args) } }] });
        }
        case 'resources/list': return ok(id, { resources: resources() });
        case 'resources/templates/list': return ok(id, { resourceTemplates: [{ uriTemplate: 'solv://project/{id}', name: 'project', title: 'A staged project', mimeType: 'application/json' }] });
        case 'resources/read': { try { return ok(id, { contents: [await read(params && params.uri)] }); } catch (e) { return err(id, -32002, e.message); } }
        default: return err(id, -32601, 'method not found: ' + method);
      }
    } catch (e) { return err(id, -32603, String((e && e.message) || e)); }
  }
  /** One message or a batch (an array); null when nothing needs an answer. */
  async function handle(msg) {
    if (Array.isArray(msg)) { if (!msg.length) return err(null, -32600, 'empty batch'); const r = (await Promise.all(msg.map(one))).filter(Boolean); return r.length ? r : null; }
    return one(msg);
  }
  return { handle, get version() { return version; } };
}
