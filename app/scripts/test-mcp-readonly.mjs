// Annotation audit and a workspace hash around every readOnlyHint tool. Plugin MCP descriptors and protocol negotiation.
//   node scripts/test-mcp-readonly.mjs
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { workspace } from '../../server/bridge/core.mjs';
import { solvBridge, TOOLS } from '../../server/bridge/index.mjs';
import { createMcp, PROTOCOLS, PROTOCOL } from '../src/plugins/mcp.js';
import { mcpTools } from '../src/plugins/schema.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const HINTS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'];
const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });

function hashDir(root) {
  const h = createHash('sha256'), files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const p = join(dir, name), st = statSync(p);
      if (st.isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(root);
  for (const p of files.sort()) { h.update(relative(root, p)); h.update('\0'); h.update(readFileSync(p)); h.update('\0'); }
  return h.digest('hex');
}

console.log('— plugin MCP —');
{
  const tools = mcpTools();
  ok(PROTOCOL === '2025-11-25' && PROTOCOLS.join() === '2025-11-25,2025-06-18,2025-03-26,2024-11-05', 'default protocol is 2025-11-25 and the older three are accepted');
  ok(tools.length > 10 && tools.every(t => t.title && t.outputSchema && t.outputSchema.type && t.inputSchema && HINTS.every(k => typeof t.annotations[k] === 'boolean')), 'every sol_* tool has a title, outputSchema and the four hints');
  const propose = tools.find(t => t.name === 'sol_changes_propose'), cpm = tools.find(t => t.name === 'sol_cpm_current');
  ok(propose && propose.annotations.readOnlyHint === false && propose.annotations.destructiveHint === false && propose.annotations.idempotentHint === false, 'propose is not read-only and not destructive');
  ok(cpm && cpm.annotations.readOnlyHint === true && cpm.outputSchema.type === 'object', 'a T0 read is read-only with an object output schema');
  const srv = createMcp({ call: async () => ({ ok: true, data: { value: 1 } }), name: 'reader' });
  let r = await srv.handle(rpc(1, 'initialize', {}));
  ok(r.result.protocolVersion === '2025-11-25', 'a missing protocolVersion negotiates to 2025-11-25');
  r = await srv.handle(rpc(2, 'initialize', { protocolVersion: '1999-01-01' }));
  ok(r.result.protocolVersion === '2025-11-25', 'an unknown protocolVersion negotiates to 2025-11-25');
  for (const v of PROTOCOLS) {
    r = await srv.handle(rpc(3, 'initialize', { protocolVersion: v }));
    ok(r.result.protocolVersion === v, 'client protocol ' + v + ' is echoed');
  }
  r = await srv.handle(rpc(4, 'initialize', { protocolVersion: '2024-11-05' }));
  const old = (await srv.handle(rpc(5, 'tools/list'))).result.tools;
  ok(old.length === srv.tools().length && old.every(t => t.annotations && t.outputSchema === undefined && t.title === undefined), 'a protocol before 2025-06-18 keeps annotations and omits title and outputSchema');
  r = await srv.handle(rpc(6, 'initialize', { protocolVersion: '2025-11-25' }));
  const neu = (await srv.handle(rpc(7, 'tools/list'))).result.tools;
  ok(neu.every(t => t.title && t.outputSchema && t.annotations), '2025-11-25 lists title, outputSchema and annotations');
  void r;
}

console.log('— solv annotations —');
{
  const by = Object.fromEntries(TOOLS.map(t => [t.name, t]));
  ok(TOOLS.every(t => typeof t.title === 'string' && t.title && HINTS.every(k => typeof t.annotations[k] === 'boolean')), 'every solv.* tool has a title and the four hints');
  ok(by['solv.project.call'].annotations.readOnlyHint === false && by['solv.project.call'].annotations.destructiveHint === false, 'solv.project.call is not marked read-only');
  ok(by['solv.schedule.optimize'].annotations.idempotentHint === false && by['solv.schedule.optimize'].annotations.readOnlyHint === false, 'optimize is not marked idempotent');
  const destructive = TOOLS.filter(t => t.annotations.destructiveHint).map(t => t.name).sort();
  ok(destructive.join() === 'solv.gen.learn,solv.gen.train,solv.project.drop', 'only learn, train and drop are destructive: ' + destructive.join(', '));
  const open = TOOLS.filter(t => t.annotations.openWorldHint).map(t => t.name).sort();
  ok(open.join() === 'solv.store.get,solv.store.search', 'only the store tools are open-world: ' + open.join(', '));
}

console.log('— read-only tools do not change the workspace —');
{
  delete process.env.SOLV_BRIDGE_WRITE;
  delete process.env.SOLV_SERVER_URL;
  delete process.env.SOLV_SERVER_TOKEN;
  const dir = mkdtempSync(join(tmpdir(), 'solv-ro-'));
  const ws = workspace(join(dir, 'ws'));
  const b = solvBridge({ ws, log: join(dir, 'bridge.log') });
  const ctx = { write: false, remote: false };
  const call = (name, args) => b.call(name, args, ctx);
  const imp = await call('solv.project.import', { dataset: 'construction' });
  const detail = await call('solv.project.get', { project: imp.id, limit: 1 });
  const act = detail.activities[0].id;
  const set = await call('solv.scenario.generate', { project: imp.id, factors: [{ name: 'Spread', options: [{ name: 'One' }, { name: 'Two' }] }] });
  const made = await call('solv.ext.new', { key: 'acme.readonly' });
  const solx = made.solx;
  const junk = Buffer.from('not-a-workbook').toString('base64');
  const plan = { start: '2027-01-04', tasks: [{ id: 'A', duration: 2 }, { id: 'B', duration: 1, depends: ['A'] }] };
  const argsFor = (name) => {
    if (name === 'solv.project.get' || name === 'solv.schedule.cpm' || name === 'solv.schedule.level' || name === 'solv.schedule.drag' || name === 'solv.schedule.health' || name === 'solv.chart.items' || name === 'solv.templates.list' || name === 'solv.gen.evaluate' || name === 'solv.value.evaluate' || name === 'solv.value.pdrag' || name === 'solv.sdpm.fever_status') return { project: imp.id };
    if (name === 'solv.schedule.compare') return { a: imp.id, b: imp.id };
    if (name === 'solv.risk.montecarlo') return { project: imp.id, iterations: 100, seed: 1 };
    if (name === 'solv.changeset.validate') return { project: imp.id, changes: [{ activity: act, field: 'duration', op: 'set', value: 3 }] };
    if (name === 'solv.scenario.run' || name === 'solv.scenario.rank') return { set: set.set };
    if (name === 'solv.ext.new') return { key: 'acme.readonly' };
    if (name === 'solv.ext.check') return { solx };
    if (name === 'solv.ext.test') return { solx, project: imp.id };
    if (name === 'solv.store.search') return { q: 'gantt' };
    if (name === 'solv.store.get') return { key: 'acme.readonly' };
    if (name === 'solv.book.inspect') return { base64: junk };
    if (name === 'solv.book.compare') return { base: { base64: junk }, compare: { base64: junk } };
    if (name === 'solv.cpa.fragnet') return { dataset: 'construction', event: 'late permit', days: 2 };
    if (name === 'solv.cpa.progress') return { dataset: 'construction', csv: 'id,pct\n' + act + ',10\n' };
    if (name === 'solv.cpa.help') return { question: 'What does the fragnet tool do?' };
    if (name === 'solv.cpa.registry') return {};
    if (name.startsWith('solv.dashboard.')) return { dataset: 'construction' };
    if (name === 'solv.plan.solve') return { plan };
    if (name === 'solv.catalog.search') return { q: 'gantt', limit: 5 };
    if (name === 'solv.catalog.shell') return { section: 'summary' };
    if (name === 'solv.catalog.get') return { id: 'F01' };
    return {};
  };
  const ro = TOOLS.filter(t => t.annotations.readOnlyHint);
  const beforeAll = hashDir(ws.root);
  const changed = [], errored = [];
  for (const t of ro) {
    const before = hashDir(ws.root);
    try { await call(t.name, argsFor(t.name)); }
    catch (e) { errored.push(t.name + ': ' + ((e && e.message) || e)); }
    if (hashDir(ws.root) !== before) changed.push(t.name);
  }
  if (errored.length) console.log(errored.map(s => '      ' + s).join('\n'));
  ok(!changed.length && hashDir(ws.root) === beforeAll, 'every read-only tool left the workspace unchanged (' + ro.length + ' tools, ' + errored.length + ' returned an error)' + (changed.length ? ': ' + changed.join(', ') : ''));
  ok(!ro.some(t => t.name === 'solv.project.call' || t.name === 'solv.schedule.optimize'), 'project.call and optimize are outside the read-only set');
  rmSync(dir, { recursive: true, force: true });
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exitCode = fail ? 1 : 0;
