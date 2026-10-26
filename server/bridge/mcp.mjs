// MCP protocol for the bridge (BRG-6): JSON-RPC 2.0 over any transport (stdio.mjs, http.mjs). Hand-rolled like app/src/plugins/mcp.js,
// no SDK dependency. Protocol versions 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05: the client's version when we speak it, else the newest.
// Tool results: structuredContent = the tool's answer, plus the same JSON as text; a BridgeError is a result with isError and text "<code>: <message>"
// (the convention agreed with yraverageMilestone: quota_exceeded included). Prompts and resources guide an agent through the common flows.
import { APP, BRIDGE_VERSION, BridgeError } from './core.mjs';
import { PROTOCOLS } from './tools.mjs';

const STRUCTURED = '2025-06-18'; // outputSchema, structuredContent and title exist from this version on
const INSTRUCTIONS = 'Solvarium scheduling engine. Stage a schedule with solv.project.import (P6 XER, MS Project XML, Excel, CSV, Spider, PSPLIB, or a demo dataset), '
  + 'then analyse it by its project id: solv.schedule.cpm / level / optimize / drag / health, solv.risk.montecarlo, solv.changeset.preview. '
  + 'For many what-if scenarios: solv.scenario.generate (factors x options) then run / rank / book, or solv.scenario.study in one call; the book is an Excel workbook with one vessel-Gantt sheet per scenario. '
  + 'solv.chart.items gives items for yra.chart.create (yraverageMilestone). Nothing here changes a source file; staged copies live in the bridge workspace.';

const PROMPTS = [
  { name: 'scenario-study', title: 'Scenario study', description: 'Build, run and rank what-if scenarios of a schedule from an option matrix and write the Excel scenario book.',
    arguments: [{ name: 'project', description: 'staged project id (solv.project.import)', required: true }, { name: 'factors', description: 'the choices to compare, in words (route, vessel, spread, window ...)', required: false }],
    text: a => `Run a scenario study on Solvarium project ${a.project}.\n1. solv.project.get to see its activities, WBS (one row per vessel or crew) and resources.\n2. Turn the choices ${a.factors ? '(' + a.factors + ') ' : ''}into factors, each with options; the first option of each factor is the reference and makes no change. Each other option lists changes: structured ({ activity | activities | wbs, field: duration | lag | predecessor | resource | constraint, op: set | add | multiply, value, related }) or plain words ({ text: "add 5 days to ..." }). Check a change with solv.changeset.validate first.\n3. Add weather: { name: "WOW", changes: [...] } when waiting on weather matters.\n4. Call solv.scenario.study with the factors (ldRate and standbyRate if known). At most 64 scenarios: list combos when the full matrix is larger.\n5. Report the ranking (finish, LD exposure, total cost), what drives the best scenario, and the path of the Excel book.` },
  { name: 'schedule-review', title: 'Schedule review', description: 'Critical path, levelled finish, DCMA 14 health, drag and Monte Carlo risk of one schedule, with recommendations.',
    arguments: [{ name: 'project', description: 'staged project id', required: true }],
    text: a => `Review Solvarium project ${a.project}: solv.schedule.cpm { criticalOnly: true }, solv.schedule.level, solv.schedule.health, solv.schedule.drag { limit: 10 }, solv.risk.montecarlo. Summarise the finish (CPM and levelled), the critical path, the failing DCMA checks with the activities behind them, the activities whose drag gains the most, and the P50 / P80 finish. Recommend at most five changes and test each with solv.changeset.preview before you recommend it.` },
  { name: 'milestone-chart', title: 'Milestone chart in yraverageMilestone', description: 'Send a Solvarium schedule to yraverageMilestone as a milestone chart.',
    arguments: [{ name: 'project', description: 'staged project id', required: true }, { name: 'engine', description: 'cpm or airl', required: false }],
    text: a => `Call solv.chart.items { project: "${a.project}", engine: "${a.engine || 'cpm'}" }. Pass its items and today to yra.chart.create (yraverageMilestone MCP server), then call yra.chart.render { project: <the new chart project>, style: "auto" } and give the user the result.` },
];

const GUIDE = `# Solvarium bridge (solv.*)\n\nBridge ${BRIDGE_VERSION}. Every tool takes ids, inline text or an inbox file name, never a path.\n\n` +
  '1. Stage: `solv.project.import { dataset: "offshore" }` or `{ text: "<XER>" }` or `{ base64: "<xlsx>", name: "plan.xlsx" }`.\n2. Analyse: `solv.schedule.cpm`, `solv.schedule.level`, `solv.schedule.health`, `solv.risk.montecarlo`.\n' +
  '3. What-if: `solv.changeset.preview { changes: [{ text: "add 5 days to A12" }] }`.\n4. Scenarios: `solv.scenario.study { project, factors: [{ name, options: [{ name, changes }] }], weather }`: ranking + Excel book.\n5. Export: `solv.project.export { format: xer | mspdi | csv | xlsx | json }`.\n';

export function createMcpHandler(bridge, ctx = {}) {
  let version = PROTOCOLS[0];
  const ok = (id, result) => ({ jsonrpc: '2.0', id, result }), err = (id, code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });
  const listTools = () => bridge.list(ctx).map(t => (version >= STRUCTURED ? t : { name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations }));
  const resources = () => [
    { uri: 'solv://guide', name: 'guide', title: 'How to use the Solvarium bridge', mimeType: 'text/markdown' },
    { uri: 'solv://manifest', name: 'manifest', title: 'Tool manifest (names, versions, schema hashes)', mimeType: 'application/json' },
    { uri: 'solv://projects', name: 'projects', title: 'Staged projects', mimeType: 'application/json' },
  ];
  async function read(uri) {
    if (uri === 'solv://guide') return { uri, mimeType: 'text/markdown', text: GUIDE };
    if (uri === 'solv://manifest') return { uri, mimeType: 'application/json', text: JSON.stringify(bridge.manifest(), null, 2) };
    if (uri === 'solv://projects') return { uri, mimeType: 'application/json', text: JSON.stringify(await bridge.call('solv.project.list', {}, ctx)) };
    const m = /^solv:\/\/project\/(p-[0-9a-f]{8})$/.exec(uri);
    if (m) return { uri, mimeType: 'application/json', text: JSON.stringify(await bridge.call('solv.project.get', { project: m[1], limit: 50 }, ctx)) };
    throw new BridgeError('not_found', 'no resource ' + uri);
  }
  async function callTool(params) {
    const { name, arguments: args = {} } = params || {};
    if (typeof name !== 'string') return { error: [-32602, 'params.name is the tool name'] };
    try {
      const data = await bridge.call(name, args, ctx);
      const r = { content: [{ type: 'text', text: JSON.stringify(data) }], isError: false };
      if (version >= STRUCTURED) r.structuredContent = data;
      return { result: r };
    } catch (e) {
      const code = e instanceof BridgeError ? e.code : 'unavailable';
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
