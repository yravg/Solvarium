// /solvarium plugin: CLI routes to bridge MCP tools and skill paths.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CLI = join(REPO, 'plugins', 'solvarium', 'scripts', 'solvarium.mjs');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

function run(args, env = {}) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8', cwd: REPO,
    env: { ...process.env, ...env },
  });
}

console.log('— plugin files —');
ok(existsSync(join(REPO, 'plugins', 'solvarium', '.claude-plugin', 'plugin.json')), 'plugin.json exists');
ok(existsSync(join(REPO, 'plugins', 'solvarium', 'skills', 'solvarium', 'SKILL.md')), 'plugin solvarium skill exists');
ok(existsSync(join(REPO, 'plugins', 'solvarium', 'skills', 'solvarium-mcp', 'SKILL.md')), 'plugin solvarium-mcp skill exists');
ok(existsSync(join(REPO, 'plugins', 'solvarium', 'commands', 'solvarium.md')), 'plugin /solvarium command exists');
ok(existsSync(join(REPO, '.claude', 'commands', 'solvarium.md')), 'repo .claude/commands/solvarium.md exists');
ok(existsSync(join(REPO, '.claude', 'skills', 'solvarium', 'SKILL.md')), 'repo .claude/skills/solvarium exists');
ok(existsSync(join(REPO, '.cursor', 'skills', 'solvarium', 'SKILL.md')), 'repo .cursor/skills/solvarium exists');
const mcp = JSON.parse(readFileSync(join(REPO, '.mcp.json'), 'utf8'));
ok(mcp.mcpServers && mcp.mcpServers.solvarium && /stdio\.mjs$/.test(mcp.mcpServers.solvarium.args?.slice(-1)[0] || ''), '.mcp.json registers solvarium stdio');

console.log('— CLI routes —');
{
  const help = run(['help']);
  ok(help.status === 0 && /catalog/.test(help.stdout), 'help mentions catalog');

  const tools = run(['tools', 'catalog']);
  ok(tools.status === 0 && /solv\.catalog\.summary/.test(tools.stdout) && /solv\.catalog\.shell/.test(tools.stdout) && /solv\.catalog\.get/.test(tools.stdout), 'tools catalog lists catalog tools including shell');

  const sum = run(['catalog', 'summary']);
  ok(sum.status === 0, 'catalog summary exits 0');
  let body = null;
  try { body = JSON.parse(sum.stdout); } catch { /* */ }
  ok(body && body.features >= 400 && body.controls >= 5000, 'catalog summary returns feature and control counts');

  const regions = run(['call', 'catalog', 'regions']);
  ok(regions.status === 0 && /headerGroups/.test(regions.stdout), 'call catalog regions returns shell layout');

  const search = run(['call', 'catalog', 'search', '--q', 'Activity properties', '--what', 'features', '--limit', '5']);
  ok(search.status === 0 && /"F01"/.test(search.stdout), 'catalog search finds F01');

  const skills = run(['skills']);
  ok(skills.status === 0 && /solvarium/.test(skills.stdout) && /coordinate/.test(skills.stdout), 'skills lists solvarium and coordinate');

  const skill = run(['skill', 'coordinate']);
  ok(skill.status === 0 && /SKILL\.md/.test(skill.stdout) && existsSync(skill.stdout.trim()), 'skill coordinate prints an existing path');

  const bad = run(['skill', 'no-such-skill-xyz']);
  ok(bad.status === 4 && /not_found/.test(bad.stderr), 'unknown skill is exit 4');

  const noRoot = run(['catalog', 'summary'], { SOLVARIUM_ROOT: '/tmp/solvarium-missing-root-xyz' });
  ok(noRoot.status !== 0, 'missing SOLVARIUM_ROOT fails closed');
}

console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
