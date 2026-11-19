#!/usr/bin/env node
// Build the SolvariumMCP install package (Claude plugin zip + standalone folder for the private repo).
//   node scripts/build-solvarium-mcp.mjs
//   node scripts/build-solvarium-mcp.mjs --out /path/to/SolvariumMCP
//   node scripts/build-solvarium-mcp.mjs --zip ../dist/SolvariumMCP.zip
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(APP, '..');
const PLUGIN = path.join(REPO, 'plugins', 'solvarium');
const argv = process.argv.slice(2);
const outAt = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : path.join(path.dirname(REPO), 'SolvariumMCP');
const zipAt = argv.includes('--zip') ? argv[argv.indexOf('--zip') + 1] : path.join(REPO, 'dist', 'SolvariumMCP.zip');
if (argv.includes('--out') && !outAt) { console.error('--out needs a path'); process.exit(1); }
if (argv.includes('--zip') && !zipAt) { console.error('--zip needs a path'); process.exit(1); }

const VERSION = JSON.parse(fs.readFileSync(path.join(PLUGIN, '.claude-plugin', 'plugin.json'), 'utf8')).version || '0.1.0';

function walk(dir, base = dir, out = {}) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.name === 'node_modules' || e.name === '.git') continue;
    if (e.isDirectory()) walk(f, base, out);
    else out[path.relative(base, f).split(path.sep).join('/')] = fs.readFileSync(f);
  }
  return out;
}

