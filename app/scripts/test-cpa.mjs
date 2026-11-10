// CPA (docs/plans/community-plugins-agent.prd.md, roadmap docs/roadmap/cpa.md steps 1-4): plugins 1 (Fragnet and EOT) and 4 (Field progress),
// the help tool and the registry answer the same on four doors: the core (in-app), the bridge (MCP + CLI), the REPL and WebMCP.
// Pure Node, no browser, no client data (the construction demo only).
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import * as E from '../src/engine/engine.js';
import { cpaEnv, cpaFragnet } from '../src/cpa/fragnet.js';
import { cpaProgress } from '../src/cpa/progress.js';
import { cpaHelp, HELP_PAGES } from '../src/cpa/help.js';
import { cpaRegistry, CPA_TOOLS } from '../src/cpa/registry.js';
import { webMcpTarget, registerWebMcp, WEBMCP_PREF } from '../src/plugins/webmcp.js';
import { stubApp, hash16 } from '../src/plugins/testKit.js';
import { workspace, createBridge, REPO, canon } from '../../server/bridge/core.mjs';
import { TOOLS } from '../../server/bridge/index.mjs';
import { main, runRepl, registryFile } from '../../server/bridge/solv.mjs';
import { createMcpHandler } from '../../server/bridge/mcp.mjs';

let fails = 0;
const ok = (c, m, got) => { console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && got !== undefined ? '  → ' + (typeof got === 'string' ? got : JSON.stringify(got)).slice(0, 300) : '')); if (!c) fails++; };
const section = (s) => console.log(s);
const h = (v) => hash16(canon(v));

const FR = { event: 'late permit', days: 10, before: 'A4' };
const CSV = 'id,pct,actual start,actual finish\nA2,100,15/07/2024,19/07/2024\nA3,50,22/07/2024,\nZZ9,10,,\n';
const SD = '2024-07-15';
const p = E.buildConstruction(), snap = JSON.stringify(p), env = cpaEnv(p, E, { startDate: SD });

section('CPA-010 / CPA-011 fragnet core: one delay event, the finish shift, a draft EOT notice, a proposal sentence');
const f = cpaFragnet(FR, env);
ok(f.ok && f.finish.before === '2024-11-20' && f.finish.after === '2024-12-04' && f.shiftWd === 10, 'late permit 10 wd before A4 moves completion 20/11/2024 (the status-bar finish, WF-T21) -> 04/12/2024 (+10 wd)', f);
ok(f.ties === 'A3>F1,F1>A4', 'tie-ins: the predecessor of A4 drives F1, F1 drives A4', f.ties);
ok(/^DRAFT FOR REVIEW/.test(f.notice) && f.notice.includes('10 working days') && f.notice.includes('Liability is not assessed'), 'the EOT notice is a neutral draft for review, liability not assessed', f.notice);
ok(f.proposal.via === 'chat' && f.proposal.text === 'fragnet: late permit, 10 days before A4', 'the proposal is the chat sentence (the in-app agent resolves it, never a direct edit)', f.proposal);
ok(f.text.startsWith('Completion 20/11/2024'), 'the answer text is the chat answer', f.text.slice(0, 80));
ok(h(cpaFragnet(FR, env)) === h(f), 'deterministic: the same input gives the same answer twice');
ok(JSON.stringify(p) === snap, 'the project is not changed');
const nd = cpaFragnet({ event: 'late permit', before: 'A4' }, env);
ok(!nd.ok && nd.need.includes('the delay in working days'), 'no days: the answer names what is missing, nothing is assumed', nd);
const na = cpaFragnet({ ...FR, before: 'ZZ9' }, env);
ok(!na.ok && na.need.includes('the activity it holds up'), 'an unknown activity is refused', na);
ok(!cpaFragnet({ ...FR, after: 'A3' }, env).ok, 'before and after together are refused');

