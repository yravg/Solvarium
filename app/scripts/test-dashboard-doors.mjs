// DSH-033: the dashboard tools (dashboard/tools.js) on the other doors: the bridge core, MCP, the solv CLI and WebMCP (behind its switch).
// Every tool on the construction demo gives the in-app runDashTool answer (dashHash) through each door; no door can apply a board;
// bad args stop at the normalizeDashArgs boundary. Pure Node, no browser, no client data.
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as E from '../src/engine/engine.js';
import { DASH_TOOLS } from '../src/agent/intents.js';
import { runDashTool, dashHash } from '../src/dashboard/tools.js';
import { normalizeDashArgs } from '../src/agent/dashChat.js';
import { dashEvalBoard } from '../src/agent/evalset.js';
import { ganttViewHelpers } from '../src/state/ganttViewHelpers.js';
import { baseOf } from '../src/analysis/timecost/model.js';
import { serializeProject } from '../src/projects/store.js';
import { registerWebMcp } from '../src/plugins/webmcp.js';
import { stubApp } from '../src/plugins/testKit.js';
import { workspace, createBridge } from '../../server/bridge/core.mjs';
import { TOOLS } from '../../server/bridge/index.mjs';
import { main } from '../../server/bridge/solv.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';
import { dashTools, dashToolName } from '../../server/bridge/dash.mjs';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + (typeof got === 'string' ? got : JSON.stringify(got)).slice(0, 300) : '')); if (!c) fails++; };

// the in-app answer: the board, the CPM and the cost plan the app's gtCostPlan gives (state/ganttViewHelpers.js)
// the banana curve keeps a legend at the bottom, so the painter has a look to copy and a null can remove it
const EB = dashEvalBoard(), BOARD = { boards: { pages: EB.boards.pages.map(p => ({ ...p, widgets: p.widgets.map(w => (w.id === 'w5' ? { ...w, format: { legend: { position: 'bottom' } } } : w)) })) } };
const SD = '2024-07-15', P = { ...E.buildConstruction(), ext: { DASH: BOARD } }, cpm = E.solveCPM(P);
const priced = ganttViewHelpers.gtCostPlan.call({ state: { startDate: SD } }, P, cpm);
const env = { project: P, schedule: cpm, ctx: { startIso: SD, priced } };
const inApp = (t, args, dash = BOARD) => runDashTool(t, dash, normalizeDashArgs(P, t, args).args, env);
const CALLS = { create_from_template: { template: 'tpl-exec' }, add_widget: { catalogue: 'C08', owner: { type: 'wbs', id: 'Groundworks & foundations' } },
  remove_widget: { widget: 'w6' }, move_widget: { widget: 'w9', x: 0, y: 0 }, resize_widget: { widget: 'w5', w: 12, h: 5 },
  set_query: { widget: 'w5', period: 'month', form: 'scurve' }, set_filters: { wbs: 'Superstructure', period: 'month' }, explain_widget: { widget: 'w4' },
  format_widget: { widget: 'w5', format: { series: { 'Late (ALAP) cumulative': { color: '#DC2626' } }, legend: { position: 'hidden' } } },
  paint_format: { widget: 'w5' }, set_page_style: { style: { name: 'Ledger', mode: 'dark' } } };
const REF = Object.fromEntries(DASH_TOOLS.map(t => [t, inApp(t, CALLS[t])]));

console.log('the in-app answers (the reference)');
ok(priced && Object.keys(priced).length > 0, 'the construction demo has a cost plan (gtCostPlan: the rated fallback)');
ok(Object.keys(CALLS).sort().join() === [...DASH_TOOLS].sort().join(), 'one call per dashboard tool', Object.keys(CALLS));
ok(DASH_TOOLS.every(t => REF[t].ok), 'every tool answers on the construction demo', DASH_TOOLS.filter(t => !REF[t].ok).map(t => t + ': ' + REF[t].error));
ok(DASH_TOOLS.filter(t => t !== 'explain_widget').every(t => REF[t].proposal && REF[t].proposal.after) && typeof REF.explain_widget.text === 'string', 'the proposal tools propose a board, explain_widget answers in words');

console.log('the bridge tools: names, schemas, read only');
const names = new Set(TOOLS.map(t => t.name));
ok(DASH_TOOLS.every(t => names.has(dashToolName(t))) && dashTools.length === DASH_TOOLS.length, 'every dashboard tool is a bridge tool', DASH_TOOLS.map(dashToolName));
ok(dashTools.every(t => !t.write && t.annotations.readOnlyHint === true && t.annotations.destructiveHint === false), 'no dashboard tool writes: read only, not destructive');
ok(dashTools.every(t => t.input.properties.dataset && t.input.properties.project && t.input.properties.args && t.input.additionalProperties === false), 'input = dataset | project + args');

