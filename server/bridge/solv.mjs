#!/usr/bin/env node
// solv: the Solvarium command line (BRG-8). Same tools, same schemas, same answers as the MCP servers.
//   solv | solv repl                            interactive prompt (bare solv in a terminal); exit or quit leaves
//   solv tools [noun]                           list the tools (solv tools cpa: the solv.cpa.* tools)
//   solv help [tool]                            a tool's flags from its schema
//   solv <tool> [--flag value ...] [--json '{...}'] [--out file] [--pretty]
//        tool: solv.schedule.cpm, schedule.cpm or "schedule cpm"; --kebab-case flags map to camelCase; numbers / booleans / JSON are coerced from the schema;
//        a value @file reads that file (as base64 for --base64 / --template-base64); --no-flag sets false
//   solv mcp                                    MCP server on stdio
//   solv serve [--port 55190] [--host 127.0.0.1] MCP over Streamable HTTP
//   solv console [--port 55191]                 the workflow and every tool in a browser (loopback only)
//   solv key add <label> [--plan free|pro] [--toolsets plan,schedule,...] | list | revoke <id> | plan <id> <plan>
//   solv manifest [--write]   ·   solv contract [--write]   ·   solv registry [--write] (server/bridge/registry.json)
// Exit codes: 0 ok, 1 usage, 2 invalid_input, 3 forbidden, 4 not_found, 5 unknown_tool, 6 unavailable, 7 quota_exceeded.
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { REPO, BridgeError, ERROR_CODES, workspace } from './core.mjs';
import { solvBridge, localCtx } from './index.mjs';
import { registryFile } from './cpa.mjs';

export { registryFile };

const EXIT = Object.fromEntries(ERROR_CODES.map((c, i) => [c, i + 2]));
const camel = s => s.replace(/-([a-z])/g, (m, c) => c.toUpperCase());

/** argv after the tool name -> arguments object, coerced by the input schema. */
export function parseFlags(argv, schema, cwd = process.cwd()) {
  const props = (schema && schema.properties) || {}, args = {}, opt = { out: null, pretty: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new BridgeError('invalid_input', 'unexpected ' + a + ' (flags are --name value)');
    let [k, v] = a.slice(2).split(/=(.*)/s, 2);
    if (k === 'json') { Object.assign(args, JSON.parse(v ?? argv[++i])); continue; }
    if (k === 'out') { opt.out = v ?? argv[++i]; continue; }
    if (k === 'pretty') { opt.pretty = true; continue; }
    let name = camel(k), neg = false;
    if (!props[name] && name.startsWith('no') && props[name[2].toLowerCase() + name.slice(3)]) { name = name[2].toLowerCase() + name.slice(3); neg = true; }
    const s = props[name];
    if (!s) throw new BridgeError('invalid_input', 'no flag --' + k + ' (solv help <tool>)');
    const t = [].concat(s.type || 'string');
    if (t.includes('boolean') && (neg || v === undefined && (argv[i + 1] === undefined || argv[i + 1].startsWith('--')))) { args[name] = !neg; continue; }
    if (v === undefined) v = argv[++i];
    if (v === undefined) throw new BridgeError('invalid_input', '--' + k + ' needs a value');
    if (v.startsWith('@')) { const buf = readFileSync(join(cwd, v.slice(1))); v = /base64/i.test(name) ? buf.toString('base64') : buf.toString('utf8'); if (!args.name && name !== 'name' && props.name) args.name = v === '' ? undefined : argv[i].slice(1).split(/[\\/]/).pop(); }
    args[name] = t.includes('boolean') && /^(true|false)$/.test(v) ? v === 'true' : t.includes('integer') || t.includes('number') ? Number(v) : t.includes('array') || t.includes('object') ? JSON.parse(v) : v;
  }
  return { args, opt };
}

function helpText(t) {
  const p = t.inputSchema.properties || {}, req = new Set(t.inputSchema.required || []);
  const flags = Object.entries(p).map(([k, s]) => '  --' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()) + ' <' + [].concat(s.type || (s.enum ? 'string' : 'value')).join('|') + '>' + (req.has(k) ? ' (required)' : '') + (s.enum ? ' one of ' + s.enum.join(', ') : '') + (s.default !== undefined ? ' default ' + JSON.stringify(s.default) : '') + (s.description ? '\n      ' + s.description : ''));
  return t.name + ' — ' + t.title + '\n' + t.description + '\n\n' + (flags.join('\n') || '  (no flags)') + '\n';
}