section('CPA-020 / CPA-021 progress core: a field sheet becomes a preview with refused rows');
const g = cpaProgress({ csv: CSV, name: 'field-return.csv' }, env);
ok(g.ok && g.matched === 2 && g.refused.length === 1 && g.refused[0].id === 'ZZ9', '2 rows matched, ZZ9 refused with a reason', g);
ok(/^\d{4}-\d{2}-\d{2}$/.test(g.statusDate), 'the status date is an ISO date', g.statusDate);
ok(g.changes.some(c => c.id === 'A2' && c.field === 'status' && c.to === 'Complete') && g.changes.some(c => c.id === 'A3' && c.field === 'remain' && c.to === 3), 'A2 complete, A3 3 days remaining', g.changes);
ok(g.text.startsWith('Progress as of ') && g.text.includes('Preview only'), 'the preview text is the chat preview, nothing changed', g.text.slice(0, 80));
ok(h(cpaProgress({ csv: CSV, name: 'field-return.csv' }, env)) === h(g) && JSON.stringify(p) === snap, 'deterministic, project unchanged');
const em = cpaProgress({ csv: 'id,pct\nA2,\n', name: 'empty.csv' }, env);
ok(!em.ok && /reports no progress/.test(em.reason), 'an empty return says it reports no progress', em);
const b64 = cpaProgress({ base64: Buffer.from(CSV).toString('base64'), name: 'field-return.csv' }, env);
ok(h(b64) === h(g), 'the same sheet as base64 gives the same answer');
ok(cpaProgress({ base64: '%%%', name: 'x.csv' }, env).reason === 'base64 is not valid base64', 'bad base64 is refused with a reason');

section('CPA-030 / CPA-031 help tool: answers with sources, or a Community post draft; never an edit');
const a1 = cpaHelp({ question: 'Why is the fragnet tied to the predecessors of the activity?' });
ok(a1.answered && a1.sources[0].plugin === 'cpa.fragnet' && /predecessor/i.test(a1.answer), 'a tie-in question answers from the fragnet help pages', a1);
const a2 = cpaHelp({ question: 'My progress sheet rows are refused, why?' });
ok(a2.answered && a2.sources[0].plugin === 'cpa.progress', 'a refused-row question answers from the progress help pages', a2);
const a3 = cpaHelp({ question: 'zebra quantum telescope' });
ok(!a3.answered && a3.post && a3.post.channel && a3.post.body && !('edit' in a3) && !('proposal' in a3), 'not answered: a post draft for Community, no edit', a3);
ok(HELP_PAGES.length >= 4 && HELP_PAGES.every(x => x.plugin && x.id && x.title && x.text), 'help pages carry plugin, id, title, text');

