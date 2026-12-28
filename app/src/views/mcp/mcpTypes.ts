export type McpSafetyMode = 'read-only' | 'propose-only' | 'apply';

export type McpClientTarget = 'claude-desktop' | 'cursor' | 'codex';

export type McpToolTier = 'read' | 'propose' | 'apply';

export type McpAuditDecision = 'allowed' | 'blocked' | 'error';

export type McpToolName =
  | 'list_activities'
  | 'get_activity'
  | 'get_critical_path'
  | 'get_schedule_health'
  | 'propose_schedule_edit'
  | 'apply_schedule_edit'
  | 'run_f9_schedule';

export interface McpToolDescriptor {
  name: McpToolName;
  tier: McpToolTier;
  summaryKey: string;
}

export interface McpAuditEntry {
  id: string;
  timestampIso: string;
  tool: string;
  safetyMode: McpSafetyMode;
  decision: McpAuditDecision;
  durationMs: number;
  summary: string;
  backupPath?: string;
}

export interface McpSafetyState {
  mode: McpSafetyMode;
  client: McpClientTarget;
  binaryPath: string;
  schedulePath: string;
  audit: McpAuditEntry[];
  updatedAt: string;
}

export interface McpPolicyEvaluation {
  allowed: boolean;
  reason: string;
}

export const DESKTOP_MCP_STORAGE_KEY = 'solv.desktopMcp.v1';

export const DEFAULT_MCP_BINARY_PATH =
  '/Applications/Solvarium.app/Contents/MacOS/solvarium-mcp';

export const DEFAULT_MCP_SCHEDULE_PATH =
  '~/.solvarium/current-schedule.json';

export const MCP_SAFETY_MODES: ReadonlyArray<McpSafetyMode> = [
  'read-only',
  'propose-only',
  'apply',
];

export const MCP_CLIENT_TARGETS: ReadonlyArray<{ id: McpClientTarget; label: string; configPath: string }> = [
  {
    id: 'claude-desktop',
    label: 'Claude Desktop',
    configPath: '~/Library/Application Support/Claude/claude_desktop_config.json',
  },
  {
    id: 'cursor',
    label: 'Cursor',
    configPath: '~/.cursor/mcp.json',
  },
  {
    id: 'codex',
    label: 'Codex',
    configPath: '~/.codex/mcp.json',
  },
];

export const DESKTOP_MCP_TOOLS: ReadonlyArray<McpToolDescriptor> = [
  { name: 'list_activities', tier: 'read', summaryKey: 'ws.f215.dmcp_tool_list' },
  { name: 'get_activity', tier: 'read', summaryKey: 'ws.f215.dmcp_tool_get' },
  { name: 'get_critical_path', tier: 'read', summaryKey: 'ws.f215.dmcp_tool_cp' },
  { name: 'get_schedule_health', tier: 'read', summaryKey: 'ws.f215.dmcp_tool_health' },
  { name: 'run_f9_schedule', tier: 'read', summaryKey: 'ws.f215.dmcp_tool_f9' },
  { name: 'propose_schedule_edit', tier: 'propose', summaryKey: 'ws.f215.dmcp_tool_propose' },
  { name: 'apply_schedule_edit', tier: 'apply', summaryKey: 'ws.f215.dmcp_tool_apply' },
];

export function isMcpSafetyMode(value: unknown): value is McpSafetyMode {
  return value === 'read-only' || value === 'propose-only' || value === 'apply';
}

export function isMcpClientTarget(value: unknown): value is McpClientTarget {
  return value === 'claude-desktop' || value === 'cursor' || value === 'codex';
}

export function isMcpAuditDecision(value: unknown): value is McpAuditDecision {
  return value === 'allowed' || value === 'blocked' || value === 'error';
}

export function defaultAuditSeed(): McpAuditEntry[] {
  return [
    {
      id: 'mcp-seed-1',
      timestampIso: '2026-12-28T09:00:00.000Z',
      tool: 'get_schedule_health',
      safetyMode: 'read-only',
      decision: 'allowed',
      durationMs: 4,
      summary: 'DCMA-14 check completed natively in Rust',
    },
    {
      id: 'mcp-seed-2',
      timestampIso: '2026-12-28T09:01:12.000Z',
      tool: 'apply_schedule_edit',
      safetyMode: 'read-only',
      decision: 'blocked',
      durationMs: 1,
      summary: 'Blocked by read-only boundary (zero disk mutation)',
    },
  ];
}

export function defaultMcpSafetyState(): McpSafetyState {
  return {
    mode: 'read-only',
    client: 'claude-desktop',
    binaryPath: DEFAULT_MCP_BINARY_PATH,
    schedulePath: DEFAULT_MCP_SCHEDULE_PATH,
    audit: defaultAuditSeed(),
    updatedAt: '',
  };
}