function resolveTool(bridge, argv) {
  for (const n of [3, 2, 1]) { // "wbs ev set", "schedule cpm", or "solv.schedule.cpm"
    const name = argv.slice(0, n).join('.').replace(/^(solv\.)?/, 'solv.');
    if (bridge.tool(name)) return { name, rest: argv.slice(n) };
  }
  return null;
}

export async function main(argv = process.argv.slice(2), io = { out: s => process.stdout.write(s), err: s => process.stderr.write(s) }) {
  const bridge = solvBridge(), ctx = localCtx(), [cmd, ...rest] = argv;
  const print = (v, pretty) => io.out(JSON.stringify(v, null, pretty ? 2 : 0) + '\n');
  try {
    if ((!cmd && process.stdin.isTTY && process.stdout.isTTY) || cmd === 'repl') return runRepl({ ...io });
    if (!cmd || cmd === 'help' && !rest.length || cmd === '--help' || cmd === '-h') {
      io.out('solv — Solvarium scheduling engine from the command line and over MCP\n\nsolv tools | solv help <tool> | solv <tool> --flags | solv mcp | solv serve | solv console | solv key ... | solv manifest | solv contract\n\n'
        + bridge.list(ctx).map(t => '  ' + t.name.padEnd(26) + t.title).join('\n') + '\n');
      return 0;
    }
    if (cmd === 'tools') {
      const noun = rest.find(x => !x.startsWith('--')), list = bridge.list(ctx).filter(t => !noun || t.name.startsWith('solv.' + noun + '.'));
      rest.includes('--json') ? print(list, true) : io.out(list.map(t => t.name.padEnd(26) + t.title).join('\n') + '\n'); return 0;
    }
    if (cmd === 'help') { const r = resolveTool(bridge, rest); if (!r) throw new BridgeError('unknown_tool', 'no tool ' + rest.join(' ')); io.out(helpText(bridge.describe(bridge.tool(r.name)))); return 0; }
    if (cmd === 'mcp') { const { serveStdio } = await import('./stdio.mjs'); await serveStdio({ bridge, ctx }); return 0; }
    if (cmd === 'serve') {
      const { listen } = await import('./http.mjs'), o = {};
      for (let i = 0; i < rest.length; i += 2) o[rest[i].replace(/^--/, '')] = rest[i + 1];
      const srv = await listen({ bridge, ...(o.port ? { port: +o.port } : {}), ...(o.host ? { host: o.host } : {}) }), a = srv.address();
      io.err('solv serve: MCP on http://' + a.address + ':' + a.port + '/mcp (Bearer solv_ key; solv key add <label>)\n');
      await new Promise(() => {}); // until killed
    }
    if (cmd === 'console') {
      const { listenConsole } = await import('./console.mjs'), at = rest.indexOf('--port');
      const srv = await listenConsole({ bridge, ctx, ...(at >= 0 ? { port: +rest[at + 1] } : {}) });
      io.err('solv console: http://127.0.0.1:' + srv.address().port + ' (' + (ctx.write ? 'write tools on' : 'read-only') + '; Ctrl+C stops)\n');
      await new Promise(() => {}); // until killed
    }
    if (cmd === 'key') {
      const { keyStore } = await import('./http.mjs'), ks = keyStore(process.env.SOLV_KEYS_FILE || join(bridge.ws.root, 'keys.json')), [sub, a1, a2] = rest;
      const planAt = rest.indexOf('--plan'), setsAt = rest.indexOf('--toolsets');
      if (sub === 'add') { const k = ks.add(a1 || 'key', planAt > 0 ? rest[planAt + 1] : 'free', setsAt > 0 ? String(rest[setsAt + 1] || '').split(',').filter(Boolean) : ['*']); print(k, true); io.err('Store the key now: only its hash is kept.\n'); return 0; }
      if (sub === 'list' || sub === 'usage') { print(ks.list(), true); return 0; }
      if (sub === 'revoke') { print(ks.revoke(a1), true); return 0; }
      if (sub === 'plan') { print(ks.plan(a1, a2), true); return 0; }
      throw new BridgeError('invalid_input', 'solv key add <label> [--plan free|pro] [--toolsets plan,schedule,...] | list | revoke <id> | plan <id> <free|pro>');
    }
    if (cmd === 'manifest') {
      const m = bridge.manifest();
      if (rest.includes('--write')) { writeFileSync(join(REPO, 'bridge.manifest.json'), JSON.stringify(m, null, 2) + '\n'); io.err('wrote bridge.manifest.json\n'); } else print(m, true);
      return 0;
    }
    if (cmd === 'contract') {
      const c = await buildContract();
      if (rest.includes('--write')) { writeFileSync(join(REPO, 'bridge.contract.json'), JSON.stringify(c, null, 2) + '\n'); io.err('wrote bridge.contract.json\n'); } else print(c, true);
      return 0;
    }
    if (cmd === 'registry') {
      const f = registryFile();
      if (rest.includes('--write')) { writeFileSync(join(REPO, 'server/bridge/registry.json'), JSON.stringify(f, null, 2) + '\n'); io.err('wrote server/bridge/registry.json\n'); } else print(f, true);
      return 0;
    }
    const r = resolveTool(bridge, argv);
    if (!r) throw new BridgeError('unknown_tool', 'no tool or command ' + cmd + ' (solv tools lists them)');
    const { args, opt } = parseFlags(r.rest, bridge.tool(r.name).input);
    const result = await bridge.call(r.name, args, ctx);
    if (opt.out) {
      const data = result.base64 != null ? Buffer.from(result.base64, 'base64') : result.text != null ? result.text : JSON.stringify(result, null, 2) + '\n';
      writeFileSync(opt.out, data);
      io.err('wrote ' + opt.out + '\n');
    }
    print(result, opt.pretty || process.stdout.isTTY);
    return 0;
  } catch (e) {
    const code = e instanceof BridgeError ? e.code : null;
    io.err('error ' + (code || 'usage') + ': ' + ((e && e.message) || e) + '\n');
    return code ? EXIT[code] : 1;
  }
}