section('CPA-002 / CPA-041 registry, SKILL.md, registry.json');
const reg = cpaRegistry();
ok(reg.plugins.length === 5 && reg.plugins.filter(x => x.mvp).map(x => x.id).join(',') === 'cpa.fragnet,cpa.progress', 'five plugins, the MVP two first', reg.plugins.map(x => x.id));
const names = new Set(TOOLS.map(t => t.name));
ok(CPA_TOOLS.every(t => names.has(t.bridge)), 'every CPA tool is a bridge tool', CPA_TOOLS.map(t => t.bridge));
ok(readFileSync(join(REPO, 'server/bridge/registry.json'), 'utf8').replace(/\r\n/g, '\n') === JSON.stringify(registryFile(), null, 2) + '\n', 'server/bridge/registry.json is fresh (solv registry --write)');
const skill = readFileSync(join(REPO, 'server/bridge/SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
ok(skill.startsWith('---\nname: solv\n') && CPA_TOOLS.every(t => skill.includes(t.bridge)) && skill.includes('solv repl'), 'SKILL.md names every CPA tool and the REPL');

section('CPA-040 / CPA-042 the bridge doors (CLI, MCP) give the core answer');
const dir = mkdtempSync(join(tmpdir(), 'solv-cpa-'));
process.env.SOLV_BRIDGE_DIR = dir;
try {
  const br = createBridge(TOOLS, { ws: workspace(dir), log: join(dir, 'bridge.log') });
  const bf = await br.call('solv.cpa.fragnet', { dataset: 'construction', ...FR });
  ok(h(bf) === h(f), 'solv.cpa.fragnet equals the core', bf);
  const bp = await br.call('solv.cpa.progress', { dataset: 'construction', csv: CSV, name: 'field-return.csv' });
  ok(h(bp) === h(g), 'solv.cpa.progress equals the core', bp);
  ok(h(await br.call('solv.cpa.help', { question: 'zebra quantum telescope' })) === h(a3), 'solv.cpa.help equals the core');
  ok(h(await br.call('solv.cpa.registry', {})) === h(reg), 'solv.cpa.registry equals the core');
  const st = await br.call('solv.project.import', { dataset: 'construction' }, { write: false });
  const sf = await br.call('solv.cpa.fragnet', { project: st.id, ...FR });
  ok(h([sf.finish, sf.shiftWd, sf.ties]) === h([f.finish, f.shiftWd, f.ties]) && sf.notice.includes('(construction)'), 'a staged project gives the same impact; its notice names the staged project', sf);
  let out = '';
  const code = await main(['cpa', 'fragnet', '--dataset', 'construction', '--event', 'late permit', '--days', '10', '--before', 'A4'], { out: s => { out += s; }, err: () => {} });
  ok(code === 0 && h(JSON.parse(out)) === h(f), 'CLI solv cpa fragnet equals the core', out.slice(0, 200));
  const mcp = createMcpHandler(br, { write: false, remote: false });
  await mcp.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  const r = await mcp.handle({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'solv.cpa.fragnet', arguments: { dataset: 'construction', ...FR } } });
  ok(r.result && h(r.result.structuredContent) === h(f), 'MCP tools/call equals the core', r);

  section('CPA-040 REPL');
  let ro = '';
  const rc = await runRepl({ lines: ['tools cpa', 'cpa help --question "zebra quantum telescope"', 'mcp', 'exit'], out: s => { ro += s; }, err: s => { ro += s; } });
  ok(rc === 0 && CPA_TOOLS.every(t => ro.includes(t.bridge)) && ro.includes('"answered":false') && ro.includes('mcp does not run inside the REPL'), 'tools cpa lists the CPA tools; a quoted flag works; mcp is refused inside the REPL', ro.slice(0, 300));
} finally { delete process.env.SOLV_BRIDGE_DIR; rmSync(dir, { recursive: true, force: true }); }

section('CPA-043 WebMCP: behind a switch (default off), read + propose only, same answer');
const reg2 = [], unreg = [];
const fake = (where) => ({ [where]: { modelContext: { registerTool: (t) => { reg2.push(t); return { unregister: () => unreg.push(t.name) }; } } } });
const app = stubApp(E.buildConstruction(), E);
ok(registerWebMcp(app, { env: fake('navigator'), on: false }).reason === 'off', 'switch off: nothing registers');
ok(registerWebMcp(app, { env: {}, on: true }).reason === 'unsupported' && webMcpTarget({}) === null, 'no browser support: nothing registers');
ok(webMcpTarget(fake('document')) !== null, 'document.modelContext is detected too');
ok(registerWebMcp(app, { env: { localStorage: { getItem: () => null } } }).reason === 'off' && typeof WEBMCP_PREF === 'string', 'the stored preference defaults to off');
const w = registerWebMcp(app, { env: fake('navigator'), on: true });
const wn = reg2.map(t => t.name);
ok(w.ok && ['cpa_fragnet', 'cpa_progress', 'cpa_help', 'sol_cpm_current', 'sol_changes_propose'].every(n => wn.includes(n)), 'on: CPA tools and the sol_* MCP tools register', wn);
ok(!wn.some(n => /deploy|install|commit|transaction|download|write/i.test(n)), 'no deploy, install, commit, transaction, download or write tool', wn);
const wf = await reg2.find(t => t.name === 'cpa_fragnet').execute(FR);
ok(h(JSON.parse(wf.content[0].text)) === h(f), 'cpa_fragnet over WebMCP equals the core', wf);
const wc = await reg2.find(t => t.name === 'sol_cpm_critical').execute({});
ok(Array.isArray(JSON.parse(wc.content[0].text)), 'sol_cpm_critical returns the critical list', wc);
w.unregister();
ok(unreg.length === reg2.length, 'unregister takes every tool back');

section('CPA-043 / CPA-044 the switch (F173 Agent access): saved per browser, on registers, off unregisters');
{
  const { setWebMcp, startWebMcp, webMcpOn, webMcpTools } = await import('../src/plugins/webmcpSwitch.js');
  const mem = {}, ls = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
  const n0 = reg2.length, env = { ...fake('navigator'), localStorage: ls };
  ok(!webMcpOn(env) && startWebMcp(app, env).reason === 'off' && reg2.length === n0, 'default off: start registers nothing');
  const on = setWebMcp(app, true, env);
  ok(on.ok && webMcpOn(env) && webMcpTools().length === reg2.length - n0 && webMcpTools().includes('cpa_help'), 'on: saved and the tools register', on);
  const u0 = unreg.length;
  ok(setWebMcp(app, false, env).ok && !webMcpOn(env) && unreg.length - u0 === on.tools.length && webMcpTools().length === 0, 'off: saved and every tool is taken back');
  setWebMcp(app, true, env); const n1 = reg2.length; setWebMcp(app, true, env);
  ok(unreg.length - u0 === 2 * on.tools.length && reg2.length - n1 === on.tools.length, 'switching on twice never registers a tool twice');
  ok(setWebMcp(app, true, { localStorage: ls }).reason === 'unsupported' && webMcpOn({ localStorage: ls }), 'a browser without WebMCP keeps the switch and registers nothing');
}

console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
