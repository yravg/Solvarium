export interface F173Client {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly format: 'json' | 'toml';
  readonly transport: 'stdio' | 'http';
}

export interface BatchOpItem {
  readonly op: string;
  readonly target: string;
  readonly preview?: string;
  readonly meta?: string;
  readonly params?: Record<string, unknown>;
}

export interface F173Playbook {
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly summary: string;
  readonly steps: ReadonlyArray<string>;
}

export interface P6CrudCoverageRow {
  readonly tool: string;
  readonly uiAction: string;
  readonly group: string;
}

export type BatchValidationResult =
  | { ok: true; count: number }
  | { ok: false; error: string; failedIndex: number };

export const F173_CLIENTS: ReadonlyArray<F173Client> = Object.freeze([
  { id: 'claude-desktop', name: 'Claude Desktop', path: '~/.config/claude_desktop_config.json', format: 'json', transport: 'stdio' },
  { id: 'claude-code', name: 'Claude Code CLI', path: '~/.claude.json', format: 'json', transport: 'stdio' },
  { id: 'codex', name: 'Codex', path: '~/.codex/config.toml', format: 'toml', transport: 'stdio' },
  { id: 'chatgpt', name: 'ChatGPT', path: '~/.chatgpt/mcp_servers.json', format: 'json', transport: 'http' },
  { id: 'custom', name: 'Custom MCP', path: './mcp.json', format: 'json', transport: 'http' },
]);

export function buildF173ClientConfig(clientId: string, origin?: string): string {
  const base = (origin || 'http://127.0.0.1:55190').replace(/\/$/, '');
  const client = F173_CLIENTS.find((c) => c.id === clientId) || F173_CLIENTS[0];
  if (client.format === 'toml') {
    return [
      '[mcp_servers.solvarium]',
      'command = "node"',
      'args = ["server/bridge/solv.mjs", "mcp"]',
    ].join('\n');
  }
  if (client.transport === 'http') {
    return JSON.stringify({
      mcpServers: {
        solvarium: {
          type: 'http',
          url: base + '/mcp',
          headers: { Authorization: 'Bearer <SOLVARIUM_MCP_TOKEN>' },
        },
      },
    }, null, 2);
  }
  return JSON.stringify({
    mcpServers: {
      solvarium: {
        command: 'node',
        args: ['server/bridge/solv.mjs', 'mcp'],
      },
    },
  }, null, 2);
}

export function buildBackupCommand(client: Pick<F173Client, 'path'>): string {
  return 'cp ' + client.path + ' ' + client.path + '.bak.$(date +%Y%m%d-%H%M%S)';
}

export const SAMPLE_BATCH_OPS: ReadonlyArray<BatchOpItem> = Object.freeze([
  { op: 'progress.update', target: 'MT-1020', preview: 'remDur: 8d -> 6d, pct: 56% -> 67%', meta: 'weekly-update-u14', params: { activity: 'MT-1020', remDur: 6, pctComplete: 67 } },
  { op: 'assignment.set', target: 'MT-1050 / WELD-NIGHT', preview: 'curve: TRAP, lag: 0.5d, rate_source: override', meta: 'night-shift-plan', params: { activity: 'MT-1050', resource: 'WELD-NIGHT', curve: 'TRAP', lag: 0.5, rateSource: 'override' } },
  { op: 'baseline.update', target: 'MRTI-BL01', preview: 'add: 1, mod: 2, del: 0', meta: 'bl01-sync', params: { baselineId: 'MRTI-BL01', addNew: true, deleteRemoved: false } },
  { op: 'globalchange.run', target: 'Shift Night Calendar', preview: '3 updated, 1 warning', meta: 'gc-batch-04', params: { name: 'Shift Night Calendar', then: [{ field: 'cal', op: 'set', value: 'night8' }] } },
]);