/** one REPL line -> argv: whitespace splits, "double" or 'single' quotes keep spaces */
export const splitLine = (line) => [...String(line).matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(m => m[1] ?? m[2] ?? m[3]);

/** solv repl: each line is a solv command (without the leading solv). `lines` runs a script (tests); without it, reads the terminal. */
export async function runRepl({ lines = null, out = s => process.stdout.write(s), err = s => process.stderr.write(s) } = {}) {
  const run = async (line) => { const argv = splitLine(line); if (!argv.length) return true; if (/^(exit|quit)$/.test(argv[0])) return false; if (/^(repl|mcp|serve|console)$/.test(argv[0])) { err(argv[0] + ' does not run inside the REPL: start it from the shell\n'); return true; } await main(argv, { out, err }); return true; };
  if (lines) { for (const l of lines) if (!(await run(l))) break; return 0; }
  const { createInterface } = await import('node:readline');
  const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: 'solv> ' });
  out('solv repl — a solv command per line (tools, help <tool>, <tool> --flags); exit leaves\n'); rl.prompt();
  for await (const l of rl) { if (!(await run(l))) break; rl.prompt(); }
  rl.close(); return 0;
}

/** bridge.contract.json: the manifest plus the golden calls with their answers (ids, times and file names made stable). */
export async function buildContract() {
  const { runGoldens, stable } = await import('./goldens.mjs'), dir = mkdtempSync(join(tmpdir(), 'solv-contract-'));
  try {
    const b = solvBridge({ ws: workspace(dir), log: join(dir, 'bridge.log') }), m = b.manifest();
    const calls = await runGoldens((t, a) => b.call(t, a, { write: false, remote: false }));
    return { app: m.app, bridgeVersion: m.bridgeVersion, peer: { app: 'yraverageMilestone', uses: ['yra.chart.create', 'yra.chart.render'] }, examples: stable(calls.map(c => ({ tool: c.tool, input: c.args, output: c.result }))) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main().then(c => { process.exitCode = c; });
