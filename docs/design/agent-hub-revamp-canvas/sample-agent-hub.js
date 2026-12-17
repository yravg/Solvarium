// Shared synthetic sample data for docs/design/agent-hub-revamp-canvas/ and future app tests.
// Public-repo clean-room law: 0 personal names, 0 emails, 0 client files, 0 personal bots.

export const SAMPLE_PROJECT = {
  code: 'HLP-204',
  name: 'Helios Offshore Platform — Phase 2',
  dataDateDisplay: '15-Oct-26',
  activitiesCount: 1420,
  linksCount: 1860,
  selectedActivity: { id: 'HLP-MS-210', name: 'Topside Lift Readiness Milestone', duration: 0, float: '0 d' },
  playbooksFolder: '~/.solvarium/playbooks',
};

export const CLEAN_SPECIALISTS = [
  { id: 'schedule-analyst', name: 'Schedule Analyst', domain: 'Dates, float, critical path & drag', status: 'In app', model: 'Default (Qwen4-35B-A3B)' },
  { id: 'editor', name: 'Schedule Editor', domain: 'Checked dry-run edits: durations, lags, links', status: 'In app', model: 'Default (Qwen4-35B-A3B)' },
  { id: 'optimiser', name: 'Optimiser & Leveller', domain: 'Resource levelling, order search & what-ifs', status: 'In app', model: 'Default (Qwen4-35B-A3B)' },
  { id: 'risk-analyst', name: 'Risk Analyst', domain: 'QSRA, P50/P80/P90 & tornado drivers', status: 'In app', model: 'Default (Qwen4-35B-A3B)' },
  { id: 'assurance-agent', name: 'Assurance Auditor', domain: 'DCMA 14-point, open ends & constraints', status: 'In app', model: 'Fast (Qwen4-35B-A3B)' },
  { id: 'claims-analyst', name: 'Forensic & TIA Analyst', domain: 'Delay events, fragnets & baseline variance', status: 'In app', model: 'Default (Qwen4-35B-A3B)' },
  { id: 'cost-evm-analyst', name: 'Cost & EVM Analyst', domain: 'CPI/SPI, time-cost curves & crash slope', status: 'In app', model: 'Default (Qwen4-35B-A3B)' },
  { id: 'report-writer', name: 'Progress & Report Writer', domain: 'Period updates, look-aheads & status packs', status: 'In app', model: 'Fast (Qwen4-35B-A3B)' },
  { id: 'spider-project-bot', name: 'Spider Project Specialist', domain: 'Spider CPM/RSC parity & volume lags', status: 'In app', model: 'Bundled pack + active model' },
  { id: 'deltek-acumen-bot', name: 'Schedule Diagnostics Specialist', domain: 'Fuse-style diagnostics & SRA maturity', status: 'In app', model: 'Bundled pack + active model' },
];

export const HUB_PROVIDERS = [
  { id: 'ollama', name: 'Ollama (Local)', subtitle: '127.0.0.1:11434 · 4 models discovered', status: 'Connected', tone: 'ok', activeModel: 'Qwen4-35B-A3B-4bit' },
  { id: 'local-openai', name: 'Local OpenAI Server', subtitle: 'llama-server / oMLX / LM Studio (127.0.0.1:8080)', status: 'Ready', tone: 'ok', activeModel: 'Qwen4-35B-A3B-UD-Q4_K_XL' },
  { id: 'hermes', name: 'Hermes Gateway', subtitle: 'Local bridge · Isolated from Skedy team', status: 'Connected', tone: 'ok', activeModel: 'hermes-local' },
  { id: 'claude', name: 'Claude', subtitle: 'API key saved (sk-ant…9f2a) · CLI detected', status: 'Connected', tone: 'ok', activeModel: 'claude-sonnet-4-6' },
  { id: 'openai', name: 'ChatGPT / OpenAI', subtitle: 'Codex CLI detected · API key optional', status: 'Not tested', tone: 'warn', activeModel: 'gpt-5.4' },
  { id: 'gemini', name: 'Google Gemini', subtitle: 'Gemini CLI detected · API key optional', status: 'Not connected', tone: '', activeModel: 'gemini-2.5-pro' },
  { id: 'openrouter', name: 'OpenRouter', subtitle: 'API key · Live /models catalog', status: 'Not connected', tone: '', activeModel: '' },
];