export const F173_PLAYBOOKS: ReadonlyArray<F173Playbook> = Object.freeze([
  { id: 'build', title: 'Build Schedule from Scope', category: 'planning', summary: 'Stage seed schedule -> Configure calendars -> Batch-add activities -> F9 -> Assign Project Baseline', steps: ['solv.project.import', 'solv.calendar.weekday', 'solv.changes.apply', 'solv.schedule.cpm', 'solv.baseline.assign'] },
  { id: 'update', title: 'Weekly / Period Progress Update', category: 'tracking', summary: 'Advance Data Date -> Update Progress -> Apply Actuals -> F9 -> Diff', steps: ['solv.project.get', 'solv.changes.apply', 'solv.changes.apply', 'solv.progress.applyactuals', 'solv.schedule.cpm'] },
  { id: 'lookahead', title: '3-Week / 6-Week Lookahead', category: 'execution', summary: 'Compute early dates -> Extract rolling window -> Check crew bottlenecks', steps: ['solv.schedule.cpm', 'solv.project.get', 'solv.schedule.level'] },
  { id: 'audit', title: 'DCMA-14 & Quality Audit', category: 'quality', summary: 'Check Schedule -> Dissolve / Fix OOS -> Re-run F9 -> Re-audit', steps: ['solv.schedule.health', 'solv.activity.dissolve', 'solv.changes.apply', 'solv.schedule.health'] },
  { id: 'critical-path', title: 'Critical Path & Drag Review', category: 'analysis', summary: 'Trace critical path -> Rank critical path drag -> Compare levelled finish', steps: ['solv.schedule.cpm', 'solv.schedule.drag', 'solv.schedule.level'] },
  { id: 'delay-recovery', title: 'Delay Recovery & Baseline Sync', category: 'recovery', summary: 'Maintain BL -> Rank drag -> Dry-run recovery batch -> Selective Update Preview', steps: ['solv.baseline.list', 'solv.schedule.drag', 'solv.changes.apply', 'solv.baseline.update'] },
  { id: 'earned-value', title: 'Multi-Baseline Earned Value (EVM)', category: 'controls', summary: 'Verify 4 baseline slots -> Assign target baseline -> Recompute forecast variance', steps: ['solv.baseline.list', 'solv.baseline.assign', 'solv.schedule.cpm'] },
  { id: 'resource-review', title: 'Resource Loading & Levelling Review', category: 'resources', summary: 'Inspect crew loading -> Adjust curves/units/lag -> AIRL level -> Optimize', steps: ['solv.project.get', 'solv.assignment.set', 'solv.schedule.level', 'solv.schedule.optimize'] },
  { id: 'what-if', title: 'What-If Scenario Study', category: 'analysis', summary: 'Validate changes -> Generate & rank scenario matrix -> Monte Carlo P50/P80', steps: ['solv.changeset.validate', 'solv.scenario.study', 'solv.risk.montecarlo'] },
  { id: 'narrative', title: 'Schedule Narrative & Executive Brief', category: 'reporting', summary: 'Capture CPM finish -> DCMA-14 score -> Top drag drivers -> P50/P80 risk', steps: ['solv.schedule.cpm', 'solv.schedule.health', 'solv.schedule.drag', 'solv.risk.montecarlo'] },
  { id: 'schedule-check', title: 'Pre-Submission Schedule Check', category: 'quality', summary: 'DCMA check -> Global Change dry-run hygiene -> Baseline check -> Export XER', steps: ['solv.schedule.health', 'solv.globalchange.run', 'solv.baseline.list', 'solv.project.export'] },
]);

export const P6_CRUD_COVERAGE_ROWS: ReadonlyArray<P6CrudCoverageRow> = Object.freeze([
  { tool: 'solv.activity.set', uiAction: 'Activity Details > Edit Fields', group: 'Activity' },
  { tool: 'solv.activity.add', uiAction: 'Edit > Add Activity', group: 'Activity' },
  { tool: 'solv.activity.delete', uiAction: 'Edit > Delete Activity', group: 'Activity' },
  { tool: 'solv.activity.dissolve', uiAction: 'Edit > Dissolve Activity', group: 'Activity' },
  { tool: 'solv.assignment.set', uiAction: 'Resources Tab > Edit Assignment', group: 'Assignment' },
  { tool: 'solv.assignment.add', uiAction: 'Resources Tab > Assign Resource', group: 'Assignment' },
  { tool: 'solv.assignment.remove', uiAction: 'Resources Tab > Remove Resource', group: 'Assignment' },
  { tool: 'solv.calendar.day', uiAction: 'Calendars > Date Exception', group: 'Calendar' },
  { tool: 'solv.calendar.weekday', uiAction: 'Calendars > Workweek Rule', group: 'Calendar' },
  { tool: 'solv.step.add', uiAction: 'Steps Tab > Add Step', group: 'Step' },
  { tool: 'solv.step.set', uiAction: 'Steps Tab > Edit Step', group: 'Step' },
  { tool: 'solv.step.delete', uiAction: 'Steps Tab > Delete Step', group: 'Step' },
  { tool: 'solv.progress.update', uiAction: 'Status Tab > Update Progress', group: 'Progress' },
  { tool: 'solv.progress.applyactuals', uiAction: 'Tools > Apply Actuals', group: 'Progress' },
  { tool: 'solv.baseline.list', uiAction: 'Project > Maintain Baselines', group: 'Baseline' },
  { tool: 'solv.baseline.assign', uiAction: 'Project > Assign Baselines', group: 'Baseline' },
  { tool: 'solv.baseline.update', uiAction: 'Project > Update Baseline', group: 'Baseline' },
  { tool: 'solv.globalchange.run', uiAction: 'Tools > Global Change', group: 'Global Change' },
  { tool: 'solv.changes.apply', uiAction: 'F173 > Transactional Batch Apply', group: 'Changeset' },
  { tool: 'solv.playbook.list', uiAction: 'F173 > Playbooks (11)', group: 'Playbooks' },
  { tool: 'solv.playbook.get', uiAction: 'F173 > Playbook Recipe View', group: 'Playbooks' },
]);

export function validateBatchOps(ops: ReadonlyArray<Partial<BatchOpItem>> | null | undefined): BatchValidationResult {
  const allowed = new Set(P6_CRUD_COVERAGE_ROWS.map((r) => r.tool.replace(/^solv\./, '')));
  if (!Array.isArray(ops) || !ops.length) return { ok: false, error: 'Batch requires at least one operation', failedIndex: 0 };
  for (let i = 0; i < ops.length; i++) {
    const o = ops[i];
    if (!o || !o.op || !allowed.has(String(o.op).replace(/^solv\./, ''))) {
      return { ok: false, error: 'Rolled back at op[' + i + ']: unsupported operation ' + (o && o.op), failedIndex: i };
    }
    if (!o.target) {
      return { ok: false, error: 'Rolled back at op[' + i + '] (' + o.op + '): missing target', failedIndex: i };
    }
  }
  return { ok: true, count: ops.length };
}

export async function copyWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
