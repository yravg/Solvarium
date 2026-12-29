// Solvarium bridge (server/bridge): solv.* tools shared by the CLI, the stdio MCP server and the Streamable HTTP server.
// Core (validator, manifest drift, audit), security (inbox names, remote callers, keys, Origin, 401 / 403 / 405 / 413 / 429, quota, tenants),
// projects (XER / MSPDI / xlsx round trips), schedule (j30 optimum 43 through solv.schedule.optimize), change sets, the scenario book
// (synthetic offshore campaign, read back sheet by sheet), MCP protocol and stdio, CLI = MCP = core on every golden call, the contract file,
// and the replay against yraverageMilestone when YRA_MCP_CMD is set.   Usage: node scripts/test-bridge.mjs
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { workspace, validate, canon, schemaHash, createBridge, BridgeError } from '../../server/bridge/core.mjs';
import { solvBridge, TOOLS } from '../../server/bridge/index.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';
import { createHttpServer, keyStore } from '../../server/bridge/http.mjs';
import { main, parseFlags } from '../../server/bridge/solv.mjs';
import { runGoldens, stable, GOLDEN } from '../../server/bridge/goldens.mjs';
import { OFFSHORE_FACTORS, OFFSHORE_WEATHER, offshoreCampaign } from '../../server/bridge/offshore.mjs';
import { decodeSlvContainer, SLV_DOMAIN_MODULES } from '../../server/bridge/slvEnvelope.mjs';
import { readGanttWorkbook, listWorkbookSheets, addDays } from '../src/io/xlsxGantt.js';
import * as E from '../src/engine/engine.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const code = async (f) => { try { await f(); return 'none'; } catch (e) { return e instanceof BridgeError ? e.code : 'thrown: ' + e.message; } };
const dir = mkdtempSync(join(tmpdir(), 'solv-test-')), ws = workspace(join(dir, 'ws')), log = join(dir, 'bridge.log');
process.env.SOLV_BRIDGE_DIR = join(dir, 'ws'); process.env.SOLV_BRIDGE_LOG = log; delete process.env.SOLV_BRIDGE_WRITE;
const b = solvBridge({ ws, log }), L = { write: false, remote: false }, call = (t, a, c = L) => b.call(t, a, c);