const dir = mkdtempSync(join(tmpdir(), 'solv-dash-'));
process.env.SOLV_BRIDGE_DIR = dir;
try {
  const br = createBridge(TOOLS, { ws: workspace(dir), log: join(dir, 'bridge.log') });
  const st = await br.call('solv.project.import', { text: serializeProject(P), name: 'construction-board.json', startDate: SD }, { write: false });
  const recFile = join(dir, 'projects', st.id + '.json'), recBefore = readFileSync(recFile, 'utf8');
  const mcp = createMcpHandler(br, { write: false, remote: false });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  let id = 1;
  const viaMcp = async (name, a) => { const r = await mcp.handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: a } }); return r.result && !r.result.isError ? r.result.structuredContent : r; };
  const viaCli = async (argv) => { let out = ''; const code = await main(argv, { out: s => { out += s; }, err: () => {} }); return code === 0 ? JSON.parse(out) : { code }; };

  console.log('core, MCP and CLI equal the in-app answer for every tool (a staged project with the board)');
  for (const t of DASH_TOOLS) {
    const name = dashToolName(t), a = { project: st.id, args: CALLS[t] }, want = dashHash(REF[t]);
    const core = await br.call(name, a), m = await viaMcp(name, a), c = await viaCli([name, '--project', st.id, '--args', JSON.stringify(CALLS[t])]);
    ok(dashHash(core) === want && dashHash(m) === want && dashHash(c) === want, t + ': core, MCP and CLI hash ' + want, [dashHash(core), dashHash(m), dashHash(c)]);
  }

  const rm = { widget: 'w5', format: { legend: null } }, rmRef = inApp('format_widget', rm), rmCore = await br.call(dashToolName('format_widget'), { project: st.id, args: rm });
  ok(rmRef.ok && !rmRef.proposal.after.boards.pages[0].widgets.find(w => w.id === 'w5').format && dashHash(rmCore) === dashHash(rmRef), 'format_widget: a null removes the key, the same through the bridge', rmRef.error || rmRef.proposal.diff);

  console.log('a shipped dataset (no board yet): the same answer as in-app with no ext.DASH');
  const plain = { ...P, ext: {} }, envPlain = { ...env, project: plain };
  for (const t of ['add_widget', 'create_from_template']) {
    const want = dashHash(runDashTool(t, null, normalizeDashArgs(plain, t, CALLS[t]).args, envPlain));
    ok(dashHash(await br.call(dashToolName(t), { dataset: 'construction', args: CALLS[t] })) === want, t + ' on the dataset equals in-app');
  }
  const cli = await viaCli(['dashboard', 'addwidget', '--dataset', 'construction', '--args', '{"catalogue":"C08"}']);
  ok(cli.ok && cli.proposal.tool === 'add_widget' && cli.proposal.before === null && cli.proposal.diff.includes('+ form: banana · source: cost'), 'CLI solv dashboard addwidget --dataset construction returns the banana proposal', cli);

  console.log('no door applies: a viewer or read-only caller gets the proposal, nothing changes');
  const remote = await br.call(dashToolName('add_widget'), { project: st.id, args: CALLS.add_widget }, { write: false, remote: true });
  ok(dashHash(remote) === dashHash(REF.add_widget), 'a remote read-only caller gets the same proposal');
  ok(readFileSync(recFile, 'utf8') === recBefore, 'the staged project (and its ext.DASH) is byte-identical after every call');
  ok(![...names].some(n => /^solv\.dashboard\.(apply|accept|save|set)$/.test(n)), 'no apply tool on the bridge');

  console.log('bad args stop at the normalizeDashArgs boundary');
  const bad = await br.call(dashToolName('add_widget'), { dataset: 'construction', args: { catalogue: 'C99', code: 'alert(1)' } });
  ok(!bad.ok && /catalogue chart/.test(bad.error), 'an unknown catalogue row and unknown keys are dropped: refused, no proposal', bad);
  const big = await br.call(dashToolName('resize_widget'), { project: st.id, args: { widget: 'w5', w: 999, h: -4 } });
  ok(dashHash(big) === dashHash(inApp('resize_widget', { widget: 'w5', w: 999, h: -4 })) && big.proposal.after.boards.pages[0].widgets.find(w => w.id === 'w5').layout.w <= 12, 'out-of-range sizes are clamped the same on every door', big);
  let threw = null; try { await br.call(dashToolName('add_widget'), { dataset: 'construction', args: {}, sql: 'drop' }); } catch (e) { threw = e.code; }
  ok(threw === 'invalid_input', 'an unknown top-level key is refused by the schema', threw);
  threw = null; try { await br.call(dashToolName('add_widget'), { args: {} }); } catch (e) { threw = e.code; }
  ok(threw === 'invalid_input', 'no dataset and no project is refused', threw);
  const mBad = await viaMcp(dashToolName('add_widget'), { dataset: 'construction', args: 'C08' });
  ok(mBad.result && mBad.result.isError && /invalid_input/.test(mBad.result.content[0].text), 'args that are not an object are refused over MCP', mBad);
} finally { delete process.env.SOLV_BRIDGE_DIR; rmSync(dir, { recursive: true, force: true }); }

console.log('WebMCP: behind the switch, the same answers, never an apply');
const reg = [], fake = { navigator: { modelContext: { registerTool: (t) => { reg.push(t); return { unregister() {} }; } } } };
const app = Object.assign(stubApp(P, E), { gtCostPlan: ganttViewHelpers.gtCostPlan });
app.state.role = 'viewer';
ok(registerWebMcp(app, { env: fake, on: false }).reason === 'off' && !reg.length, 'switch off: no dashboard tool registers');
const w = registerWebMcp(app, { env: fake, on: true });
const wn = reg.map(t => t.name);
ok(w.ok && DASH_TOOLS.every(t => wn.includes('dashboard_' + t)), 'on: every dashboard tool registers', wn);
for (const t of DASH_TOOLS) {
  const r = await reg.find(x => x.name === 'dashboard_' + t).execute(CALLS[t]);
  ok(dashHash(JSON.parse(r.content[0].text)) === dashHash(REF[t]), 'dashboard_' + t + ' over WebMCP equals in-app');
}
ok(app.project.ext.DASH === BOARD && !app.commits.length, 'a viewer tab: nothing applied, no commit');
const wBad = await reg.find(x => x.name === 'dashboard_add_widget').execute({ catalogue: 'C99' });
ok(!JSON.parse(wBad.content[0].text).ok, 'WebMCP: a bad catalogue row is refused');

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