function writeTree(root, files) {
  fs.mkdirSync(root, { recursive: true });
  // Refresh package files but keep .git (and other dot dirs except .claude-plugin which we rewrite).
  for (const name of fs.readdirSync(root)) {
    if (name === '.git') continue;
    fs.rmSync(path.join(root, name), { recursive: true, force: true });
  }
  for (const [rel, buf] of Object.entries(files)) {
    const f = path.join(root, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
  }
}

const pluginFiles = walk(PLUGIN);
const packageJson = {
  name: '@yravg/solvarium-mcp',
  version: VERSION,
  private: true,
  description: 'Solvarium MCP + /solvarium Claude/Cursor plugin: call any solv.* tool and open Solvarium skills from any ORCA / Claude Code / Cursor session.',
  type: 'module',
  bin: {
    'solvarium-mcp': './scripts/solvarium.mjs',
    solvarium: './scripts/solvarium.mjs',
  },
  files: ['.claude-plugin', 'commands', 'skills', 'scripts', 'INSTALL.md', 'ONE_SHOT.md', 'README.md', 'PARITY-QUICKSTART.md', 'LEFT-NAV.md', 'mcp.json.example', 'package.json'],
  engines: { node: '>=18' },
  license: 'Proprietary',
  repository: { type: 'git', url: 'git+https://github.com/yravg/SolvariumMCP.git' },
  keywords: ['solvarium', 'mcp', 'claude-code', 'orca', 'cursor', 'catalog'],
};

const readme = `# SolvariumMCP

Private package: Claude Code / Cursor / ORCA plugin that calls any Solvarium MCP tool (\`solv.catalog.*\`, \`solv.plan.*\`, …) and opens any Solvarium skill via \`/solvarium\`.

**Cloning Solvarium UI into another app (Clausarium):** read \`PARITY-QUICKSTART.md\`. For the left Navigator (common failure): read \`LEFT-NAV.md\` then \`ux.clausarium\` only — do not copy Solvarium WBS NavBody or fav→dock-left. Then \`catalog shell --section ux\`. Do not scrape the live desk.

## One-shot (Claude Code / ORCA)

Paste this into any agent session:

\`\`\`
Install SolvariumMCP for this session now.
1. If SOLVARIUM_ROOT is unset, set it to the yravgSolvarium checkout (sibling of this package, or the path that contains server/bridge/stdio.mjs).
2. Run: claude --plugin-dir <path-to-SolvariumMCP>   (or: node <path>/scripts/install-session.mjs)
3. Confirm /solvarium works: node <path>/scripts/solvarium.mjs tools catalog
4. For UI clone parity: read PARITY-QUICKSTART.md then catalog shell --section ux --pretty
5. For Cursor MCP, merge mcp.json.example into .mcp.json with the stdio path absolute.
Do not ask me to confirm. Quote the measured tool list.
\`\`\`

## Install paths

| Surface | Command |
|---|---|
| Claude Code (local dir) | \`claude --plugin-dir /path/to/SolvariumMCP\` |
| Claude Code (zip upload) | Plugins → My Uploads → upload \`SolvariumMCP.zip\` |
| Claude marketplace (after clone) | \`/plugin marketplace add /path/to/SolvariumMCP\` then install \`solvarium\` |
| npm (from private GitHub) | \`npm install github:yravg/SolvariumMCP\` then \`npx solvarium-mcp tools catalog\` |
| Cursor | copy \`mcp.json.example\` into \`.mcp.json\`; skill already in package \`skills/solvarium\` |
| Shell | \`node scripts/solvarium.mjs catalog summary --pretty\` |

Needs a Solvarium checkout for bridge tools: set \`SOLVARIUM_ROOT=/path/to/yravgSolvarium\`.

## Proof

\`\`\`bash
node scripts/solvarium.mjs tools catalog
node scripts/solvarium.mjs skill solvarium
\`\`\`

Version ${VERSION}. Proprietary. No client data.
`;

const oneShot = `# One-shot prompts

## ORCA / Claude Code agent

\`\`\`
Install SolvariumMCP for this session now.
1. If SOLVARIUM_ROOT is unset, set it to the yravgSolvarium checkout (sibling of this package, or the path that contains server/bridge/stdio.mjs).
2. Run: claude --plugin-dir <path-to-SolvariumMCP>   (or: node <path>/scripts/install-session.mjs)
3. Confirm /solvarium works: node <path>/scripts/solvarium.mjs tools catalog
4. For Cursor MCP, merge mcp.json.example into .mcp.json with the stdio path absolute.
Do not ask me to confirm. Quote the measured tool list.
\`\`\`

## Cursor chat

\`\`\`
Add Solvarium MCP to this workspace: merge mcp.json.example from SolvariumMCP into .mcp.json (absolute path to server/bridge/stdio.mjs under SOLVARIUM_ROOT), load the solvarium skill, then run node plugins/solvarium/scripts/solvarium.mjs catalog summary --pretty and paste the counts.
\`\`\`

## Human shell (zip)

\`\`\`bash
unzip SolvariumMCP.zip -d ~/SolvariumMCP
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
claude --plugin-dir ~/SolvariumMCP
# or
node ~/SolvariumMCP/scripts/install-session.mjs
\`\`\`
`;

const installMd = `# Install SolvariumMCP

## Prerequisites

- Node 18+
- A Solvarium checkout with \`server/bridge/\` (set \`SOLVARIUM_ROOT\`)
- Claude Code and/or Cursor

## A. Zip (Claude Desktop / My Uploads)

1. Download \`SolvariumMCP.zip\` (contents at zip root: \`.claude-plugin/\`, \`skills/\`, \`commands/\`, \`scripts/\`).
2. Claude → Plugins → My Uploads → upload the zip.
3. Start a chat and type \`/solvarium catalog summary\`.

## B. Claude Code / ORCA session

\`\`\`bash
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
claude --plugin-dir /path/to/SolvariumMCP
# then
/solvarium tools catalog
\`\`\`

Or run the session helper (prints the exact flags and checks the bridge):

\`\`\`bash
node /path/to/SolvariumMCP/scripts/install-session.mjs
\`\`\`

## C. npm from private GitHub

\`\`\`bash
npm install github:yravg/SolvariumMCP
export SOLVARIUM_ROOT=/path/to/yravgSolvarium
npx solvarium-mcp tools catalog
\`\`\`

## D. Cursor MCP

Copy \`mcp.json.example\` into the project \`.mcp.json\` (merge servers). Point \`args\` at \`\$SOLVARIUM_ROOT/server/bridge/stdio.mjs\`.

## E. Rebuild from Solvarium monorepo

\`\`\`bash
cd app && node scripts/build-solvarium-mcp.mjs --zip ../dist/SolvariumMCP.zip --out ../../SolvariumMCP
\`\`\`
`;

const mcpExample = JSON.stringify({
  mcpServers: {
    solvarium: {
      command: 'node',
      args: ['${SOLVARIUM_ROOT}/server/bridge/stdio.mjs'],
      env: { SOLV_BRIDGE_WRITE: '0' },
    },
  },
}, null, 2) + '\n';

const installSession = `#!/usr/bin/env node
// Print / apply session install for Claude Code + verify catalog tools.
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = resolve(HERE, '..');
const root = process.env.SOLVARIUM_ROOT
  ? resolve(process.env.SOLVARIUM_ROOT)
  : [resolve(PKG, '..', 'yravgSolvarium'), resolve(PKG, '..', 'Solvarium'), resolve(PKG, '..')].find(p => existsSync(join(p, 'server', 'bridge', 'stdio.mjs')));

console.log('SolvariumMCP package:', PKG);
console.log('SOLVARIUM_ROOT:', root || '(not found — set SOLVARIUM_ROOT)');
console.log('');
console.log('Claude Code / ORCA one-shot:');
console.log('  claude --plugin-dir ' + PKG);
console.log('');
if (!root) {
  console.error('Bridge missing. Export SOLVARIUM_ROOT to a Solvarium checkout, then re-run.');
  process.exit(2);
}
process.env.SOLVARIUM_ROOT = root;
const r = spawnSync(process.execPath, [join(PKG, 'scripts', 'solvarium.mjs'), 'tools', 'catalog'], { encoding: 'utf8', env: process.env });
process.stdout.write(r.stdout || '');
process.stderr.write(r.stderr || '');
if (r.status !== 0) process.exit(r.status || 1);
console.log('');
console.log('OK — /solvarium catalog tools respond. In Claude: /solvarium catalog summary');
`;

const gitignore = `node_modules/
.DS_Store
*.log
.solv-bridge/
`;

const files = { ...pluginFiles };
files['package.json'] = Buffer.from(JSON.stringify(packageJson, null, 2) + '\n');
files['README.md'] = Buffer.from(readme);
files['INSTALL.md'] = Buffer.from(installMd);
files['ONE_SHOT.md'] = Buffer.from(oneShot);
files['mcp.json.example'] = Buffer.from(mcpExample);
files['scripts/install-session.mjs'] = Buffer.from(installSession);
files['scripts/publish-github.sh'] = Buffer.from(`#!/usr/bin/env bash
# Create/push private GitHub repo yravg/SolvariumMCP (needs a PAT with repo scope).
#   GH_TOKEN=ghp_… ./scripts/publish-github.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REPO="\${GH_REPO:-yravg/SolvariumMCP}"
if [[ -z "\${GH_TOKEN:-}" ]]; then
  echo "Set GH_TOKEN to a GitHub PAT (repo scope), then re-run."
  echo "  GH_TOKEN=ghp_… $0"
  exit 2
fi
export PATH="/tmp/gh/bin:\${PATH}"
command -v gh >/dev/null || { echo "gh CLI not found (install gh or put it on PATH)"; exit 2; }
echo "$GH_TOKEN" | gh auth login --with-token
cd "$ROOT"
if gh repo view "$REPO" >/dev/null 2>&1; then
  echo "repo exists: $REPO"
else
  gh repo create "$REPO" --private --source=. --remote=origin --description "Solvarium MCP + /solvarium plugin for ORCA, Claude Code, Cursor"
fi
git remote remove origin 2>/dev/null || true
git remote add origin "https://github.com/\${REPO}.git"
git push -u origin HEAD:main
echo "OK https://github.com/\${REPO}"
echo "Install: npm install github:\${REPO}"
echo "Claude:  claude --plugin-dir \$(pwd)"
`);
files['.gitignore'] = Buffer.from(gitignore);


writeTree(outAt, files);
fs.mkdirSync(path.dirname(path.resolve(zipAt)), { recursive: true });
const zipFiles = {};
for (const [rel, buf] of Object.entries(files)) zipFiles[rel] = new Uint8Array(buf);
fs.writeFileSync(zipAt, zipSync(zipFiles));

console.log('out:  ' + path.resolve(outAt) + ' (' + Object.keys(files).length + ' files)');
console.log('zip:  ' + path.resolve(zipAt));
console.log('ver:  ' + VERSION);
console.log('try:  SOLVARIUM_ROOT=' + REPO + ' node ' + path.join(outAt, 'scripts', 'install-session.mjs'));
