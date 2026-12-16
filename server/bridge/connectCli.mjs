import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';

export const MCP_CLIENTS = Object.freeze([
  {
    id: 'claude-desktop',
    name: 'Claude Desktop',
    format: 'json',
    configPath: '~/.config/claude_desktop_config.json',
    transport: 'stdio',
  },
  {
    id: 'claude-code',
    name: 'Claude Code CLI',
    format: 'json',
    configPath: '~/.claude.json',
    transport: 'stdio',
  },
  {
    id: 'codex',
    name: 'Codex',
    format: 'toml',
    configPath: '~/.codex/config.toml',
    transport: 'stdio',
  },
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    format: 'json',
    configPath: '~/.chatgpt/mcp_servers.json',
    transport: 'http',
  },
  {
    id: 'custom',
    name: 'Custom MCP',
    format: 'json',
    configPath: './mcp.json',
    transport: 'http',
  },
]);

export function resolveClientPath(configPath, home = homedir()) {
  if (configPath.startsWith('~/')) return join(home, configPath.slice(2));
  return configPath;
}

export function buildClientSnippet(clientId, opts = {}) {
  const origin = opts.origin || 'http://127.0.0.1:55190';
  const token = opts.token || '<SOLVARIUM_MCP_TOKEN>';
  const solvBin = opts.solvBin || 'node';
  const solvArgs = opts.solvArgs || ['server/bridge/solv.mjs', 'mcp'];
  const client = MCP_CLIENTS.find(c => c.id === clientId);
  if (!client) throw new Error('unknown MCP client: ' + clientId);

  if (client.format === 'toml') {
    return [
      '[mcp_servers.solvarium]',
      'command = ' + JSON.stringify(solvBin),
      'args = ' + JSON.stringify(solvArgs),
      '',
    ].join('\n');
  }

  if (client.transport === 'http') {
    return JSON.stringify({
      mcpServers: {
        solvarium: {
          type: 'http',
          url: origin.replace(/\/$/, '') + '/mcp',
          headers: { Authorization: 'Bearer ' + token },
        },
      },
    }, null, 2);
  }

  return JSON.stringify({
    mcpServers: {
      solvarium: {
        command: solvBin,
        args: solvArgs,
      },
    },
  }, null, 2);
}

export function writeClientConfig(clientId, targetPath, opts = {}) {
  const client = MCP_CLIENTS.find(c => c.id === clientId);
  if (!client) throw new Error('unknown MCP client: ' + clientId);
  const absPath = targetPath || resolveClientPath(client.configPath, opts.home);
  mkdirSync(dirname(absPath), { recursive: true });
  let backupPath = null;
  if (existsSync(absPath)) {
    const stamp = (opts.timestamp || new Date().toISOString()).replace(/[:.]/g, '-');
    backupPath = absPath + '.bak.' + stamp;
    copyFileSync(absPath, backupPath);
  }

  const snippet = buildClientSnippet(clientId, opts);
  if (client.format === 'toml') {
    const existing = existsSync(absPath) ? readFileSync(absPath, 'utf8') : '';
    const cleaned = existing.replace(/\[mcp_servers\.solvarium\][\s\S]*?(?=\n\[|$)/g, '').trim();
    const next = (cleaned ? cleaned + '\n\n' : '') + snippet;
    writeFileSync(absPath, next, 'utf8');
  } else {
    let doc = {};
    if (existsSync(absPath)) {
      const raw = readFileSync(absPath, 'utf8').trim();
      doc = raw ? JSON.parse(raw) : {};
    }
    const parsedSnippet = JSON.parse(snippet);
    doc.mcpServers = { ...(doc.mcpServers || {}), ...parsedSnippet.mcpServers };
    writeFileSync(absPath, JSON.stringify(doc, null, 2) + '\n', 'utf8');
  }

  return {
    clientId,
    configPath: absPath,
    backupPath,
    snippet,
    status: 'connected',
  };
}