export const EXTERNAL_AGENTS = [
  { id: 'claude-desktop', name: 'Claude Desktop', status: 'Connected', tone: 'ok', path: '~/Library/Application Support/Claude/claude_desktop_config.json' },
  { id: 'codex', name: 'ChatGPT Desktop & Codex', status: 'Connected', tone: 'ok', path: '~/.codex/config.toml' },
  { id: 'claude-code', name: 'Claude Code', status: 'Installed — Not connected', tone: 'warn', path: '~/.claude.json' },
  { id: 'hermes', name: 'Hermes', status: 'Connected', tone: 'ok', path: '~/.hermes/mcp.json' },
  { id: 'cursor', name: 'Cursor', status: 'Installed — Not connected', tone: 'warn', path: '~/.cursor/mcp.json' },
  { id: 'opencode', name: 'OpenCode', status: 'Not installed', tone: '', path: 'Install OpenCode, then click Refresh' },
];

export const DOCTOR_CHECKS = [
  { res: 'Pass', area: 'Local model', check: 'Set up: Ollama (on this PC) at 127.0.0.1:11434.' },
  { res: 'Pass', area: 'Local model', check: 'Reaches 127.0.0.1:11434 (4 models: Qwen4-35B-A3B-4bit + 3 more).' },
  { res: 'Pass', area: 'Local model', check: 'Selected model Qwen4-35B-A3B-4bit exists on server.' },
  { res: 'Pass', area: 'Local server', check: 'llama-server / oMLX reachable at 127.0.0.1:8080/v1/models (2 models).' },
  { res: 'Fail', area: 'OpenAI / Codex', check: 'API key not saved and Codex CLI session expired.' },
  { res: 'Pass', area: 'Claude Code', check: 'CLI detected on PATH (claude 2.1.x); env scrubbed.' },
  { res: 'Pass', area: 'Hermes', check: 'Hermes gateway reachable; roster isolation guard active.' },
  { res: 'Pass', area: 'This PC', check: 'Reaches api.anthropic.com, api.openai.com, openrouter.ai.' },
  { res: 'Pass', area: 'This PC', check: 'No conflicting HTTP/HTTPS proxy server detected.' },
  { res: 'Pass', area: 'This PC', check: 'solvarium-cli answers (solvarium-cli 1.3.0, 156 MCP tools).' },
];

export const BUILTIN_SKILLS = [
  { name: 'Logic health check', desc: 'Checks the network: open ends, lags, relationship types, constraints, float', kind: 'Check', source: 'Built-in' },
  { name: 'Schedule review', desc: 'Senior scheduler fresh-eyes read of the whole schedule structure', kind: 'Check', source: 'Built-in' },
  { name: 'Near-critical paths', desc: 'Ranks chains of work into finish or a milestone by total float', kind: 'Check', source: 'Built-in' },
  { name: 'Update review', desc: 'What changed since the last update or baseline: dates, float, logic', kind: 'Check', source: 'Built-in' },
  { name: 'Critical path explained', desc: 'What drives the finish and why, in field words: chain of activities', kind: 'Check', source: 'Built-in' },
  { name: 'Float and constraint review', desc: 'Negative float, hard constraints, and where float is held back', kind: 'Check', source: 'Built-in' },
  { name: 'Baseline variance', desc: 'Slips against the baseline ranked by milestone and finish consequence', kind: 'Check', source: 'Built-in' },
  { name: 'Look-ahead', desc: 'Next 2, 3 or 6 weeks of work by area: what is in progress or starting', kind: 'Check', source: 'Built-in' },
  { name: 'Resource loading review', desc: 'Peaks and overallocation per resource, and what levelling fixes', kind: 'Check', source: 'Built-in' },
  { name: 'Milestone status', desc: 'Each milestone date, float, move since baseline, and driving chain', kind: 'Check', source: 'Built-in' },
  { name: 'Build a schedule from a scope', desc: 'Staged interview from scope statement to calculated CPM schedule', kind: 'Workflow', source: 'Built-in' },
  { name: 'What-if options', desc: 'Tries one lever at a time on a dry-run copy (logic, durations, crews)', kind: 'Workflow', source: 'Built-in' },
  { name: 'Status meeting pack', desc: 'Status outputs: schedule PDF, S-curve, earned value & milestone table', kind: 'Workflow', source: 'Customized' },
  { name: 'Time impact of a change', desc: 'Inserts a fragnet for a change or delay event into a copy for TIA', kind: 'Workflow', source: 'Built-in' },
  { name: 'Offshore weather window check', desc: 'Custom .md playbook from ~/.solvarium/playbooks/weather-window.md', kind: 'Check', source: 'User' },
];