export function sanitizeAuditEntry(raw: unknown): McpAuditEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id.trim().slice(0, 64) : '';
  const tool = typeof r.tool === 'string' && r.tool.trim() ? r.tool.trim().slice(0, 64) : '';
  if (!id || !tool) return null;
  const safetyMode: McpSafetyMode = isMcpSafetyMode(r.safetyMode) ? r.safetyMode : 'read-only';
  const decision: McpAuditDecision = isMcpAuditDecision(r.decision) ? r.decision : 'allowed';
  const timestampIso = typeof r.timestampIso === 'string' ? r.timestampIso.slice(0, 40) : '';
  const durationMs =
    typeof r.durationMs === 'number' && Number.isFinite(r.durationMs) && r.durationMs >= 0
      ? Math.round(r.durationMs)
      : 0;
  const summary = typeof r.summary === 'string' ? r.summary.slice(0, 240) : '';
  const backupPath =
    typeof r.backupPath === 'string' && r.backupPath.trim()
      ? r.backupPath.trim().slice(0, 260)
      : undefined;
  return { id, timestampIso, tool, safetyMode, decision, durationMs, summary, backupPath };
}

export function sanitizeMcpSafetyState(raw: unknown): McpSafetyState {
  const base = defaultMcpSafetyState();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Record<string, unknown>;
  const mode: McpSafetyMode = isMcpSafetyMode(r.mode) ? r.mode : base.mode;
  const client: McpClientTarget = isMcpClientTarget(r.client) ? r.client : base.client;
  const binaryPath =
    typeof r.binaryPath === 'string' && r.binaryPath.trim()
      ? r.binaryPath.trim().slice(0, 260)
      : base.binaryPath;
  const schedulePath =
    typeof r.schedulePath === 'string' && r.schedulePath.trim()
      ? r.schedulePath.trim().slice(0, 260)
      : base.schedulePath;
  const updatedAt = typeof r.updatedAt === 'string' ? r.updatedAt.slice(0, 40) : '';
  const audit = Array.isArray(r.audit)
    ? r.audit
        .map(sanitizeAuditEntry)
        .filter((x): x is McpAuditEntry => x !== null)
        .slice(0, 50)
    : base.audit;
  return { mode, client, binaryPath, schedulePath, audit, updatedAt };
}

export function loadMcpSafetyState(storage?: Pick<Storage, 'getItem'> | null): McpSafetyState {
  const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (!s) return defaultMcpSafetyState();
  try {
    const raw = s.getItem(DESKTOP_MCP_STORAGE_KEY);
    if (!raw) return defaultMcpSafetyState();
    return sanitizeMcpSafetyState(JSON.parse(raw));
  } catch {
    return defaultMcpSafetyState();
  }
}

export function saveMcpSafetyState(
  state: McpSafetyState,
  storage?: Pick<Storage, 'setItem'> | null,
): McpSafetyState {
  const clean = sanitizeMcpSafetyState(state);
  const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  if (s) {
    try {
      s.setItem(DESKTOP_MCP_STORAGE_KEY, JSON.stringify(clean));
    } catch {
      return clean;
    }
  }
  return clean;
}

export function evaluateToolPolicy(mode: McpSafetyMode, tier: McpToolTier): McpPolicyEvaluation {
  if (tier === 'read') {
    return { allowed: true, reason: 'Read & CPM analysis allowed in all safety modes.' };
  }
  if (mode === 'read-only') {
    return {
      allowed: false,
      reason: 'Blocked by read-only safety boundary (no proposals or mutations permitted).',
    };
  }
  if (mode === 'propose-only') {
    if (tier === 'propose') {
      return {
        allowed: true,
        reason: 'Dry-run diff preview allowed without mutating the saved schedule.',
      };
    }
    return {
      allowed: false,
      reason: 'Blocked by propose-only safety boundary (switch to Apply to mutate with snapshot).',
    };
  }
  return {
    allowed: true,
    reason: 'Validated mutation permitted with automatic pre-edit backup snapshot.',
  };
}

export function buildDesktopMcpConfig(
  client: McpClientTarget,
  opts: { mode: McpSafetyMode; binaryPath?: string; schedulePath?: string },
): string {
  const command = (opts.binaryPath && opts.binaryPath.trim()) || DEFAULT_MCP_BINARY_PATH;
  const schedulePath = (opts.schedulePath && opts.schedulePath.trim()) || DEFAULT_MCP_SCHEDULE_PATH;
  const entry = {
    command,
    args: ['--mode', opts.mode, '--schedule', schedulePath],
    env: {
      SOLVARIUM_MCP_MODE: opts.mode,
    },
  };
  if (client === 'codex') {
    return JSON.stringify(
      {
        mcpServers: {
          'solvarium-desktop': {
            ...entry,
            transport: 'stdio',
          },
        },
      },
      null,
      2,
    );
  }
  return JSON.stringify(
    {
      mcpServers: {
        solvarium: entry,
      },
    },
    null,
    2,
  );
}

export function appendAuditEntry(
  entries: ReadonlyArray<McpAuditEntry>,
  entry: McpAuditEntry,
  maxEntries = 50,
): McpAuditEntry[] {
  return [entry, ...entries].slice(0, Math.max(1, maxEntries));
}

export async function copyTextReliable(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* fallback below for plain HTTP origins */
    }
  }
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