try {
  console.log('— core —');
  {
    const s = { type: 'object', additionalProperties: false, required: ['a'], properties: { a: { type: 'integer', minimum: 1 }, b: { type: 'string', enum: ['x', 'y'], default: 'x' }, d: { type: 'string', format: 'date' }, l: { type: 'array', maxItems: 2, items: { type: 'number' } } } };
    ok(JSON.stringify(validate(s, { a: 2 })) === '{"a":2,"b":"x"}', 'validator fills defaults and leaves absent optionals out');
    const bad = [{}, { a: 0 }, { a: 1.5 }, { a: 1, b: 'z' }, { a: 1, c: 1 }, { a: 1, d: '2027-13-40' }, { a: 1, l: [1, 2, 3] }, { a: 1, l: ['1'] }];
    const codes = await Promise.all(bad.map(v => code(() => validate(s, v))));
    ok(codes.every(c => c === 'invalid_input'), 'validator refuses missing, below minimum, non-integer, outside enum, unknown property, bad date, too many items, wrong item type');
    ok(canon({ b: 1, a: { d: 2, c: [{ f: 1, e: 2 }] } }) === '{"a":{"c":[{"e":2,"f":1}],"d":2},"b":1}', 'canonical JSON sorts keys at every depth, keeps array order');
    const t = TOOLS[0], shuffled = { ...t, input: JSON.parse(JSON.stringify(t.input, Object.keys(t.input).reverse())) };
    ok(schemaHash(t) === schemaHash(shuffled) && /^[0-9a-f]{64}$/.test(schemaHash(t)), 'schema hash is sha256 hex and does not depend on key order');
    ok(await code(() => createBridge([{ ...t, name: 'solv.Bad' }], { ws, log })) === 'thrown: tool name solv.Bad is not solv.<noun>.<verb>', 'a tool name outside solv.<noun>.<verb> is refused at start');
    ok(TOOLS.every(x => x.input.type === 'object' && x.input.additionalProperties === false && x.output && x.description && x.title && x.since && x.annotations), 'every tool: object input with additionalProperties false, an output schema, title, description, since, annotations');
    const committed = existsSync(join(REPO, 'bridge.manifest.json')) ? JSON.parse(readFileSync(join(REPO, 'bridge.manifest.json'), 'utf8')) : null, now = b.manifest();
    const drift = committed ? now.tools.filter(x => { const c = committed.tools.find(y => y.name === x.name); return !c || c.hash !== x.hash || c.since !== x.since; }).map(x => x.name) : ['no bridge.manifest.json'];
    ok(committed && committed.bridgeVersion === now.bridgeVersion && committed.tools.length === now.tools.length && !drift.length, 'bridge.manifest.json matches the tools (on a change: bump since / bridgeVersion, then node server/bridge/solv.mjs manifest --write)' + (drift.length ? ' — drift: ' + drift.join(', ') : ''));
    ok(await code(() => call('solv.nope.tool', {})) === 'unknown_tool' && await code(() => call('solv.schedule.cpm', { project: 'x' })) === 'invalid_input' && await code(() => call('solv.schedule.cpm', { project: 'p-00000000' })) === 'not_found', 'errors: unknown_tool, invalid_input, not_found');
    const lines = readFileSync(log, 'utf8').trim().split('\n');
    ok(lines.length >= 3 && lines.every(l => /^\d{4}-\d{2}-\d{2}T\S+Z solv\.[a-z]+(\.[a-z]+(?:_[a-z]+)*){1,2} [0-9a-f]{12} (ok|invalid_input|forbidden|not_found|unknown_tool|unavailable|quota_exceeded)$/.test(l)), 'audit: one line per call, <iso> <tool> <sha12> <status>');
  }

  console.log('— security —');
  {
    writeFileSync(join(ws.inbox, 'plan.xer'), 'x');
    const names = ['../plan.xer', '..\\plan.xer', 'C:\\plan.xer', '/etc/passwd', 'sub/plan.xer', '.hidden'];
    const c = await Promise.all(names.map(n => code(() => call('solv.project.import', { file: n }))));
    ok(c.every(x => x === 'invalid_input'), 'inbox: a path, a drive, a folder or a hidden name is refused (' + c.join(',') + ')');
    ok(await code(() => call('solv.project.import', { file: 'missing.xer' })) === 'not_found', 'inbox: a name not there is not_found');
    const R = { remote: true, write: false };
    ok(await code(() => call('solv.project.import', { file: 'plan.xer' }, R)) === 'forbidden' && await code(() => call('solv.inbox.list', {}, R)) === 'forbidden', 'a remote caller gets no inbox file and no inbox list');
    ok(await code(() => call('solv.project.import', { text: 'x', dataset: 'j30' })) === 'invalid_input' && await code(() => call('solv.project.import', {})) === 'invalid_input', 'import takes exactly one source');
    ok(!b.list(L).some(t => /path/i.test(JSON.stringify(Object.keys(t.inputSchema.properties || {})))), 'no tool takes a path argument');
    const info = await call('solv.server.info', {}, R);
    ok(info.workspace === null && info.inbox === null && info.remote === true, 'server.info hides the workspace and inbox from a remote caller');
  }

  console.log('— projects —');
  let off;
  {
    const c = await call('solv.project.import', { dataset: 'construction' }), cpm0 = await call('solv.schedule.cpm', { project: c.id, limit: 0 });
    const xer = await call('solv.project.export', { project: c.id, format: 'xer', inline: true });
    const back = await call('solv.project.import', { text: xer.text, name: 'demo.xer' }), cpm1 = await call('solv.schedule.cpm', { project: back.id, limit: 0 });
    ok(back.format === 'xer' && back.activities === 30 && cpm1.plan.makespan === cpm0.plan.makespan && cpm1.plan.finish === cpm0.plan.finish && back.startDate === c.startDate, 'XER round trip: 30 activities, same CPM finish ' + cpm0.plan.finish + ', same day 0');
    const msp = await call('solv.project.export', { project: c.id, format: 'mspdi', inline: true }), mb = await call('solv.project.import', { text: msp.text, name: 'demo.xml' });
    ok(/schemas\.microsoft\.com\/project/.test(msp.text) && mb.activities >= 30, 'MS Project XML export reads back (' + mb.activities + ' activities)');
    off = await call('solv.project.import', { dataset: 'offshore' });
    const xl = await call('solv.project.export', { project: off.id, format: 'xlsx', engine: 'airl', inline: true }), xb = await call('solv.project.import', { base64: xl.base64, name: 'campaign.xlsx' });
    ok(xl.path && existsSync(xl.path) && xb.activities > 0 && /xlsx|gantt/i.test(xb.format), 'xlsx vessel Gantt export is a file in the out folder and reads back (' + xb.format + ', ' + xb.activities + ' bars)');
    const csv = await call('solv.project.export', { project: c.id, format: 'csv', inline: true }), js = await call('solv.project.export', { project: c.id, format: 'json', inline: true });
    ok(csv.text.split('\n').length > 30 && (await call('solv.project.import', { text: js.text, name: 'p.json' })).activities === 30, 'CSV export and Solvarium JSON round trip');
    const g = await call('solv.project.get', { project: c.id, limit: 2, offset: 1 });
    ok(g.total === 30 && g.activities.length === 2 && g.activities[0].id === 'A2' && g.resources.length === 6, 'project.get pages the activities');
    ok((await call('solv.project.list', {})).projects.some(p => p.id === c.id), 'project.list shows staged projects');
    const r = await call('solv.project.call', { project: c.id, method: 'sol_cpm_critical' });
    ok(Array.isArray(r.result) && r.result.includes('A30'), 'project.call runs the app sol_* method on the staged project');
    ok(await code(() => call('solv.project.call', { project: c.id, method: 'sol_nope' })) === 'unknown_tool' && (await call('solv.project.methods', {})).methods.length > 10, 'project.methods lists the app methods; an unknown one is unknown_tool');
  }

  console.log('— schedule —');
  {
    const j = await call('solv.project.import', { dataset: 'j30' });
    const o1 = await call('solv.schedule.optimize', { project: j.id, iterations: 20000, seed: 12 }), o2 = await call('solv.schedule.optimize', { project: j.id, iterations: 20000, seed: 12, save: true });
    ok(o1.makespan === 43 && o1.cpmMakespan === 38 && o1.replayed, 'j30: solv.schedule.optimize reaches the optimum 43 (CPM 38) and the order replays through plain AIRL');
    ok(JSON.stringify(o1.order) === JSON.stringify(o2.order), 'same seed and iterations give the same order');
    const lv = await call('solv.schedule.level', { project: j.id });
    ok(lv.rule === 'stored order' && lv.levelled.makespan === 43, 'a saved order is the levelled plan of the staged project');
    const lvl = await call('solv.schedule.level', { project: off.id }), cp = await call('solv.schedule.cpm', { project: off.id, criticalOnly: true });
    ok(cp.plan.makespan === 109 && lvl.levelled.makespan === 119 && lvl.overloads.length > 0 && cp.critical.includes('HUC'), 'offshore: CPM 109 d, levelled 119 d, the CPM plan overloads a vessel');
    const h = await call('solv.schedule.health', { project: off.id, markdown: true });
    ok(h.checks.filter(x => x.no != null).length === 14 && h.score >= 0 && h.score <= 100 && /Health Report/.test(h.markdown), 'health: strict DCMA 14 checks, a score, the markdown report');
    const d = await call('solv.schedule.drag', { project: off.id, limit: 3 });
    ok(d.rows.length === 3 && d.rows[0].drag >= d.rows[1].drag && d.rows[0].id === 'HUC', 'drag: largest first (HUC)');
    const m1 = await call('solv.risk.montecarlo', { project: off.id, iterations: 400, seed: 9 }), m2 = await call('solv.risk.montecarlo', { project: off.id, iterations: 400, seed: 9 });
    const P = Object.fromEntries(m1.percentiles.map(x => [x.p, x.makespan]));
    ok(JSON.stringify(m1) === JSON.stringify(m2) && P[10] <= P[50] && P[50] <= P[90] && P[90] > m1.deterministic.makespan, 'Monte Carlo: seeded and repeatable, P10 <= P50 <= P90, P90 past the deterministic finish');
    ok(await code(() => call('solv.risk.montecarlo', { project: off.id, ranges: [{ activity: 'HUA', o: 30, ml: 20, p: 40 }] })) === 'invalid_input', 'Monte Carlo refuses a range with o > ml');
    const ch = await call('solv.chart.items', { project: off.id, milestonesOnly: true });
    ok(ch.today === '2027-01-04' && ch.items.length === 5 && ch.items.every(i => i.milestone && !i.end && /^\d{4}-\d{2}-\d{2}$/.test(i.start) && i.lane), 'chart.items in the yra.chart.create shape (milestones, lanes, today)');
    const cmp = await call('solv.schedule.compare', { a: off.id, b: off.id });
    ok(cmp.same && cmp.deltaDays === 0, 'compare: a project against itself is the same');
  }

  console.log('— change sets —');
  {
    const before = await call('solv.schedule.cpm', { project: off.id, limit: 0 });
    const pv = await call('solv.changeset.preview', { project: off.id, label: 'late HLV', engine: 'airl', changes: [{ activity: 'HMOB', field: 'lag', related: 'START', op: 'add', value: 14 }, { text: 'add 5 days to Hook-up and commissioning C' }], stage: true });
    const after = await call('solv.schedule.cpm', { project: off.id, limit: 0 });
    ok(pv.edits.length === 2 && pv.edits[0].before === 40 && pv.edits[0].after === 54 && pv.deltaDays > 0, 'preview: structured lag edit and plain-words edit, the levelled finish moves +' + pv.deltaDays + ' d');
    ok(after.plan.finish === before.plan.finish && pv.staged && (await call('solv.project.get', { project: pv.staged, limit: 0 })).project.parent === off.id, 'the source project is unchanged; stage keeps the copy with its parent');
    const v = await call('solv.changeset.validate', { project: off.id, changes: [{ wbs: 'CSV', field: 'duration', op: 'multiply', value: 0.5 }] });
    ok(v.edits.length === 3 && v.edits.every(e => e.after === 10), 'validate: a WBS-wide change lists one edit per activity');
    ok(await code(() => call('solv.changeset.validate', { project: off.id, changes: [{ activity: 'NOPE', field: 'duration', value: 1 }] })) === 'not_found' && await code(() => call('solv.changeset.validate', { project: off.id, changes: [{ text: 'make it nice' }] })) === 'invalid_input', 'validate: unknown activity is not_found, unreadable words are invalid_input');
  }

  console.log('— scenarios and the Excel scenario book —');
  {
    const factors = [{ name: 'Jacket transport', options: [{ name: 'Cargo barge' }, { name: 'Self-float tow', changes: [{ activities: ['TJA', 'TJB', 'TJC'], field: 'duration', op: 'multiply', value: 1.75 }] }, { name: 'Heavy transport vessel', changes: [{ activities: ['TJA', 'TJB', 'TJC'], field: 'duration', op: 'set', value: 2 }] }] }, OFFSHORE_FACTORS[1]];
    const g = await call('solv.scenario.generate', { project: off.id, factors, name: 'Campaign options' });
    ok(g.scenarios.length === 9 && g.scenarios[0].edits === 0 && g.scenarios[0].options['HLV window'] === 'On contract date', '2 factors x 3 options = 9 scenarios, the all-reference one first with no edit');
    ok(await code(() => call('solv.scenario.generate', { project: off.id, factors: [...OFFSHORE_FACTORS, ...OFFSHORE_FACTORS, OFFSHORE_FACTORS[1]] })) === 'invalid_input', 'more than 64 scenarios is refused');
    const run = await call('solv.scenario.run', { set: g.set, ldRate: 100000 });
    const late = run.scenarios.find(s => s.options['HLV window'] === 'HLV 14 d late' && s.options['Jacket transport'] === 'Cargo barge');
    ok(run.scenarios.length === 9 && late.deltaDays > 0 && late.ldExposure > 0 && late.keyDates.length === 3, 'run: the late HLV finishes later and carries LD exposure on its key dates');
    const rk = await call('solv.scenario.rank', { set: g.set, ldRate: 100000 });
    ok(rk.ranking[0].rank === 1 && rk.ranking[0].best && rk.ranking.every((r, i) => !i || r.score >= rk.ranking[i - 1].score), 'rank: best first, scores ascending');
    const st = await call('solv.scenario.study', { project: off.id, factors: OFFSHORE_FACTORS, weather: OFFSHORE_WEATHER, ldRate: 150000, standbyRate: 90000, name: 'Full matrix' });
    ok(st.scenarios.length === 24 && st.scenarios[1].variantOf === st.scenarios[0].project && st.scenarios[1].name === 'Scenario 1 WOW', 'study: 12 combinations, each with its WOW weather variant');
    const buf = readFileSync(st.book.path), tabs = listWorkbookSheets(buf).map(s => s.name);
    ok(JSON.stringify(tabs.slice(0, 5)) === JSON.stringify(['Options', 'Impact summary', 'Scope and key dates', 'Summary', 'Changes']) && tabs.length === 29, 'book: Options, Impact summary, Scope and key dates, Summary, Changes, then 24 scenario sheets');
    const p0 = offshoreCampaign(), byName = new Map(st.scenarios.map(s => [s.name, s]));
    let same = true;
    for (const name of ['Scenario 1', 'Scenario 3 WOW', 'Scenario 12']) {
      const s = byName.get(name), cpm = await call('solv.schedule.cpm', { project: s.project, engine: 'airl', limit: 1000 });
      const want = cpm.activities.filter(a => a.dur > 0).map(a => a.wbs + '|' + a.name + '|' + a.start + '|' + a.finish).sort();
      const got = readGanttWorkbook(buf, { sheet: name }).rows.filter(r => r.kind === 'vessel').flatMap(r => r.spans.map(x => r.label + '|' + x.label + '|' + x.start + '|' + x.end)).sort();
      const vessels = new Set(got.map(x => x.split('|')[0]).filter(v => v !== 'Yard'));
      same = same && want.filter(w => !w.startsWith('Yard')).every(w => got.includes(w)) && vessels.size === 5;
    }
    ok(same && p0.resources.length === 5, 'scenario sheets read back with one row per vessel and every vessel bar on its AIRL dates');
    const { unzipSync, strFromU8 } = await import('fflate'), pkg = unzipSync(new Uint8Array(buf)), all = Object.keys(pkg).filter(k => /^xl\/worksheets\/.*\.xml$/.test(k)).map(k => strFromU8(pkg[k])).join('') + (pkg['xl/sharedStrings.xml'] ? strFromU8(pkg['xl/sharedStrings.xml']) : '');
    ok(all.includes('√') && all.includes('Self-float tow') && /MAX\(0,-/.test(all) && all.includes('Weather · Scenario 1 WOW'), 'book: the option matrix with √ / X, live LD formulas, the weather comparison columns');
    ok(st.ranking.length === 24 && st.book.best === st.ranking[0].name, 'study: ranking and the best scenario named in the book answer');
    const longest = run.scenarios.reduce((m, x) => (x.deltaDays > m.deltaDays ? x : m)), tplXl = await call('solv.project.export', { project: longest.project, format: 'xlsx', engine: 'airl', inline: true }), tpl = await call('solv.scenario.book', { set: g.set, templateBase64: tplXl.base64 });
    ok(tpl.template === true && tpl.sheets.length >= 9 + 5, 'book with a template (the longest scenario as a Gantt workbook): every scenario sheet is a copy of the template schedule sheet');
    const ls = await call('solv.scenario.list', { set: g.set });
    ok(ls.sets.length >= 2 && ls.detail.factors.length === 2, 'scenario.list shows the sets and one set in detail');
  }

  console.log('— MCP protocol —');
  {
    const h = createMcpHandler(b, L);
    const init = await h.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    ok(init.result.protocolVersion === '2025-06-18' && init.result.serverInfo.name === 'solvarium' && init.result.capabilities.prompts && init.result.instructions, 'initialize: negotiates 2025-06-18, tools + prompts + resources, instructions');
    ok(await h.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }) === null, 'a notification gets no answer');
    const tl = (await h.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools;
    ok(tl.length === b.list(L).length && tl.every(t => t.outputSchema && t.inputSchema), 'tools/list: every tool with input and output schema');
    const bad = (await h.handle({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.schedule.cpm', arguments: { project: 'p-00000000' } } })).result;
    ok(bad.isError && /^not_found: /.test(bad.content[0].text), 'a tool error is a result with isError and "<code>: <message>"');
    const good = (await h.handle({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'solv.datasets.list', arguments: {} } })).result;
    ok(!good.isError && good.structuredContent.datasets.length === 5 && JSON.parse(good.content[0].text).datasets.length === 5, 'structuredContent and the same JSON as text');
    const old = createMcpHandler(b, L);
    const v0 = (await old.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } })).result.protocolVersion, t0 = (await old.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).result.tools;
    ok(v0 === '2024-11-05' && t0.every(t => !t.outputSchema), '2024-11-05 client: no outputSchema / structuredContent');
    ok((await createMcpHandler(b, L).handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '1999-01-01' } })).result.protocolVersion === '2025-11-25', 'an unknown version gets the newest');
    const pr = await h.handle({ jsonrpc: '2.0', id: 5, method: 'prompts/get', params: { name: 'scenario-study', arguments: { project: off.id } } });
    ok(pr.result.messages[0].content.text.includes('solv.scenario.study') && (await h.handle({ jsonrpc: '2.0', id: 6, method: 'prompts/get', params: { name: 'scenario-study', arguments: {} } })).error.code === -32602, 'prompts: scenario-study fills in; a missing argument is -32602');
    const rs = await h.handle({ jsonrpc: '2.0', id: 7, method: 'resources/read', params: { uri: 'solv://manifest' } }), rp = await h.handle({ jsonrpc: '2.0', id: 8, method: 'resources/read', params: { uri: 'solv://project/' + off.id } });
    ok(JSON.parse(rs.result.contents[0].text).tools.length === TOOLS.length && JSON.parse(rp.result.contents[0].text).project.id === off.id, 'resources: the manifest and a project by its URI');
    const batch = await h.handle([{ jsonrpc: '2.0', id: 9, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 10, method: 'nope' }]);
    ok(batch.length === 2 && batch[1].error.code === -32601, 'a batch answers each request, skips notifications; unknown method -32601');
  }

  console.log('— stdio —');
  {
    const child = spawn(process.execPath, [join(REPO, 'server/bridge/stdio.mjs')], { env: { ...process.env, SOLV_BRIDGE_DIR: join(dir, 'ws') }, stdio: ['pipe', 'pipe', 'pipe'] });
    let outText = '';
    child.stdout.on('data', d => { outText += d; });
    const msgs = [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 't', version: '1' } } }, { jsonrpc: '2.0', method: 'notifications/initialized' }, { jsonrpc: '2.0', id: 2, method: 'tools/list' }, { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'solv.schedule.cpm', arguments: { project: off.id, limit: 1 } } }];
    child.stdin.end(msgs.map(m => JSON.stringify(m)).join('\n') + '\nnot json\n');
    await new Promise(r => child.on('close', r));
    const lines = outText.trim().split('\n'), parsed = lines.map(l => { try { return JSON.parse(l); } catch { return null; } });
    ok(parsed.every(Boolean) && parsed.length === 4, 'stdout carries only JSON-RPC lines (3 answers + 1 parse error)');
    ok(parsed[0].result.protocolVersion === '2025-11-25' && parsed[1].result.tools.length === TOOLS.filter(t => !t.write).length && parsed[2].result.structuredContent.plan.makespan === 109 && parsed[3].error.code === -32700, 'stdio: initialize, tools/list, tools/call on the shared workspace, parse error');
  }

  console.log('— Streamable HTTP —');
  {
    const ks = keyStore(join(dir, 'keys.json')), A = ks.add('alpha', 'free'), B = ks.add('beta', 'pro');
    ok(/^solv_[\w-]{32}$/.test(A.key) && !readFileSync(join(dir, 'keys.json'), 'utf8').includes(A.key), 'keys: solv_ + 24 random bytes; only the hash is stored');
    const srv = createHttpServer({ bridge: b, keys: ks, env: { SOLV_HTTP_MAX_BODY: '20000', SOLV_RATE_LIMIT: '30', SOLV_ALLOWED_ORIGINS: 'https://app.example.test' } });
    process.env.SOLV_FREE_QUOTA = '4';
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const url = 'http://127.0.0.1:' + srv.address().port + '/mcp';
    const post = (key, body, headers = {}) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: 'Bearer ' + key } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, params });
    ok((await post(null, rpc(1, 'ping'))).status === 401 && (await post('solv_' + 'x'.repeat(32), rpc(1, 'ping'))).status === 401, '401 without a key or with an unknown key');
    ok((await post(A.key, rpc(1, 'ping'), { origin: 'https://evil.example' })).status === 403 && (await post(A.key, rpc(1, 'ping'), { origin: 'https://app.example.test' })).status === 200 && (await post(A.key, rpc(1, 'ping'), { origin: 'http://localhost:33033' })).status === 200, '403 for a foreign Origin; loopback and listed origins pass');
    ok((await fetch(url, { headers: { authorization: 'Bearer ' + A.key } })).status === 405 && (await fetch(url.replace('/mcp', '/healthz'))).status === 200, 'GET /mcp is 405; /healthz answers');
    ok((await post(A.key, rpc(1, 'tools/call', { name: 'solv.project.import', arguments: { text: 'x'.repeat(30000) } }))).status === 413, '413 over the body cap');
    ok((await post(A.key, '{nope')).status === 400 && (await post(A.key, { jsonrpc: '2.0', method: 'notifications/initialized' })).status === 202, 'a parse error is 400; a notification is 202');
    const imp = await (await post(A.key, rpc(2, 'tools/call', { name: 'solv.project.import', arguments: { dataset: 'construction' } }))).json();
    const lsA = await (await post(A.key, rpc(3, 'tools/call', { name: 'solv.project.list', arguments: {} }))).json(), lsB = await (await post(B.key, rpc(3, 'tools/call', { name: 'solv.project.list', arguments: {} }))).json();
    ok(lsA.result.structuredContent.projects.length === 1 && lsB.result.structuredContent.projects.length === 0, 'tenants: one key never sees the projects of another or of local callers');
    const ex = await (await post(A.key, rpc(4, 'tools/call', { name: 'solv.project.export', arguments: { project: imp.result.structuredContent.id, format: 'xer' } }))).json();
    ok(ex.result.structuredContent.path === null && ex.result.structuredContent.text.includes('%T'), 'a remote export comes inline, without a server path');
    await post(A.key, rpc(5, 'tools/call', { name: 'solv.datasets.list', arguments: {} }));
    const q = await (await post(A.key, rpc(5, 'tools/call', { name: 'solv.datasets.list', arguments: {} }))).json();
    ok(q.result.isError && /^quota_exceeded: the free plan allows 4 tool calls/.test(q.result.content[0].text), 'free plan: the 5th tool call in a month is a quota_exceeded tool result');
    ok(!(await (await post(B.key, rpc(5, 'tools/call', { name: 'solv.datasets.list', arguments: {} }))).json()).result.isError && ks.list().find(k => k.id === A.id).calls === 4, 'pro plan is not capped; usage is counted per key');
    ks.revoke(B.id);
    ok((await post(B.key, rpc(1, 'ping'))).status === 401, 'a revoked key is 401');
    let r429 = 0; for (let i = 0; i < 31; i++) { const r = await post(A.key, rpc(1, 'ping')); if (r.status === 429) { r429 = r.headers.get('retry-after'); break; } }
    ok(r429 === '60', '429 past the rate limit, retry-after 60');
    await new Promise(r => srv.close(r)); delete process.env.SOLV_FREE_QUOTA;
    const { listen } = await import('../../server/bridge/http.mjs');
    ok(await code(() => listen({ port: 0, host: '0.0.0.0', bridge: b })) === 'forbidden', 'binding a public address needs SOLV_HTTP_PUBLIC=1');
  }

  console.log('— browser console —');
  {
    const { createConsole, listenConsole } = await import('../../server/bridge/console.mjs'), srv = createConsole({ bridge: b, ctx: L });
    await new Promise(r => srv.listen(0, '127.0.0.1', r));
    const base = 'http://127.0.0.1:' + srv.address().port, tok = srv.token, j = { 'content-type': 'application/json' };
    const wrongToken = (tok.startsWith('x') ? 'y' : 'x') + tok.slice(1);
    const page = await (await fetch(base + '/')).text();
    ok(page.includes('content="' + tok + '"') && !page.includes('__SOLV_TOKEN__') && page.includes('Run the whole workflow'), 'console page served with this start\'s token');
    ok((await fetch(base + '/call', { method: 'POST', headers: j, body: '{"tool":"solv.datasets.list"}' })).status === 401 && (await fetch(base + '/call', { method: 'POST', headers: { ...j, 'x-solv-token': wrongToken }, body: '{"tool":"solv.datasets.list"}' })).status === 401, 'a call without the token or with a wrong one is 401');
    ok((await fetch(base + '/call', { method: 'POST', headers: { ...j, 'x-solv-token': tok, origin: 'https://evil.example' }, body: '{}' })).status === 403, 'a call from another site (Origin) is 403');
    const http = await import('node:http'), viaHost = await new Promise(r => http.get({ host: '127.0.0.1', port: srv.address().port, path: '/', headers: { host: 'rebind.example:' + srv.address().port } }, res => { res.resume(); r(res.statusCode); }));
    ok(viaHost === 403, 'a foreign Host header (DNS rebinding) is 403');
    const run = await (await fetch(base + '/call', { method: 'POST', headers: { ...j, 'x-solv-token': tok, origin: base }, body: JSON.stringify({ tool: 'solv.schedule.cpm', args: { project: off.id, limit: 0 } }) })).json();
    const bad = await (await fetch(base + '/call', { method: 'POST', headers: { ...j, 'x-solv-token': tok }, body: JSON.stringify({ tool: 'solv.nope.tool' }) })).json();
    const info = await (await fetch(base + '/info', { method: 'POST', headers: { ...j, 'x-solv-token': tok } })).json();
    ok(run.ok && run.result.plan.makespan === 109 && bad.ok === false && bad.code === 'unknown_tool' && info.tools.length === b.list(L).length && info.demo.factors.length === 3, 'console calls the same bridge: offshore CPM 109, unknown_tool, tool list and demo factors');
    await new Promise(r => srv.close(r));
    ok(await code(() => listenConsole({ port: 0, host: '0.0.0.0', bridge: b })) === 'forbidden', 'the console never binds a public address');
  }

  console.log('— CLI = MCP = core (golden calls) —');
  {
    const core = await runGoldens((t, a) => call(t, a));
    const io = () => { const o = { text: '', err: '' }; return [o, { out: s => { o.text += s; }, err: s => { o.err += s; } }]; };
    const cli = await runGoldens(async (t, a) => { const [o, w] = io(), c = await main([t, '--json', JSON.stringify(a)], w); if (c) throw new Error(t + ': ' + o.err); return JSON.parse(o.text); });
    const h = createMcpHandler(b, L); await h.handle({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
    const mcp = await runGoldens(async (t, a) => { const r = await h.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: t, arguments: a } }); if (r.result.isError) throw new Error(r.result.content[0].text); return r.result.structuredContent; });
    const S = x => JSON.stringify(stable(x.map(c => c.result)));
    ok(core.length === GOLDEN.length && S(core) === S(cli) && S(core) === S(mcp), 'every golden call gives the same answer through the core, the CLI and MCP (' + GOLDEN.length + ' calls)');
    let valid = true;
    for (const c of core) { try { validate(b.tool(c.tool).output, c.result); } catch (e) { valid = false; console.log('      ' + c.tool + ': ' + e.message); } }
    ok(valid, 'every golden answer matches its output schema');
    const { args } = parseFlags(['--project', 'p-1a2b3c4d', '--limit', '5', '--critical-only', '--engine', 'airl'], b.tool('solv.schedule.cpm').input);
    ok(JSON.stringify(args) === '{"project":"p-1a2b3c4d","limit":5,"criticalOnly":true,"engine":"airl"}', 'CLI flags: kebab-case to camelCase, numbers and booleans coerced from the schema');
    const [o2, w2] = io(), c2 = await main(['schedule', 'cpm', '--project', 'p-00000000'], w2), [o3, w3] = io(), c3 = await main(['nope'], w3);
    ok(c2 === 4 && /^error not_found: /.test(o2.err) && c3 === 5, 'CLI exit codes: not_found 4, unknown_tool 5; the error goes to stderr');
    const out = join(dir, 'book.xlsx'), set = core.find(c => c.tool === 'solv.scenario.generate').result.set, [o4, w4] = io(), c4 = await main(['scenario', 'book', '--set', set, '--inline', '--out', out], w4);
    ok(c4 === 0 && listWorkbookSheets(readFileSync(out))[0].name === 'Options', 'CLI --out writes the workbook from an inline answer');
    void o3; void o4;
  }

  console.log('— Wave D: format-universal CRUD, .slv module preservation, atomic rollback & exports —');
  {
    const base = await call('solv.project.import', { dataset: 'construction' });
    const rawRec = ws.load(base.id);
    const parsedProj = JSON.parse(rawRec.project);
    parsedProj.risk = { distributions: [{ act: 'A1', o: 2, ml: 4, p: 8 }] };
    parsedProj.optimization = { bestSeed: 42, objective: 'makespan' };
    parsedProj.forensics = { windows: [{ id: 'W1', delta: 3 }] };
    parsedProj.generative = { templateId: 'epc-v1' };
    parsedProj.quality_and_field = { dcmaTarget: 92 };
    parsedProj.views = { activeLayout: 'p6-classic' };
    parsedProj.extensions = { installed: ['ext.sample'] };
    parsedProj.dictionaries = { sharedScope: true };
    parsedProj.envelope = { source_format: 'xer', rawTables: ['%T\tCUSTOM_TBL'] };
    parsedProj.ext = { ...(parsedProj.ext || {}), F209: { pin: true }, F210: { curve: 'BELL' }, dictionaries: { financialPeriods: [{ id: 'FP-1', name: 'Jan', locked: false }] } };
    rawRec.project = JSON.stringify(parsedProj);
    rawRec.envelope = parsedProj.envelope;
    ws.save(base.id, rawRec);

    const formats = ['slv', 'sprj', 'xer', 'p6xml', 'mspdi', 'json'];
    let allFormatsOk = true;
    for (const fmt of formats) {
      const dry = await call('solv.changes.apply', {
        project: base.id,
        format: fmt,
        dryRun: true,
        recalculate: false,
        note: 'dry-check-' + fmt,
        operations: [{ op: 'activity.set', params: { activity: 'A1', notes: 'fmt-' + fmt }, meta: { fmt } }],
      });
      if (dry.format !== fmt || !dry.dryRun || dry.committed || dry.recalculated || !dry.envelopePreserved) allFormatsOk = false;
    }
    ok(allFormatsOk, 'solv.changes.apply dry-run & raw mode (--recalculate false) across all 6 formats (.slv/.sprj/.xer/p6xml/mspdi/json)');

    const rollbackCode = await code(() => call('solv.changes.apply', {
      project: base.id,
      format: 'slv',
      operations: [
        { op: 'activity.set', params: { activity: 'A1', notes: 'should-rollback' }, meta: 'op0' },
        { op: 'activity.set', params: { activity: 'NO_SUCH_ACT', notes: 'boom' }, meta: 'op1' },
      ],
    }));
    const afterRollback = JSON.parse(ws.load(base.id).project);
    ok(rollbackCode === 'not_found' && afterRollback.activities.find(x => x.id === 'A1').notes !== 'should-rollback', 'solv.changes.apply rolls back 100% atomically on mid-batch error');

    const batch = await call('solv.changes.apply', {
      project: base.id,
      format: 'slv',
      note: 'wave-d-full-crud',
      operations: [
        { op: 'relationship.add', params: { predecessor: 'A1', successor: 'A5', type: 'SS', lag: 2, comments: 'overlap' }, meta: 'rel' },
        { op: 'relationship.set', params: { predecessor: 'A1', successor: 'A5', matchType: 'SS', lag: 3, comments: 'updated' }, meta: 'rel' },
        { op: 'code.set', params: { scope: 'activity', targetId: 'A1', codeType: 'AREA', value: 'NORTH' }, meta: 'code' },
        { op: 'notebook.set', params: { activity: 'A1', topic: 'Scope', text: 'Foundation prep' }, meta: 'nb' },
        { op: 'udf.set', params: { scope: 'activity', targetId: 'A1', field: 'Contractor', value: 'GZS' }, meta: 'udf' },
        { op: 'feedback.set', params: { activity: 'A1', text: 'Ready for pour', author: 'site' }, meta: 'fb' },
        { op: 'account.add', params: { id: 'CA-01', name: 'Civil Direct' }, meta: 'acc' },
        { op: 'expense.add', params: { id: 'EXP-1', activity: 'A1', name: 'Concrete Pump', accountId: 'CA-01', budgetCost: 15000 }, meta: 'exp' },
        { op: 'risk.add', params: { id: 'RSK-1', name: 'Heavy rain', probability: 0.4, impactDays: 5 }, meta: 'rsk' },
        { op: 'risk.assign', params: { id: 'RSK-1', activity: 'A1' }, meta: 'rsk' },
        { op: 'document.add', params: { id: 'DOC-1', title: 'Pour Permit', version: 'R1' }, meta: 'doc' },
        { op: 'document.link', params: { id: 'DOC-1', activity: 'A1' }, meta: 'doc' },
        { op: 'wbs.add', params: { id: 'WBS-X', name: 'Wave D Scope' }, meta: 'wbs' },
        { op: 'wbs.ev.set', params: { id: 'WBS-X', computeMethod: '50_50', etcMethod: 'pf_cpi' }, meta: 'wbs' },
        { op: 'wbs.notebook.set', params: { id: 'WBS-X', topic: 'Notes', text: 'Tracked weekly' }, meta: 'wbs' },
        { op: 'project.set', params: { currency: 'USD', mustFinishBy: '2025-06-30' }, meta: 'proj' },
        { op: 'funding.add', params: { id: 'FND-1', name: 'Capex Pool', amount: 250000 }, meta: 'fnd' },
        { op: 'issue.add', params: { id: 'ISS-1', title: 'Permit lead time', priority: 'high' }, meta: 'iss' },
        { op: 'threshold.add', params: { id: 'THR-1', name: 'Makespan cap', metric: 'makespan', upperBound: 10 }, meta: 'thr' },
        { op: 'calendar.add', params: { id: 'CAL-6D', name: '6-day shift', week: [1, 1, 1, 1, 1, 1, 0] }, meta: 'cal' },
        { op: 'resource.add', params: { id: 'CRN', name: 'Crane Crew', cap: 2, costPerUnit: 500 }, meta: 'res' },
        { op: 'rate.set', params: { resource: 'CRN', tier: 1, effectiveDate: '2024-07-15', pricePerUnit: 550 }, meta: 'rate' },
        { op: 'steptemplate.add', params: { id: 'ST-1', name: 'QC Gate', steps: [{ name: 'Inspect', weight: 50 }, { name: 'Approve', weight: 50 }] }, meta: 'tpl' },
        { op: 'steptemplate.apply', params: { templateId: 'ST-1', activities: ['A1', 'A2'] }, meta: 'tpl' },
      ],
    });
    ok(batch.committed && batch.operationCount === 24 && batch.envelopePreserved && SLV_DOMAIN_MODULES.every(m => batch.slvModulesPreserved.includes(m)), 'atomic 24-op CRUD batch committed preserving all 9 .slv domain modules + SourceEnvelope');

    const mon = await call('solv.threshold.monitor', { project: base.id, createIssues: true });
    ok(mon.breachCount >= 1 && mon.breaches[0].thresholdId === 'THR-1', 'threshold.monitor flags real makespan breach');

    const blAdd = await call('solv.baseline.add', { project: base.id, baselineId: 'BL-1', slot: 'project' });
    const blCopy = await call('solv.baseline.copy', { project: base.id, sourceId: 'BL-1', targetId: 'BL-2' });
    await call('solv.activity.set', { project: base.id, activity: 'A1', dur: 25 });
    const blRev = await call('solv.baseline.revert', { project: base.id, baselineId: 'BL-1' });
    const blRest = await call('solv.baseline.restore', { project: base.id, baselineId: 'BL-2' });
    const blDel = await call('solv.baseline.delete', { project: base.id, baselineId: 'BL-1' });
    ok(blAdd.baselineId === 'BL-1' && blCopy.baselineId === 'BL-2' && blRev.reverted >= 30 && blRest.detached && blDel.deleted === 'BL-1', 'full baseline lifecycle: add, copy, revert, restore, delete');

    const costs = await call('solv.costs.recalculate', { project: base.id });
    const topd = await call('solv.estimate.topdown', { project: base.id, totalUnits: 1000, resource: 'CRN' });
    const paths = await call('solv.paths.compute', { project: base.id, mode: 'total_float', maxCount: 3 });
    const look = await call('solv.lookahead.get', { project: base.id, days: 28 });
    ok(costs.expenseBudget === 15000 && topd.count === 30 && paths.count >= 1 && look.count >= 1, 'analysis ops: costs.recalculate, estimate.topdown, paths.compute, lookahead.get');

    const sc = await call('solv.export.scurve', { project: base.id, inline: true });
    const eh = await call('solv.export.earnedhours', { project: base.id, inline: true });
    const exX = await call('solv.export.xlsx', { project: base.id, inline: true });
    const imX = await call('solv.import.xlsx', { base64: exX.base64, name: 'roundtrip.xlsx' });
    const pdf = await call('solv.export.pdf', { project: base.id, inline: true });
    const slv = await call('solv.export.slv', { project: base.id, inline: true });
    const decodedSlv = decodeSlvContainer(E, Buffer.from(slv.base64, 'base64'));
    const allModulesIntact = SLV_DOMAIN_MODULES.every(k => decodedSlv.project[k] !== undefined) && decodedSlv.project.ext.F209.pin === true && decodedSlv.project.ext.F210.curve === 'BELL' && decodedSlv.project.risk.distributions[0].act === 'A1';
    ok(sc.bytes > 100 && eh.bytes > 100 && exX.bytes > 100 && imX.activities > 0, 'exports/imports: scurve, earnedhours, xlsx round-trip (' + imX.activities + ' activities)');
    ok(Buffer.from(pdf.base64, 'base64').toString('utf8').startsWith('%PDF-1.4'), 'export.pdf produces valid %PDF-1.4 output');
    ok(slv.manifest.format === 'SLV1' && slv.envelopePreserved && allModulesIntact, 'export.slv produces verified SLV1 ZIP preserving all 9 .slv modules + ext.F* + SourceEnvelope');

    await call('solv.relationship.delete', { project: base.id, predecessor: 'A1', successor: 'A5', type: 'SS' });
    await call('solv.risk.unassign', { project: base.id, id: 'RSK-1', activity: 'A1' });
    await call('solv.risk.delete', { project: base.id, id: 'RSK-1' });
    await call('solv.document.unlink', { project: base.id, id: 'DOC-1', activity: 'A1' });
    await call('solv.document.delete', { project: base.id, id: 'DOC-1' });
    await call('solv.period.delete', { project: base.id, id: 'FP-1' });
    const safeDelBlock = await code(() => call('solv.account.delete', { project: base.id, id: 'CA-01' }));
    await call('solv.account.delete', { project: base.id, id: 'CA-01', force: true });
    ok(safeDelBlock === 'invalid_input', 'safe-delete guard blocks deleting referenced cost account unless force: true');
  }

  console.log('— contract with yraverageMilestone —');
  {
    const file = join(REPO, 'bridge.contract.json'), c = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
    let good = !!c && c.app === 'solvarium' && c.examples.length === GOLDEN.length;
    for (const ex of (c && c.examples) || []) { try { const t = b.tool(ex.tool); validate(t.input, JSON.parse(JSON.stringify(ex.input).replace(/"([ps])-<id>"/g, '"$1-00000000"'))); validate(t.output, ex.output); } catch (e) { good = false; console.log('      ' + ex.tool + ': ' + e.message); } }
    ok(good, 'bridge.contract.json: every example names a tool, its input and output match the schemas (regenerate: node server/bridge/solv.mjs contract --write)');
    const peer = process.env.YRA_MCP_CMD;
    if (!peer) console.log('SKIP  replay against yraverageMilestone: skipped (YRA_MCP_CMD unset)');
    else {
      const [cmd, ...argv] = peer.match(/"[^"]+"|\S+/g).map(s => s.replace(/^"|"$/g, ''));
      const child = spawn(cmd, argv, { stdio: ['pipe', 'pipe', 'inherit'], shell: /\.(cmd|bat)$/i.test(cmd) });
      let buf = ''; const waiting = new Map();
      child.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { const m = JSON.parse(l); waiting.get(m.id)?.(m); } catch { /* not JSON-RPC */ } } });
      let n = 0; const ask = (method, params) => new Promise(r => { const id = ++n; waiting.set(id, r); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
      await ask('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'solvarium-replay', version: '1' } });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
      const tools = (await ask('tools/list', {})).result.tools, need = ['yra.chart.create', 'yra.chart.render'], have = need.map(x => tools.find(t => t.name === x));
      ok(have.every(Boolean), 'yra: lists the tools we call (' + need.join(', ') + ')');
      const mf = process.env.YRA_MANIFEST || (/yra-mcp\.mjs$/.test(argv.join(' ')) ? join(dirname(argv.find(a => /yra-mcp\.mjs$/.test(a))), 'yra-core', 'manifest.json') : null);
      if (mf && existsSync(mf)) {
        const m = JSON.parse(readFileSync(mf, 'utf8')), h = t => schemaHash({ name: t.name, annotations: t.annotations, input: t.inputSchema, output: t.outputSchema });
        ok(have.every(t => t && (m.tools.find(x => x.name === t.name) || {}).hash === h(t)), 'yra: the served schemas hash to the peer manifest (' + m.bridgeVersion + ')');
      } else console.log('SKIP  yra manifest hash check: skipped (YRA_MANIFEST unset)');
      const items = await call('solv.chart.items', { project: off.id, maxItems: 40 });
      try { validate(have[0].inputSchema, { name: items.name, today: items.today, items: items.items }); ok(true, 'yra: our chart items match the yra.chart.create input schema'); } catch (e) { ok(false, 'yra: chart items schema: ' + e.message); }
      const made = (await ask('tools/call', { name: 'yra.chart.create', arguments: { name: items.name, today: items.today, items: items.items } })).result;
      ok(made && !made.isError && (made.structuredContent || JSON.parse(made.content[0].text)).project, 'yra: golden call yra.chart.create builds a chart project from solv.chart.items');
      const proj = (made.structuredContent || JSON.parse(made.content[0].text)).project, drawn = (await ask('tools/call', { name: 'yra.chart.render', arguments: { project: proj, style: 'auto' } })).result;
      ok(drawn && !drawn.isError && /<svg/.test((drawn.structuredContent || JSON.parse(drawn.content[0].text)).svg), 'yra: yra.chart.render draws it as SVG');
      child.stdin.end(); child.kill();
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
