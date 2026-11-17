#!/usr/bin/env node
// /solvarium CLI for agents and other apps: call any solv.* MCP tool, or locate a Solvarium skill.
//   node plugins/solvarium/scripts/solvarium.mjs tools [noun]
//   node plugins/solvarium/scripts/solvarium.mjs call solv.catalog.summary
//   node plugins/solvarium/scripts/solvarium.mjs call catalog search --q Gantt --region menu_ribbon
//   node plugins/solvarium/scripts/solvarium.mjs skills
//   node plugins/solvarium/scripts/solvarium.mjs skill coordinate
// Root: SOLVARIUM_ROOT, else repo root when this file lives under plugins/solvarium/, else CLAUDE_PLUGIN_ROOT/../.. when that is Solvarium.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = resolve(HERE, '..');

function isRoot(dir) {
  return dir && existsSync(join(dir, 'server', 'bridge', 'solv.mjs'));
}

function findRoot() {
  if (process.env.SOLVARIUM_ROOT) {
    const r = resolve(process.env.SOLVARIUM_ROOT);
    return isRoot(r) ? r : null;
  }
  const fromPlugin = resolve(PLUGIN, '..', '..');
  if (isRoot(fromPlugin)) return fromPlugin;
  if (process.env.CLAUDE_PLUGIN_ROOT) {
    const up = resolve(process.env.CLAUDE_PLUGIN_ROOT, '..', '..');
    if (isRoot(up)) return up;
  }
  return null;
}

function skillDirs(root) {
  const dirs = [];
  const add = (p) => { if (p && existsSync(p)) dirs.push(p); };
  add(join(PLUGIN, 'skills'));
  if (root) {
    add(join(root, '.claude', 'skills'));
    add(join(root, '.cursor', 'skills'));
    add(join(root, 'plugins', 'skedy', 'skills'));
  }
  return dirs;
}

function listSkills(root) {
  const out = [];
  for (const dir of skillDirs(root)) {
    for (const name of readdirSync(dir)) {
      const skill = join(dir, name, 'SKILL.md');
      if (!existsSync(skill)) continue;
      let description = '';
      try {
        const head = readFileSync(skill, 'utf8').slice(0, 800);
        const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(head);
        if (m) {
          const d = /^description:\s*(?:>-\s*)?([\s\S]*?)(?=\n[a-zA-Z0-9_-]+:|\n---)/m.exec(m[1]);
          if (d) description = d[1].replace(/\n\s+/g, ' ').trim().replace(/^['"]|['"]$/g, '');
        }
      } catch { /* ignore */ }
      out.push({ name, path: skill, source: dir.includes('plugins' + '/skedy') ? 'skedy' : dir.includes('.cursor') ? 'cursor' : dir.includes(PLUGIN) ? 'plugin' : 'claude' });
      if (description) out[out.length - 1].description = description;
    }
  }
  const seen = new Set();
  return out.filter(s => (seen.has(s.name) ? false : (seen.add(s.name), true)));
}

function findSkill(root, name) {
  const want = String(name || '').replace(/^solvarium:/, '');
  return listSkills(root).find(s => s.name === want || s.name === 'solvarium-' + want) || null;
}

async function loadBridge(root) {
  const mod = await import(pathToFileURL(join(root, 'server', 'bridge', 'index.mjs')).href);
  const core = await import(pathToFileURL(join(root, 'server', 'bridge', 'core.mjs')).href);
  return { bridge: mod.solvBridge(), ctx: mod.localCtx(), BridgeError: core.BridgeError };
}

function parseArgs(argv) {
  const flags = {}, positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') { flags.json = argv[++i]; continue; }
    if (a === '--pretty') { flags.pretty = true; continue; }
    if (a.startsWith('--') && a.includes('=')) {
      const eq = a.indexOf('='), k = a.slice(2, eq), v = a.slice(eq + 1);
      flags[k] = coerce(v); continue;
    }
    if (a.startsWith('--')) {
      const k = a.slice(2), n = argv[i + 1];
      if (n == null || n.startsWith('--')) { flags[k] = true; continue; }
      flags[k] = coerce(n); i++; continue;
    }
    positionals.push(a);
  }
  return { flags, positionals };
}

function coerce(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v !== '' && Number.isFinite(+v) && String(+v) === v) return +v;
  try { if (/^[\[{]/.test(v)) return JSON.parse(v); } catch { /* plain string */ }
  return v;
}

function resolveToolName(bridge, ctx, tokens) {
  for (const n of [3, 2, 1]) {
    if (tokens.length < n) continue;
    const name = tokens.slice(0, n).join('.').replace(/^(solv\.)?/, 'solv.');
    if (bridge.tool(name) && bridge.list(ctx).some(t => t.name === name)) return { name, rest: tokens.slice(n) };
  }
  return null;
}

async function main(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  const root = findRoot();
  const print = (v, pretty) => process.stdout.write(JSON.stringify(v, null, pretty ? 2 : 0) + '\n');

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    process.stdout.write(
      'solvarium — call Solvarium MCP tools and open Solvarium skills\n\n'
      + '  solvarium tools [noun]              list solv.* tools (optional noun filter)\n'
      + '  solvarium call <tool> [--flags]     run one tool (alias: omit "call")\n'
      + '  solvarium skills                   list skills (plugin + repo)\n'
      + '  solvarium skill <name>             print SKILL.md path (+ description)\n'
      + '  solvarium catalog <verb> [...]     shortcut for solv.catalog.*\n'
      + '  solvarium mcp                      stdio MCP server (pass-through)\n'
      + '  solvarium help                     this text\n\n'
      + 'Root: SOLVARIUM_ROOT=' + (process.env.SOLVARIUM_ROOT || '(auto)') + '\n'
      + 'Resolved: ' + (root || '(not found — set SOLVARIUM_ROOT)') + '\n'
    );
    return root ? 0 : 2;
  }

  if (cmd === 'skills') {
    const rows = listSkills(root);
    if (rest.includes('--json')) print(rows, true);
    else process.stdout.write(rows.map(s => s.name.padEnd(28) + (s.source || '').padEnd(10) + (s.description || s.path)).join('\n') + '\n');
    return 0;
  }

  if (cmd === 'skill') {
    const name = rest[0];
    if (!name) { process.stderr.write('usage: solvarium skill <name>\n'); return 2; }
    const s = findSkill(root, name);
    if (!s) { process.stderr.write('not_found: no skill ' + name + '\n'); return 4; }
    if (rest.includes('--json')) print(s, true);
    else process.stdout.write(s.path + '\n');
    return 0;
  }

  if (!root) {
    process.stderr.write('unavailable: Solvarium root not found. Set SOLVARIUM_ROOT to the yravgSolvarium checkout.\n');
    return 2;
  }

  if (cmd === 'mcp') {
    const r = spawnSync(process.execPath, [join(root, 'server', 'bridge', 'solv.mjs'), 'mcp', ...rest], { stdio: 'inherit' });
    return r.status ?? 1;
  }

  const { bridge, ctx, BridgeError } = await loadBridge(root);

  if (cmd === 'tools') {
    const noun = rest.find(x => !x.startsWith('--'));
    const list = bridge.list(ctx).filter(t => !noun || t.name.startsWith('solv.' + noun + '.'));
    if (rest.includes('--json')) print(list.map(t => ({ name: t.name, title: t.title, description: t.description })), true);
    else process.stdout.write(list.map(t => t.name.padEnd(28) + t.title).join('\n') + '\n');
    return 0;
  }

  let toolArgv = argv;
  if (cmd === 'call') toolArgv = rest;
  else if (cmd === 'catalog') toolArgv = ['catalog', ...rest];
  else if (cmd.startsWith('solv.') || bridge.tool('solv.' + cmd) || bridge.tool(cmd.replace(/^(solv\.)?/, 'solv.'))) toolArgv = argv;
  else {
    process.stderr.write('unknown command: ' + cmd + ' (try: tools, call, skills, skill, catalog, mcp, help)\n');
    return 5;
  }

  const { flags, positionals } = parseArgs(toolArgv);
  const pretty = !!flags.pretty; delete flags.pretty;
  let args = {};
  if (flags.json != null) {
    args = typeof flags.json === 'string' ? JSON.parse(flags.json) : flags.json;
    delete flags.json;
  }
  Object.assign(args, flags);

  const resolved = resolveToolName(bridge, ctx, positionals);
  if (!resolved) {
    process.stderr.write('unknown_tool: ' + positionals.join(' ') + '\n');
    return 5;
  }
  // leftover positionals after the tool name become nothing; flags already in args
  try {
    const data = await bridge.call(resolved.name, args, ctx);
    print(data, pretty);
    return 0;
  } catch (e) {
    const code = e instanceof BridgeError ? e.code : 'unavailable';
    process.stderr.write(code + ': ' + ((e && e.message) || e) + '\n');
    return code === 'not_found' ? 4 : code === 'unknown_tool' ? 5 : 1;
  }
}

const code = await main();
process.exit(code);
